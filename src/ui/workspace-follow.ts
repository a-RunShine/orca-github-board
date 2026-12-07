/**
 * Whether a `workspace.changed` event should move the board to the new workspace.
 *
 * A non-empty repo override pins the board, so workspace changes are ignored. Without
 * one, a new workspace (including losing the workspace) means the next `board.get`
 * should resolve a different repo; the same workspace (terminals opening or renaming)
 * leaves the board alone.
 */
export function shouldFollowWorkspace(
  previousId: string | null,
  nextId: string | null,
  override: string
): boolean {
  if (override.trim()) return false
  if (nextId === null) return true
  return nextId !== previousId
}
