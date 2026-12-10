import type { DataSource } from '../worker/model.ts'

/**
 * Whether a `workspace.changed` event should move the board to the new workspace.
 *
 * A non-empty repo override pins GitHub mode, so workspace changes are ignored when
 * both the current and target workspaces use GitHub. Local `.scratch/` mode is
 * never pinned by `repoOverride`, so moving into or out of a local workspace always
 * reloads. The same workspace (terminals opening or renaming) leaves the board alone.
 */
export function shouldFollowWorkspace(
  previousId: string | null,
  nextId: string | null,
  override: string,
  activeSource: DataSource = 'github',
  nextStoredSource: DataSource | null = null
): boolean {
  if (override.trim() && activeSource !== 'local' && nextStoredSource !== 'local') {
    return false
  }
  if (nextId === null) return true
  return nextId !== previousId
}
