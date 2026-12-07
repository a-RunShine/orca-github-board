import type { RawGitHubData, RawIssue, RawPerson, RawPullRequest } from './github.ts'
import type {
  BoardModel,
  IssueNode,
  IssueWorkState,
  Person,
  PrNode,
  PrStatus,
  RepoRef
} from './model.ts'

export type BuildInput = RawGitHubData & {
  repo: RepoRef
  includeClosed: boolean
  fetchedAt?: string
}

/**
 * Turns the raw GitHub nodes into the flat board model. Relations, groups and
 * focus neighbourhoods are filled by the tickets that render them.
 */
export function buildModel(input: BuildInput): BoardModel {
  const openIssues = input.issues.filter((issue) => issue.state === 'OPEN').length
  const openPrs = input.prs.filter((pr) => pr.state === 'OPEN').length

  const visibleIssues = input.includeClosed
    ? input.issues
    : input.issues.filter((issue) => issue.state === 'OPEN')
  const visiblePrs = input.includeClosed
    ? input.prs
    : input.prs.filter((pr) => pr.state === 'OPEN')

  return {
    repo: input.repo,
    fetchedAt: input.fetchedAt ?? new Date().toISOString(),
    stale: false,
    issues: visibleIssues.map(toIssueNode),
    prs: visiblePrs.map(toPrNode),
    issueGroups: [],
    prGroups: [],
    edges: [],
    issueFocus: {},
    prFocus: {},
    counts: {
      openIssues,
      openPrs,
      hiddenIssues: input.issues.length - visibleIssues.length,
      hiddenPrs: input.prs.length - visiblePrs.length
    },
    empty: openIssues === 0 && openPrs === 0,
    demo: false
  }
}

function toIssueNode(issue: RawIssue): IssueNode {
  return {
    kind: 'issue',
    number: issue.number,
    title: issue.title,
    url: issue.url,
    state: issue.state === 'CLOSED' ? 'closed' : 'open',
    workState: issueWorkState(issue),
    assignees: (issue.assignees?.nodes ?? []).map(toPerson),
    labels: (issue.labels?.nodes ?? []).map((label) => ({
      name: label.name,
      color: label.color
    })),
    parent: issue.parent?.number ?? null,
    subIssues: (issue.subIssues?.nodes ?? []).map((node) => node.number),
    blockedBy: [],
    blocking: [],
    duplicateOf: null,
    relatesTo: [],
    closedByPrs: [],
    crossRepoRefs: [],
    updatedAt: issue.updatedAt
  }
}

function toPrNode(pr: RawPullRequest): PrNode {
  return {
    kind: 'pr',
    number: pr.number,
    title: pr.title,
    url: pr.url,
    state: pr.state === 'MERGED' ? 'merged' : pr.state === 'CLOSED' ? 'closed' : 'open',
    status: prStatus(pr),
    reviewState: reviewState(pr.reviewDecision),
    author: pr.author ? toPerson(pr.author) : null,
    baseRef: pr.baseRefName,
    headRef: pr.headRefName,
    stack: null,
    closesIssues: (pr.closingIssuesReferences?.nodes ?? []).map((node) => node.number),
    sameIssuePrs: [],
    crossRepoRefs: [],
    updatedAt: pr.updatedAt
  }
}

function toPerson(person: RawPerson): Person {
  return { login: person.login, name: person.name ?? null }
}

/** Closed issues are the only definitive state here; PRs refine the open ones in T4. */
function issueWorkState(issue: RawIssue): IssueWorkState {
  return issue.state === 'CLOSED' ? 'closed' : 'todo'
}

function prStatus(pr: RawPullRequest): PrStatus {
  if (pr.state === 'MERGED') return 'merged'
  if (pr.state === 'CLOSED') return 'closed'
  if (pr.isDraft) return 'draft'
  if (pr.reviewDecision === 'REVIEW_REQUIRED') return 'review'
  return 'open'
}

function reviewState(decision: RawPullRequest['reviewDecision']): PrNode['reviewState'] {
  if (decision === 'APPROVED') return 'approved'
  if (decision === 'CHANGES_REQUESTED') return 'changes_requested'
  if (decision === 'REVIEW_REQUIRED') return 'pending'
  return 'none'
}
