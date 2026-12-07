import type { BoardView } from './ui/view-state.ts'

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
