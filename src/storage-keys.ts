import type { BoardView } from './ui/view-state.ts'
import type { DataSource } from './worker/model.ts'

/**
 * The storage keys the board remembers its UI state under. The worker writes them
 * through `board.setUiState` for the screenshot flow; the panel and editor read
 * them on mount. Both sides share this file so the keys cannot drift apart.
 */
export const VIEW_ACTIVE_KEY = 'view.active'

export const VIEW_LAYOUT_KEYS: Record<BoardView, string> = {
  issue: 'view.issueLayout',
  pr: 'view.prLayout'
}

export const VIEW_FOCUS_KEYS: Record<BoardView, string> = {
  issue: 'view.focusIssue',
  pr: 'view.focusPr'
}

/** Wide-page Issue tree option: draw the active row's blocking edges. */
export const VIEW_ISSUE_LINES_KEY = 'view.issueLines'

/** Wide-page Issue tree option: draw every blocking edge in the right-hand rail. */
export const VIEW_ISSUE_RAIL_KEY = 'view.issueRail'

/** The row whose relation lines stay visible while scrolling; `null` means none. */
export const VIEW_ISSUE_PINNED_KEY = 'view.issuePinned'

/** Storage key for a workspace's manually chosen data source (`github` or `local`). */
export function dataSourceStorageKey(workspaceId: string): string {
  return `dataSource.${workspaceId}`
}

/** Type guard for persisted or RPC-supplied `DataSource` values. */
export function isDataSource(value: unknown): value is DataSource {
  return value === 'github' || value === 'local'
}

/** Reads a workspace's persisted data source preference, or `null` if unset/invalid. */
export async function readStoredDataSource(
  storage: { get(key: string): Promise<unknown> },
  workspaceId: string
): Promise<DataSource | null> {
  try {
    const value = await storage.get(dataSourceStorageKey(workspaceId))
    return isDataSource(value) ? value : null
  } catch {
    return null
  }
}
