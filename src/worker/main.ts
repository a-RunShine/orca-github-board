import type { OrcaWorkerApi } from 'orca/worker'
import { mkdir, writeFile } from 'node:fs/promises'
import { isAbsolute, join, relative, resolve } from 'node:path'
import '../protocol.ts'
import {
  dataSourceStorageKey,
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

export default function activate(orca: OrcaWorkerApi): void {
  const localWatcher = createLocalWatcher({
    onRefresh: () => {
      orca.panels.post('board.refresh', {})
    }
  })

  orca.panels.handle('board.get', async (input, context) => {
    try {
      const includeClosed = input?.includeClosed === true
      const demo =
        input?.demo === true || (input?.demo === undefined && (await readDemoFlag(orca)))
      if (demo) {
        await localWatcher.sync(null)
        // Demo mode needs no workspace, token or network: the fixture goes through
        // the same buildModel as real data so the screenshot set exercises real logic.
        const variant = await readDemoVariant(orca)
        return { ok: true, model: demoModel({ includeClosed, variant }) }
      }

      const requestedWorkspaceId = input?.workspaceId?.trim() || undefined
      const workspace = await readWorkspace(orca, requestedWorkspaceId)
      const activeWorkspaceId = workspace.ok ? workspace.workspace.id : requestedWorkspaceId
      const storedSource = activeWorkspaceId
        ? await readStoredDataSource(orca, activeWorkspaceId)
        : null
      const explicitSource = isDataSource(input?.source) ? input.source : storedSource

      if (explicitSource === 'local') {
        if (!workspace.ok) {
          await localWatcher.sync(null)
          return workspace
        }
        await localWatcher.sync({ source: 'local', workspacePath: workspace.workspace.path })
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
          await localWatcher.sync({ source: 'local', workspacePath: workspace.workspace.path })
          return await loadLocalResult(orca, workspace.workspace, includeClosed)
        }
        await localWatcher.sync(null)
        return repo
      }

      await localWatcher.sync({ source: 'github' })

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
      await localWatcher.sync(null)
      return {
        ok: false,
        error: { code: 'unknown', message: `读取看板数据失败：${messageOf(error)}` }
      }
    }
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
      await localWatcher.sync(null)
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

    const workspaceId = await resolveTargetWorkspaceId(orca, input?.workspaceId)
    if (!workspaceId.ok) return workspaceId

    try {
      await orca.host.call('editor.open', {
        workspaceId: workspaceId.id,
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

function isDataSource(value: unknown): value is DataSource {
  return value === 'github' || value === 'local'
}

async function readStoredDataSource(
  orca: OrcaWorkerApi,
  workspaceId: string
): Promise<DataSource | null> {
  try {
    const value = await orca.storage.get(dataSourceStorageKey(workspaceId))
    return isDataSource(value) ? value : null
  } catch {
    return null
  }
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

async function resolveTargetWorkspaceId(
  orca: OrcaWorkerApi,
  requestedId?: string
): Promise<{ ok: true; id: string } | { ok: false; error: BoardError }> {
  const id = typeof requestedId === 'string' ? requestedId.trim() : ''
  if (id) {
    try {
      const listed = await orca.host.call('workspace.list', {})
      const found = listed.workspaces.find((row) => row.id === id)
      if (!found) {
        return { ok: false, error: { code: 'no_workspace', message: '在 Orca 里找不到指定工作区。' } }
      }
      return { ok: true, id: found.id }
    } catch {
      return { ok: false, error: { code: 'no_workspace', message: '读不到工作区列表。' } }
    }
  }
  const workspace = await readWorkspace(orca)
  if (!workspace.ok) return workspace
  return { ok: true, id: workspace.workspace.id }
}
