export type DataSource = 'github' | 'local'
export type RepoRef = { owner: string; name: string; url: string }
export type Person = { login: string; name: string | null }
export type Label = { name: string; color: string }

export type IssueWorkState = 'todo' | 'in_progress' | 'in_review' | 'closed'
export type PrStatus = 'draft' | 'open' | 'review' | 'merged' | 'closed'

export type IssueNode = {
  kind: 'issue'
  number: number
  /** Optional display label (e.g. `#01` or `#01 (auth)` in local mode). */
  displayId?: string
  /** Optional local file path to open in the Orca editor. */
  localPath?: string
  title: string
  url: string
  state: 'open' | 'closed'
  workState: IssueWorkState
  assignees: Person[]
  labels: Label[]
  parent: number | null
  subIssues: number[]
  /** Present when the issue has sub-issues; counts all of them, including hidden closed ones. */
  subIssueProgress?: { done: number; total: number }
  blockedBy: number[]
  blocking: number[]
  /** Cross-repository blockers as `owner/repo#N` chips; never fetched or expanded. */
  crossRepoBlockedBy?: string[]
  /** Cross-repository issues this one blocks, as `owner/repo#N` chips. */
  crossRepoBlocking?: string[]
  duplicateOf: number | null
  relatesTo: number[]
  closedByPrs: number[]
  crossRepoRefs: string[]
  /**
   * Cross-repo PRs (e.g. closing PRs from other repos), as `owner/repo#N`.
   * The generic `crossRepoRefs` still carries them for backward compatibility;
   * the drawer reads this list to pick `/pull/` vs `/issues/` URLs.
   */
  crossRepoPrRefs?: string[]
  updatedAt: string
}

export type PrNode = {
  kind: 'pr'
  number: number
  title: string
  url: string
  state: 'open' | 'closed' | 'merged'
  status: PrStatus
  reviewState: 'none' | 'pending' | 'approved' | 'changes_requested'
  author: Person | null
  baseRef: string
  headRef: string
  stack: number[] | null
  closesIssues: number[]
  sameIssuePrs: number[]
  crossRepoRefs: string[]
  updatedAt: string
}

export type RelationEdge = {
  from: number
  to: number
  kind: 'parent' | 'blocks' | 'duplicate' | 'relates' | 'stack' | 'same_issue'
  strength: 'hard' | 'soft'
  crossRepo?: boolean
}

export type IssueGroup = {
  key: string
  title: string
  kind: 'epic' | 'orphan'
  issueNumbers: number[]
  hiddenCount?: number
  docPath?: string
  docLabel?: string
}
export type PrGroup = { key: string; title: string; kind: 'stack' | 'issue' | 'standalone'; prNumbers: number[] }

/** One parallel batch of the execution-order layout; `index` is global, starting at 1. */
export type Wave = { index: number; issueNumbers: number[]; cycle?: boolean }

/** The waves of one epic, or of the issues that have no epic parent. */
export type IssueWaveGroup = {
  key: string
  title: string
  kind: 'epic' | 'orphan'
  waves: Wave[]
  docPath?: string
  docLabel?: string
}

export type FocusNeighborhood = { focus: number; upstream: number[]; downstream: number[]; tail: number[] }

export type BoardModel = {
  /** Data source that produced this model; defaults to `'github'` when omitted. */
  source?: DataSource
  /** The Orca workspace ID this model was resolved for, when known. */
  workspaceId?: string
  repo: RepoRef
  fetchedAt: string
  stale: boolean
  /** The focused workspace's branch, when the host reports one. */
  currentBranch?: string
  issues: IssueNode[]
  prs: PrNode[]
  issueGroups: IssueGroup[]
  /** Execution-order waves, grouped by the same epic roots as `issueGroups`. */
  issueWaveGroups?: IssueWaveGroup[]
  prGroups: PrGroup[]
  edges: RelationEdge[]
  issueFocus: Record<string, FocusNeighborhood>
  prFocus: Record<string, FocusNeighborhood>
  counts: { openIssues: number; openPrs: number; hiddenIssues: number; hiddenPrs: number }
  empty: boolean
  demo: boolean
  /** Set when this model is the last good data after a failed refresh. */
  lastError?: { code: BoardErrorCode; message: string }
}

export type BoardErrorCode =
  | 'no_workspace'
  | 'no_remote'
  | 'not_github_remote'
  | 'no_token'
  | 'token_forbidden'
  | 'rate_limited'
  | 'network'
  | 'repo_not_found'
  | 'empty_repo'
  | 'unknown'

export type BoardError = { code: BoardErrorCode; message: string; retryAfterMs?: number }
export type BoardResult = { ok: true; model: BoardModel } | { ok: false; error: BoardError }

/** The empty model every surface renders until real data lands. */
export function placeholderModel(
  repo: RepoRef,
  demo = false,
  source: DataSource = 'github'
): BoardModel {
  return {
    source,
    repo,
    fetchedAt: new Date().toISOString(),
    stale: false,
    issues: [],
    prs: [],
    issueGroups: [],
    prGroups: [],
    edges: [],
    issueFocus: {},
    prFocus: {},
    counts: { openIssues: 0, openPrs: 0, hiddenIssues: 0, hiddenPrs: 0 },
    empty: true,
    demo
  }
}
