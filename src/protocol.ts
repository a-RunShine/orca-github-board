import type { BoardResult } from './worker/model.ts'

export {}

declare module 'orca' {
  interface PluginRequests {
    'board.get': {
      input: { includeClosed?: boolean; refresh?: boolean; demo?: boolean }
      output: BoardResult
    }
    'board.setDemo': {
      input: { on: boolean; variant?: 'default' | 'empty' | 'stale' }
      output: { ok: true }
    }
    'board.setRepoOverride': { input: { repo: string }; output: { ok: true } }
    'board.listRepos': {
      output: {
        repos: { owner: string; name: string; path: string; displayName: string }[]
      }
    }
    /**
     * Writes the UI state the board restores on mount. Used by the screenshot flow
     * to pin a view, layout and focus without clicking the panel.
     */
    'board.setUiState': {
      input: {
        view?: 'issue' | 'pr'
        issueLayout?: 'tree' | 'focus' | 'order'
        prLayout?: 'tree' | 'focus'
        focus?: { issue?: number; pr?: number }
      }
      output: { ok: true }
    }
  }

  interface PluginPanelEvents {
    /** Posted by the `githubBoard.refresh` command; each open panel refetches. */
    'board.refresh': Record<string, never>
  }
}
