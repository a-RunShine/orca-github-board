import type { OrcaWorkerApi } from 'orca/worker'
import { mkdir, writeFile } from 'node:fs/promises'
import { isAbsolute, join, relative, resolve } from 'node:path'
import '../protocol.ts'
import {
  dataSourceStorageKey,
  isDataSource,
  readStoredDataSource,
  VIEW_ACTIVE_KEY,
  VIEW_FOCUS_KEYS,
  VIEW_ISSUE_LINES_KEY,
  VIEW_ISSUE_PINNED_KEY,
  VIEW_ISSUE_RAIL_KEY,
  VIEW_LAYOUT_KEYS
} from '../storage-keys.ts'
import { resolveToken } from './auth.ts'
import { buildModel } from './build.ts'
import { cacheMode, cacheTtlMs, isFresh, readCache, writeCache } from './cache.ts'
import { demoModel, isDemoVariant, type DemoVariant } from './demo.ts'
import { fetchIssueDetail, fetchPrDetail, fetchPrFilesPage, fetchPrInlineComments, postIssueComment, submitPrReview, type IssueDetail, type PrDetail, type ReviewEvent } from './detail.ts'
import { messageOf } from './errors.ts'
import { fetchGitHubData } from './github.ts'
import { createLocalWatcher } from './local-watcher.ts'
import { hasLocalScratch, readLocalBoard } from './local.ts'
import type { BoardError, BoardModel, BoardResult, DataSource } from './model.ts'
import {
  listWorkspaceRepos,
  readRepoOverride,
  readWorkspace,
  resolveTargetRepo
} from './repo.ts'

const POINTER_RELATIVE_PATH = join('.orca', 'board.ghboard')
const POINTER_CONTENT = '{"orcaGithubBoard":1}\n'

type OpenResult = { ok: true; path: string } | { ok: false; error: BoardError }

/** Session-memory cache for on-demand details, keyed by repo + kind + number. */
const issueDetailCache = new Map<string, IssueDetail>()
const prDetailCache = new Map<string, PrDetail>()

function issueDetailKey(owner: string, name: string, number: number): string {
  return `${owner}/${name}#issue-${number}`
}

function prDetailKey(owner: string, name: string, number: number): string {
  return `${owner}/${name}#pr-${number}`
}

export default function activate(orca: OrcaWorkerApi): void {
  const localWatcher = createLocalWatcher({
    onRefresh: () => {
      orca.panels.post('board.refresh', {})
    }
  })

  orca.panels.handle('board.get', async (input, context) => {
    const requestedWorkspaceId = input?.workspaceId?.trim() || undefined
    let scope = watchScope(input?.surface, requestedWorkspaceId)
    try {
      const includeClosed = input?.includeClosed === true
      const demo =
        input?.demo === true || (input?.demo === undefined && (await readDemoFlag(orca)))
      if (demo) {
        await localWatcher.sync(null, scope)
        // Demo mode needs no workspace, token or network: the fixture goes through
        // the same buildModel as real data so the screenshot set exercises real logic.
        const variant = await readDemoVariant(orca)
        return { ok: true, model: demoModel({ includeClosed, variant }) }
      }

      const workspace = await readWorkspace(orca, requestedWorkspaceId)
      const activeWorkspaceId = workspace.ok ? workspace.workspace.id : requestedWorkspaceId
      scope = watchScope(input?.surface, activeWorkspaceId)
      const storedSource = activeWorkspaceId
        ? await readStoredDataSource(orca.storage, activeWorkspaceId)
        : null
      const explicitSource = isDataSource(input?.source) ? input.source : storedSource

      if (explicitSource === 'local') {
        if (!workspace.ok) {
          await localWatcher.sync(null, scope)
          return workspace
        }
        await localWatcher.sync(
          { source: 'local', workspacePath: workspace.workspace.path },
          scope
        )
        return await loadLocalResult(orca, workspace.workspace, includeClosed)
      }

      const repo = await resolveTargetRepo(orca, requestedWorkspaceId)
      if (!repo.ok) {
        if (
          explicitSource === null &&
          repo.error.code === 'no_remote' &&
          !(await readRepoOverride(orca)) &&
          workspace.ok &&
          (await hasLocalScratch(workspace.workspace.path))
        ) {
          await localWatcher.sync(
            { source: 'local', workspacePath: workspace.workspace.path },
            scope
          )
          return await loadLocalResult(orca, workspace.workspace, includeClosed)
        }
        await localWatcher.sync(null, scope)
        return repo
      }

      await localWatcher.sync({ source: 'github' }, scope)

      const currentBranch =
        (workspace.ok ? workspace.workspace.branch : '') || (await readCurrentBranch(orca))
      const withContext = (model: BoardModel): BoardModel => ({
        ...model,
        ...(currentBranch ? { currentBranch } : {}),
        ...(activeWorkspaceId ? { workspaceId: activeWorkspaceId } : {})
      })
      const mode = cacheMode(includeClosed)
      const cached = await readCache(orca, repo.repo, mode)

      if (input?.refresh !== true && cached && isFresh(cached, await cacheTtlMs(orca))) {
        return { ok: true, model: withContext({ ...cached.model, stale: false }) }
      }

      // Any failure past this point falls back to the last good model instead of blanking it.
      const fallback = (error: BoardError): BoardResult =>
        cached
          ? {
              ok: true,
              model: withContext({ ...cached.model, stale: true, lastError: staleError(error) })
            }
          : { ok: false, error }

      const auth = await resolveToken(orca)
      if (!auth.ok) return fallback(auth.error)

      const fetched = await fetchGitHubData(
        {
          repo: repo.repo,
          token: auth.token,
          includeClosed,
          signal: context?.signal
        },
        { log: (message) => orca.log(message) }
      )
      if (!fetched.ok) return fallback(fetched.error)

      const model = withContext(
        buildModel({
          ...fetched.data,
          repo: repo.repo,
          includeClosed,
          currentBranch,
          totalIssues: fetched.totals.issues,
          totalPrs: fetched.totals.prs
        })
      )
      await writeCache(orca, repo.repo, mode, { model, fetchedAt: model.fetchedAt })
      return { ok: true, model }
    } catch (error) {
      await localWatcher.sync(null, scope)
      return {
        ok: false,
        error: { code: 'unknown', message: `读取看板数据失败：${messageOf(error)}` }
      }
    }
  })

  orca.panels.handle('board.getIssueDetail', async (input, context) => {
    const number = typeof input?.number === 'number' ? input.number : NaN
    if (!Number.isInteger(number) || number <= 0) {
      return {
        ok: false,
        error: { code: 'unknown', message: '无效的 issue 编号。' }
      }
    }

    let repo = null as { owner: string; name: string; url: string } | null
    const owner = input?.owner?.trim() || ''
    const name = input?.name?.trim() || ''
    if (owner && name) {
      repo = { owner, name, url: `https://github.com/${owner}/${name}` }
    } else {
      const resolved = await resolveTargetRepo(orca)
      if (!resolved.ok) return resolved
      repo = resolved.repo
    }

    const key = issueDetailKey(repo.owner, repo.name, number)
    if (input?.refresh !== true) {
      const cached = issueDetailCache.get(key)
      if (cached) return { ok: true, detail: cached }
    }

    const auth = await resolveToken(orca)
    if (!auth.ok) return auth

    const fetched = await fetchIssueDetail(
      { repo, token: auth.token, number, signal: context?.signal },
      {}
    )
    if (!fetched.ok) return fetched
    issueDetailCache.set(key, fetched.detail)
    return { ok: true, detail: fetched.detail }
  })

  orca.panels.handle('board.getPrDetail', async (input, context) => {
    const number = typeof input?.number === 'number' ? input.number : NaN
    if (!Number.isInteger(number) || number <= 0) {
      return {
        ok: false,
        error: { code: 'unknown', message: '无效的 PR 编号。' }
      }
    }

    let repo = null as { owner: string; name: string; url: string } | null
    const owner = input?.owner?.trim() || ''
    const name = input?.name?.trim() || ''
    if (owner && name) {
      repo = { owner, name, url: `https://github.com/${owner}/${name}` }
    } else {
      const resolved = await resolveTargetRepo(orca)
      if (!resolved.ok) return resolved
      repo = resolved.repo
    }

    const key = prDetailKey(repo.owner, repo.name, number)
    if (input?.refresh !== true) {
      const cached = prDetailCache.get(key)
      if (cached) return { ok: true, detail: cached }
    }

    const auth = await resolveToken(orca)
    if (!auth.ok) return auth

    const fetched = await fetchPrDetail(
      { repo, token: auth.token, number, signal: context?.signal },
      {}
    )
    if (!fetched.ok) return fetched
    // Changed files and inline review comments are best-effort: a REST failure
    // still leaves the GraphQL body, branches and timeline readable.
    const [filesResult, inlineResult] = await Promise.all([
      fetchPrFilesPage({ repo, token: auth.token, number, page: 1 }, {}),
      fetchPrInlineComments({ repo, token: auth.token, number }, {})
    ])
    const detail: PrDetail = {
      ...fetched.detail,
      files: filesResult.ok ? filesResult.page.files : [],
      filesPage: 1,
      filesHasMore: filesResult.ok ? filesResult.page.hasMore : false,
      inlineComments: inlineResult.ok ? inlineResult.comments : []
    }
    prDetailCache.set(key, detail)
    return { ok: true, detail }
  })

  orca.panels.handle('board.getPrFiles', async (input, context) => {
    const number = typeof input?.number === 'number' ? input.number : NaN
    if (!Number.isInteger(number) || number <= 0) {
      return {
        ok: false,
        error: { code: 'unknown', message: '无效的 PR 编号。' }
      }
    }
    const page =
      typeof input?.page === 'number' && Number.isInteger(input.page) && input.page >= 1
        ? input.page
        : 1

    let repo = null as { owner: string; name: string; url: string } | null
    const owner = input?.owner?.trim() || ''
    const name = input?.name?.trim() || ''
    if (owner && name) {
      repo = { owner, name, url: `https://github.com/${owner}/${name}` }
    } else {
      const resolved = await resolveTargetRepo(orca)
      if (!resolved.ok) return resolved
      repo = resolved.repo
    }

    const auth = await resolveToken(orca)
    if (!auth.ok) return auth

    const fetched = await fetchPrFilesPage(
      { repo, token: auth.token, number, page, signal: context?.signal },
      {}
    )
    if (!fetched.ok) return fetched
    return {
      ok: true,
      files: fetched.page.files,
      page: fetched.page.page,
      hasMore: fetched.page.hasMore
    }
  })

  /** Resolves the mutation target: explicit owner/name win, else the current workspace repo. */
  async function resolveMutationRepo(
    input: { owner?: unknown; name?: unknown }
  ): Promise<{ ok: true; repo: { owner: string; name: string; url: string } } | { ok: false; error: BoardError }> {
    const owner = typeof input?.owner === 'string' ? input.owner.trim() : ''
    const name = typeof input?.name === 'string' ? input.name.trim() : ''
    if (owner && name) {
      return { ok: true, repo: { owner, name, url: `https://github.com/${owner}/${name}` } }
    }
    return await resolveTargetRepo(orca)
  }

  orca.panels.handle('board.addComment', async (input, context) => {
    const number = typeof input?.number === 'number' ? input.number : NaN
    if (!Number.isInteger(number) || number <= 0) {
      return {
        ok: false,
        error: { code: 'unknown', message: '无效的 issue/PR 编号。' }
      }
    }
    const kind = input?.kind === 'pr' ? 'pr' : 'issue'
    const body = typeof input?.body === 'string' ? input.body : ''
    if (!body.trim()) {
      return {
        ok: false,
        error: { code: 'unknown', message: '先写点内容再发送。' }
      }
    }

    const resolved = await resolveMutationRepo(input ?? {})
    if (!resolved.ok) return resolved

    const auth = await resolveToken(orca)
    if (!auth.ok) return auth

    const posted = await postIssueComment(
      { repo: resolved.repo, token: auth.token, number, body, signal: context?.signal },
      {}
    )
    if (!posted.ok) return posted
    // Drop the cached detail so the drawer's next load refetches the fresh timeline.
    if (kind === 'pr') {
      prDetailCache.delete(prDetailKey(resolved.repo.owner, resolved.repo.name, number))
    } else {
      issueDetailCache.delete(issueDetailKey(resolved.repo.owner, resolved.repo.name, number))
    }
    return { ok: true, comment: posted.comment }
  })

  orca.panels.handle('board.submitPrReview', async (input, context) => {
    const number = typeof input?.number === 'number' ? input.number : NaN
    if (!Number.isInteger(number) || number <= 0) {
      return {
        ok: false,
        error: { code: 'unknown', message: '无效的 PR 编号。' }
      }
    }
    const event: ReviewEvent | null =
      input?.event === 'APPROVE' ||
      input?.event === 'REQUEST_CHANGES' ||
      input?.event === 'COMMENT'
        ? input.event
        : null
    if (!event) {
      return {
        ok: false,
        error: { code: 'unknown', message: '无效的评审结论。' }
      }
    }
    const body = typeof input?.body === 'string' ? input.body : ''
    if (event !== 'APPROVE' && !body.trim()) {
      return {
        ok: false,
        error: { code: 'unknown', message: '请先写评审总评：要求修改与留言需要附带说明。' }
      }
    }

    const resolved = await resolveMutationRepo(input ?? {})
    if (!resolved.ok) return resolved

    const auth = await resolveToken(orca)
    if (!auth.ok) return auth

    const submitted = await submitPrReview(
      { repo: resolved.repo, token: auth.token, number, event, body, signal: context?.signal },
      {}
    )
    if (!submitted.ok) return submitted
    prDetailCache.delete(prDetailKey(resolved.repo.owner, resolved.repo.name, number))
    return { ok: true, review: submitted.review }
  })

  orca.panels.handle('board.setDemo', async (input) => {
    const on = input?.on === true
    await orca.storage.set('demo', on)
    if (input?.variant && isDemoVariant(input.variant)) {
      await orca.storage.set('demo.variant', input.variant)
    } else {
      // A bare `{on:true}` means the default fixture, not whatever ran last.
      await orca.storage.delete('demo.variant')
    }
    return { ok: true }
  })

  orca.panels.handle('board.setUiState', async (input) => {
    if (input?.view === 'issue' || input?.view === 'pr') {
      await orca.storage.set(VIEW_ACTIVE_KEY, input.view)
    }
    if (
      input?.issueLayout === 'tree' ||
      input?.issueLayout === 'focus' ||
      input?.issueLayout === 'order'
    ) {
      await orca.storage.set(VIEW_LAYOUT_KEYS.issue, input.issueLayout)
    }
    if (input?.prLayout === 'tree' || input?.prLayout === 'focus') {
      await orca.storage.set(VIEW_LAYOUT_KEYS.pr, input.prLayout)
    }
    if (typeof input?.focus?.issue === 'number') {
      await orca.storage.set(VIEW_FOCUS_KEYS.issue, input.focus.issue)
    }
    if (typeof input?.focus?.pr === 'number') {
      await orca.storage.set(VIEW_FOCUS_KEYS.pr, input.focus.pr)
    }
    if (typeof input?.issueLines === 'boolean') {
      await orca.storage.set(VIEW_ISSUE_LINES_KEY, input.issueLines)
    }
    if (typeof input?.issueRail === 'boolean') {
      await orca.storage.set(VIEW_ISSUE_RAIL_KEY, input.issueRail)
    }
    if (input?.issuePinned === null) {
      await orca.storage.set(VIEW_ISSUE_PINNED_KEY, null)
    } else if (
      typeof input?.issuePinned === 'number' &&
      Number.isInteger(input.issuePinned) &&
      input.issuePinned > 0
    ) {
      await orca.storage.set(VIEW_ISSUE_PINNED_KEY, input.issuePinned)
    }
    return { ok: true }
  })

  orca.panels.handle('board.setRepoOverride', async (input) => {
    await orca.settings.set('repoOverride', input.repo.trim())
    return { ok: true }
  })

  orca.panels.handle('board.setDataSource', async (input) => {
    const source: DataSource = input?.source === 'local' ? 'local' : 'github'
    let workspaceId = input?.workspaceId?.trim() || undefined
    if (!workspaceId) {
      const workspace = await readWorkspace(orca)
      if (workspace.ok) workspaceId = workspace.workspace.id
    }
    if (workspaceId) {
      await orca.storage.set(dataSourceStorageKey(workspaceId), source)
    }
    if (source !== 'local') {
      await localWatcher.sync(null, watchScope(input?.surface, workspaceId))
    }
    return { ok: true, source, ...(workspaceId ? { workspaceId } : {}) }
  })

  orca.panels.handle('board.listRepos', async () => {
    return { repos: await listWorkspaceRepos(orca) }
  })

  orca.panels.handle('board.openFile', async (input) => {
    const safePath = sanitizeWorkspaceRelativePath(input?.path)
    if (!safePath) {
      return {
        ok: false,
        error: { code: 'unknown', message: '无效的工作区文件路径。' }
      }
    }

    const requestedWorkspaceId =
      typeof input?.workspaceId === 'string' ? input.workspaceId.trim() || undefined : undefined
    const workspace = await readWorkspace(orca, requestedWorkspaceId)
    if (!workspace.ok) return workspace

    try {
      await orca.host.call('editor.open', {
        workspaceId: workspace.workspace.id,
        path: safePath
      })
      return { ok: true }
    } catch (error) {
      return {
        ok: false,
        error: { code: 'unknown', message: `打不开文件：${messageOf(error)}` }
      }
    }
  })

  orca.commands.register('githubBoard.open', async (): Promise<OpenResult> => {
    const workspace = await readWorkspace(orca)
    if (!workspace.ok) return workspace

    const pointerPath = join(workspace.workspace.path, POINTER_RELATIVE_PATH)
    try {
      await mkdir(join(workspace.workspace.path, '.orca'), { recursive: true })
      await writePointerIfMissing(pointerPath)
      // The host opens workspace files by a path relative to the workspace.
      await orca.host.call('editor.open', {
        workspaceId: workspace.workspace.id,
        path: POINTER_RELATIVE_PATH
      })
    } catch (error) {
      return {
        ok: false,
        error: { code: 'unknown', message: `打不开看板：${messageOf(error)}` }
      }
    }
    return { ok: true, path: POINTER_RELATIVE_PATH }
  })

  // Tells every open board surface to refetch; the panels subscribe to this event.
  orca.commands.register('githubBoard.refresh', async () => {
    orca.panels.post('board.refresh', {})
    return { ok: true }
  })
}

/** The focused workspace's branch, used to pick the PR the board focuses first. */
async function readCurrentBranch(orca: OrcaWorkerApi): Promise<string | undefined> {
  try {
    const context = await orca.host.call('workspace.readContext', {})
    const branch = (context as { branch?: unknown } | null)?.branch
    return typeof branch === 'string' && branch ? branch : undefined
  } catch {
    return undefined
  }
}

/** The model's `lastError` has no retry field, so a rate-limit wait is folded into its text. */
function staleError(error: BoardError): { code: BoardError['code']; message: string } {
  if (error.code === 'rate_limited' && error.retryAfterMs !== undefined) {
    return {
      code: error.code,
      message: `${error.message}约 ${formatWait(error.retryAfterMs)}后重试。`
    }
  }
  return { code: error.code, message: error.message }
}

function formatWait(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1000))
  return seconds < 60 ? `${seconds} 秒` : `${Math.ceil(seconds / 60)} 分钟`
}

async function readDemoFlag(orca: OrcaWorkerApi): Promise<boolean> {
  try {
    return (await orca.storage.get('demo')) === true
  } catch {
    return false
  }
}

async function readDemoVariant(orca: OrcaWorkerApi): Promise<DemoVariant> {
  try {
    const value = await orca.storage.get('demo.variant')
    return isDemoVariant(value) ? value : 'default'
  } catch {
    return 'default'
  }
}

async function loadLocalResult(
  orca: OrcaWorkerApi,
  workspace: { id: string; path: string; displayName: string; branch: string },
  includeClosed: boolean
): Promise<BoardResult> {
  const currentBranch = workspace.branch || (await readCurrentBranch(orca))
  const model = await readLocalBoard({
    workspacePath: workspace.path,
    workspaceName: workspace.displayName,
    includeClosed,
    currentBranch
  })
  return { ok: true, model: { ...model, workspaceId: workspace.id } }
}

function watchScope(surface?: 'panel' | 'editor', workspaceId?: string): string {
  return surface === 'editor' && workspaceId ? `editor:${workspaceId}` : 'panel'
}

async function writePointerIfMissing(path: string): Promise<void> {
  try {
    await writeFile(path, POINTER_CONTENT, { flag: 'wx', encoding: 'utf8' })
  } catch (error) {
    if ((error as { code?: string }).code === 'EEXIST') return
    throw error
  }
}

/** Validates that a path stays strictly inside the workspace root. */
function sanitizeWorkspaceRelativePath(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const trimmed = raw.trim()
  if (!trimmed || trimmed.includes('\0')) return null
  if (isAbsolute(trimmed) || trimmed.startsWith('/') || trimmed.startsWith('\\')) return null
  if (/^[a-zA-Z]:/.test(trimmed)) return null

  const sentinelRoot = resolve('/workspace-root')
  const resolved = resolve(sentinelRoot, trimmed.replace(/\\/g, '/'))
  const rel = relative(sentinelRoot, resolved)
  if (!rel || rel === '.' || rel.startsWith('..') || isAbsolute(rel)) return null
  return rel.replace(/\\/g, '/')
}
