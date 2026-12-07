import type { OrcaWorkerApi } from 'orca/worker'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import '../protocol.ts'
import type { BoardError } from './model.ts'
import { placeholderModel } from './model.ts'
import { readWorkspace, resolveRepo } from './repo.ts'

const POINTER_RELATIVE_PATH = join('.orca', 'board.ghboard')
const POINTER_CONTENT = '{"orcaGithubBoard":1}\n'

type OpenResult = { ok: true; path: string } | { ok: false; error: BoardError }

export default function activate(orca: OrcaWorkerApi): void {
  orca.panels.handle('board.get', async (input) => {
    const workspace = await readWorkspace(orca)
    if (!workspace.ok) return workspace
    const resolved = await resolveRepo(orca, workspace.workspace.path)
    if (!resolved.ok) return resolved
    return { ok: true, model: placeholderModel(resolved.repo, input?.demo === true) }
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

async function writePointerIfMissing(path: string): Promise<void> {
  try {
    await writeFile(path, POINTER_CONTENT, { flag: 'wx', encoding: 'utf8' })
  } catch (error) {
    if ((error as { code?: string }).code === 'EEXIST') return
    throw error
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
