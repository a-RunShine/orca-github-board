import type { OrcaWorkerApi } from 'orca/worker'
import { execFile } from 'node:child_process'
import type { BoardError, RepoRef } from './model.ts'

export type WorkspaceInfo = {
  id: string
  path: string
  displayName: string
  branch: string
}

/** One selectable repository for the board's repo picker. */
export type WorkspaceRepo = {
  owner: string
  name: string
  path: string
  displayName: string
}

type WorkspaceContext = {
  workspaceId?: string
  branch: string
  displayName: string
  terminals: { id: string; title?: string }[]
} | null

type WorkspaceRow = {
  id: string
  kind: 'worktree' | 'folder'
  name: string
  path: string
  branch: string | null
  hostId: string | null
}

type WorkspaceResult =
  | { ok: true; workspace: WorkspaceInfo }
  | { ok: false; error: BoardError }

type RepoResult = { ok: true; repo: RepoRef } | { ok: false; error: BoardError }

function failure(code: BoardError['code'], message: string): { ok: false; error: BoardError } {
  return { ok: false, error: { code, message } }
}

/** The focused workspace (or a specified workspace ID), with its on-disk path. */
export async function readWorkspace(
  orca: OrcaWorkerApi,
  targetWorkspaceId?: string
): Promise<WorkspaceResult> {
  const requestedId = targetWorkspaceId?.trim() || undefined
  let context: WorkspaceContext = null
  try {
    context = await orca.host.call('workspace.readContext', {})
  } catch {
    if (!requestedId) return failure('no_workspace', '读不到当前工作区。')
  }
  const workspaceId = requestedId ?? context?.workspaceId
  if (!workspaceId) {
    return failure('no_workspace', '当前没有打开的工作区。')
  }

  let listed: { workspaces: WorkspaceRow[]; truncated: boolean }
  try {
    listed = await orca.host.call('workspace.list', {})
  } catch {
    return failure('no_workspace', '读不到工作区列表。')
  }
  const workspace = listed.workspaces.find((row) => row.id === workspaceId)
  if (!workspace) {
    return failure('no_workspace', '在 Orca 里找不到当前工作区。')
  }

  const contextBranch =
    context?.workspaceId === workspaceId ? context.branch : ''
  const contextName =
    context?.workspaceId === workspaceId ? context.displayName : ''

  return {
    ok: true,
    workspace: {
      id: workspace.id,
      path: workspace.path,
      displayName: workspace.name || contextName,
      branch: workspace.branch ?? contextBranch
    }
  }
}

/**
 * The one reader of the repo override: a parsed repo, null when unset, or an error
 * when the person typed something malformed. An override needs no workspace.
 */
async function overrideRepo(orca: OrcaWorkerApi): Promise<RepoResult | null> {
  const override = await readRepoOverride(orca)
  if (!override) return null
  const repo = repoFromOverride(override)
  if (!repo) {
    return failure('unknown', '仓库覆盖格式应为 owner/name。')
  }
  return { ok: true, repo }
}

/** Settings override first, then the target workspace's own git remote. */
export async function resolveTargetRepo(
  orca: OrcaWorkerApi,
  targetWorkspaceId?: string
): Promise<RepoResult> {
  const override = await overrideRepo(orca)
  if (override) return override

  const workspace = await readWorkspace(orca, targetWorkspaceId)
  if (!workspace.ok) return workspace
  return resolveRepoFromRemote(workspace.workspace.path)
}

async function resolveRepoFromRemote(workspacePath: string): Promise<RepoResult> {
  const remote = await findRemoteUrl(workspacePath)
  if (!remote) {
    return failure('no_remote', '当前工作区没有配置 git remote。')
  }
  const repo = parseGitHubRemote(remote)
  if (!repo) {
    return failure('not_github_remote', '当前工作区的 remote 不是 GitHub 仓库。')
  }
  return { ok: true, repo }
}

/**
 * Every workspace whose git remote points at github.com, in the host's order.
 * Workspaces without a remote, or with a non-GitHub one, are skipped.
 */
export async function listWorkspaceRepos(orca: OrcaWorkerApi): Promise<WorkspaceRepo[]> {
  let listed: { workspaces: WorkspaceRow[] }
  try {
    listed = await orca.host.call('workspace.list', {})
  } catch {
    return []
  }

  const repos: WorkspaceRepo[] = []
  const seen = new Set<string>()
  for (const row of listed.workspaces ?? []) {
    const remote = await findRemoteUrl(row.path)
    if (!remote) continue
    const repo = parseGitHubRemote(remote)
    if (!repo) continue
    const key = `${repo.owner}/${repo.name}`
    if (seen.has(key)) continue
    seen.add(key)
    repos.push({
      owner: repo.owner,
      name: repo.name,
      path: row.path,
      displayName: row.name || key
    })
  }
  return repos
}

/** The `owner/name` a person typed into the repo picker, or null when malformed. */
export function repoFromOverride(value: string): RepoRef | null {
  return repoFromPath(value.trim())
}

export async function readRepoOverride(orca: OrcaWorkerApi): Promise<string> {
  try {
    const value = await orca.settings.get('repoOverride')
    return typeof value === 'string' ? value.trim() : ''
  } catch {
    return ''
  }
}

async function findRemoteUrl(workspacePath: string): Promise<string | null> {
  const origin = await runGit(['remote', 'get-url', 'origin'], workspacePath)
  if (origin) {
    return origin
  }
  const names = await runGit(['remote'], workspacePath)
  if (!names) {
    return null
  }
  for (const name of names.split('\n')) {
    const trimmed = name.trim()
    if (!trimmed) continue
    const url = await runGit(['remote', 'get-url', trimmed], workspacePath)
    if (url) return url
  }
  return null
}

const GIT_TIMEOUT_MS = 5_000

function runGit(args: string[], cwd: string): Promise<string | null> {
  return new Promise((resolve) => {
    execFile(
      'git',
      args,
      { cwd, windowsHide: true, timeout: GIT_TIMEOUT_MS, maxBuffer: 256 * 1024 },
      (error, stdout) => {
        if (error) {
          resolve(null)
          return
        }
        const value = stdout.trim()
        resolve(value ? value : null)
      }
    )
  })
}

/** Parses the common GitHub remote forms; null for anything that is not github.com. */
export function parseGitHubRemote(remote: string): RepoRef | null {
  const value = remote.trim()
  if (!value) return null

  if (value.includes('://')) {
    let url: URL
    try {
      url = new URL(value)
    } catch {
      return null
    }
    if (url.hostname !== 'github.com') return null
    return repoFromPath(url.pathname)
  }

  const scp = /^(?:[^@\s/]+@)?([^:/\s]+):(.+)$/.exec(value)
  if (!scp || scp[1] !== 'github.com') return null
  return repoFromPath(scp[2])
}

function repoFromPath(path: string): RepoRef | null {
  const cleaned = path
    .replace(/^\/+/, '')
    .replace(/\/+$/, '')
    .replace(/\.git$/i, '')
  const parts = cleaned.split('/')
  if (parts.length !== 2) return null
  const [owner, name] = parts
  if (!owner || !name) return null
  return { owner, name, url: `https://github.com/${owner}/${name}` }
}
