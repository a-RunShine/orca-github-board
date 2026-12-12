import type { BoardError, BoardResult, DataSource } from './worker/model.ts'

export {}

declare module 'orca' {
  interface PluginRequests {
    'board.get': {
      input: {
        includeClosed?: boolean
        refresh?: boolean
        demo?: boolean
        source?: DataSource
        workspaceId?: string
        surface?: 'panel' | 'editor'
      }
      output: BoardResult
    }
    'board.setDataSource': {
      input: { source: DataSource; workspaceId?: string; surface?: 'panel' | 'editor' }
      output: { ok: true; source: DataSource; workspaceId?: string }
    }
    'board.setDemo': {
      input: { on: boolean; variant?: 'default' | 'empty' | 'stale' }
      output: { ok: true }
    }
    'board.setRepoOverride': { input: { repo: string }; output: { ok: true } }
    'board.getIssueDetail': {
      input: { owner?: string; name?: string; number: number; refresh?: boolean }
      output:
        | {
            ok: true
            detail: {
              kind: 'issue'
              number: number
              title: string
              url: string
              state: 'open' | 'closed'
              body: string
              author: string | null
              assignees: { login: string; name: string | null }[]
              labels: { name: string; color: string }[]
              comments: { author: string; body: string; url: string; createdAt: string }[]
              updatedAt: string
              viewerLogin?: string | null
            }
          }
        | { ok: false; error: { code: string; message: string; retryAfterMs?: number } }
    }
    'board.getPrDetail': {
      input: { owner?: string; name?: string; number: number; refresh?: boolean }
      output:
        | {
            ok: true
            detail: {
              kind: 'pr'
              number: number
              title: string
              url: string
              state: 'open' | 'closed' | 'merged'
              body: string
              author: string | null
              assignees: { login: string; name: string | null }[]
              labels: { name: string; color: string }[]
              headRef: string
              baseRef: string
              draft: boolean
              merged: boolean
              reviewDecision: 'APPROVED' | 'CHANGES_REQUESTED' | 'REVIEW_REQUIRED' | null
              reviewState: 'none' | 'pending' | 'approved' | 'changes_requested'
              comments: { author: string; body: string; url: string; createdAt: string }[]
              reviews: {
                author: string
                body: string
                url: string
                createdAt: string
                state: 'APPROVED' | 'CHANGES_REQUESTED' | 'COMMENTED' | 'DISMISSED' | 'PENDING'
              }[]
              timeline: (
                | { kind: 'comment'; author: string; body: string; url: string; createdAt: string }
                | {
                    kind: 'review'
                    author: string
                    body: string
                    url: string
                    createdAt: string
                    state: 'APPROVED' | 'CHANGES_REQUESTED' | 'COMMENTED' | 'DISMISSED' | 'PENDING'
                  }
              )[]
              /** First page (30) of changed files with unified patches. */
              files: {
                filename: string
                status: string
                additions: number
                deletions: number
                patch: string | null
              }[]
              filesPage: number
              /** True when the PR touches more files than `files` holds. */
              filesHasMore: boolean
              /** Existing 行内评审评论 filed under their file + line. */
              inlineComments: {
                path: string
                line: number | null
                originalLine: number | null
                side: string
                body: string
                author: string
                url: string
                createdAt: string
              }[]
              updatedAt: string
              viewerLogin?: string | null
            }
          }
        | { ok: false; error: { code: string; message: string; retryAfterMs?: number } }
    }
    'board.addComment': {
      input: { owner?: string; name?: string; kind?: 'issue' | 'pr'; number: number; body: string }
      output:
        | {
            ok: true
            comment: { id: number; author: string; body: string; url: string; createdAt: string }
          }
        | { ok: false; error: { code: string; message: string; retryAfterMs?: number } }
    }
    'board.submitPrReview': {
      input: {
        owner?: string
        name?: string
        number: number
        event: 'APPROVE' | 'REQUEST_CHANGES' | 'COMMENT'
        body: string
      }
      output:
        | {
            ok: true
            review: {
              id: number
              author: string
              body: string
              url: string
              createdAt: string
              state: 'APPROVED' | 'CHANGES_REQUESTED' | 'COMMENTED'
              reviewState: 'approved' | 'changes_requested' | 'commented'
            }
          }
        | { ok: false; error: { code: string; message: string; retryAfterMs?: number } }
    }
    /** Later files pages for a PR whose changed files exceed one page (30). */
    'board.getPrFiles': {
      input: { owner?: string; name?: string; number: number; page?: number }
      output:
        | {
            ok: true
            files: {
              filename: string
              status: string
              additions: number
              deletions: number
              patch: string | null
            }[]
            page: number
            hasMore: boolean
          }
        | { ok: false; error: { code: string; message: string; retryAfterMs?: number } }
    }
    'board.listRepos': {
      output: {
        repos: { owner: string; name: string; path: string; displayName: string }[]
      }
    }
    'board.openFile': {
      input: { path: string; workspaceId?: string }
      output: { ok: true } | { ok: false; error: BoardError }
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
        /** Wide Issue tree: draw the active row's blocking edges. */
        issueLines?: boolean
        /** Wide Issue tree: draw every blocking edge in the right-hand rail. */
        issueRail?: boolean
        /** The row whose lines stay visible while scrolling; `null` clears it. */
        issuePinned?: number | null
      }
      output: { ok: true }
    }
  }

  interface PluginPanelEvents {
    /** Posted by the `githubBoard.refresh` command; each open panel refetches. */
    'board.refresh': Record<string, never>
  }
}
