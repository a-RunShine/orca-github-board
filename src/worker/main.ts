import type { OrcaWorkerApi } from 'orca/worker'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import '../protocol.ts'
import { resolveToken } from './auth.ts'
import { buildModel } from './build.ts'
import { messageOf } from './errors.ts'
import { fetchGitHubData } from './github.ts'
import type { BoardError, RepoRef } from './model.ts'
import { placeholderModel } from './model.ts'
import {
  listWorkspaceRepos,
  readRepoOverride,
  readWorkspace,
  repoFromOverride,
  resolveRepo
} from './repo.ts'

const POINTER_RELATIVE_PATH = join('.orca', 'board.ghboard')
const POINTER_CONTENT = '{"orcaGithubBoard":1}\n'

type OpenResult = { ok: true; path: string } | { ok: false; error: BoardError }

export default function activate(orca: OrcaWorkerApi): void {
  orca.panels.handle('board.get', async (input, context) => {
    try {
      const repo = await resolveTargetRepo(orca)
      if (!repo.ok) return repo

      const demo =
        input?.demo === true || (input?.demo === undefined && (await readDemoFlag(orca)))
      if (demo) {
        return { ok: true, model: placeholderModel(repo.repo, true) }
      }

      const auth = await resolveToken(orca)
      if (!auth.ok) return auth

      const includeClosed = input?.includeClosed === true
      const fetched = await fetchGitHubData({
        repo: repo.repo,
        token: auth.token,
        includeClosed,
        signal: context?.signal
      })
      if (!fetched.ok) return fetched

      return {
        ok: true,
        model: buildModel({
          ...fetched.data,
          repo: repo.repo,
          includeClosed,
          currentBranch: await readCurrentBranch(orca)
        })
      }
    } catch (error) {
      return {
        ok: false,
        error: { code: 'unknown', message: `读取看板数据失败：${messageOf(error)}` }
      }
    }
  })

  orca.panels.handle('board.setDemo', async (input) => {
    await orca.storage.set('demo', input?.on === true)
    return { ok: true }
  })

  orca.panels.handle('board.setRepoOverride', async (input) => {
    await orca.settings.set('repoOverride', input.repo.trim())
    return { ok: true }
  })

  orca.panels.handle('board.listRepos', async () => {
    return { repos: await listWorkspaceRepos(orca) }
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
}

type RepoResult = { ok: true; repo: RepoRef } | { ok: false; error: BoardError }

/**
 * The repo the board should show: the explicit override when set, otherwise the
 * focused workspace's remote. An override means no workspace is required.
 */
async function resolveTargetRepo(orca: OrcaWorkerApi): Promise<RepoResult> {
  const override = await readRepoOverride(orca)
  if (override) {
    const repo = repoFromOverride(override)
    if (!repo) {
      return { ok: false, error: { code: 'unknown', message: '仓库覆盖格式应为 owner/name。' } }
    }
    return { ok: true, repo }
  }

  const workspace = await readWorkspace(orca)
  if (!workspace.ok) return workspace
  return resolveRepo(orca, workspace.workspace.path)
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

async function readDemoFlag(orca: OrcaWorkerApi): Promise<boolean> {
  try {
    return (await orca.storage.get('demo')) === true
  } catch {
    return false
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
