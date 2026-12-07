import type { RawGitHubData, RawIssue, RawPerson, RawPullRequest, RawRef } from './github.ts'
import type {
  BoardModel,
  IssueGroup,
  IssueNode,
  IssueWorkState,
  Person,
  PrNode,
  PrStatus,
  RelationEdge,
  RepoRef
} from './model.ts'

export type BuildInput = RawGitHubData & {
  repo: RepoRef
  includeClosed: boolean
  fetchedAt?: string
}

/** Issue numbers pointing at each parent, in display order (subIssues first, then number). */
type IssueIndex = {
  repoFullName: string
  byNumber: Map<number, RawIssue>
  children: Map<number, number[]>
  roots: Map<number, number>
}

/**
 * Turns the raw GitHub nodes into the flat board model. Issue relations, groups and
 * issue edges are filled here; PR groups and focus neighbourhoods come later.
 */
export function buildModel(input: BuildInput): BoardModel {
  const repoFullName = `${input.repo.owner}/${input.repo.name}`
  const index = buildIndex(input.issues, repoFullName)
  const openPrsByIssue = indexOpenPrs(input.prs, repoFullName)

  const openIssues = input.issues.filter((issue) => issue.state === 'OPEN').length
  const openPrs = input.prs.filter((pr) => pr.state === 'OPEN').length

  const visibleIssues = input.includeClosed
    ? input.issues
    : input.issues.filter((issue) => issue.state === 'OPEN')
  const visiblePrs = input.includeClosed
    ? input.prs
    : input.prs.filter((pr) => pr.state === 'OPEN')

  const issues = visibleIssues.map((issue) => toIssueNode(issue, index, openPrsByIssue))
  const visibleNumbers = new Set(issues.map((issue) => issue.number))

  return {
    repo: input.repo,
    fetchedAt: input.fetchedAt ?? new Date().toISOString(),
    stale: false,
    issues,
    prs: visiblePrs.map(toPrNode),
    issueGroups: buildIssueGroups(visibleIssues, index),
    prGroups: [],
    edges: buildIssueEdges(input.issues, visibleNumbers, repoFullName),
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

function buildIndex(issues: RawIssue[], repoFullName: string): IssueIndex {
  const byNumber = new Map(issues.map((issue) => [issue.number, issue]))
  const listedChildren = new Map<number, number[]>()
  for (const issue of issues) {
    const listed = (issue.subIssues?.nodes ?? [])
      .filter((ref) => isSameRepo(ref, repoFullName))
      .map((ref) => ref.number)
    listedChildren.set(issue.number, unique(listed))
  }

  // Children known only through their own `parent` pointer append in number order.
  const appendedChildren = new Map<number, number[]>()
  for (const issue of issues) {
    const parent = issue.parent
    if (!parent || !isSameRepo(parent, repoFullName)) continue
    if ((listedChildren.get(parent.number) ?? []).includes(issue.number)) continue
    const extra = appendedChildren.get(parent.number) ?? []
    if (!extra.includes(issue.number)) extra.push(issue.number)
    appendedChildren.set(parent.number, extra)
  }

  const children = new Map<number, number[]>()
  const allParents = new Set([...listedChildren.keys(), ...appendedChildren.keys()])
  for (const parent of allParents) {
    children.set(parent, [
      ...(listedChildren.get(parent) ?? []),
      ...[...(appendedChildren.get(parent) ?? [])].sort(ascending)
    ])
  }

  const roots = new Map<number, number>()
  return { repoFullName, byNumber, children, roots }
}

function indexOpenPrs(prs: RawPullRequest[], repoFullName: string): Map<number, RawPullRequest[]> {
  const byIssue = new Map<number, RawPullRequest[]>()
  for (const pr of prs) {
    if (pr.state !== 'OPEN') continue
    for (const ref of pr.closingIssuesReferences?.nodes ?? []) {
      if (!isSameRepo(ref, repoFullName)) continue
      const list = byIssue.get(ref.number) ?? []
      list.push(pr)
      byIssue.set(ref.number, list)
    }
  }
  return byIssue
}

function toIssueNode(
  issue: RawIssue,
  index: IssueIndex,
  openPrsByIssue: Map<number, RawPullRequest[]>
): IssueNode {
  const crossRepoRefs: string[] = []
  const cross = (ref: RawRef): void => {
    const repo = ref.repository?.nameWithOwner
    if (repo) pushUnique(crossRepoRefs, `${repo}#${ref.number}`)
  }
  const sameNumbers = (nodes: RawRef[] | undefined): number[] => {
    const numbers: number[] = []
    for (const ref of nodes ?? []) {
      if (isSameRepo(ref, index.repoFullName)) pushUnique(numbers, ref.number)
      else cross(ref)
    }
    return numbers
  }

  const parent = issue.parent
  let parentNumber: number | null = null
  if (parent) {
    if (isSameRepo(parent, index.repoFullName)) parentNumber = parent.number
    else cross(parent)
  }
  const subIssues = sameNumbers(issue.subIssues?.nodes)
  const blockedBy = sameNumbers(issue.blockedBy?.nodes)
  const blocking = sameNumbers(issue.blocking?.nodes)
  const duplicateOf = issue.duplicateOf
  let duplicateNumber: number | null = null
  if (duplicateOf) {
    if (isSameRepo(duplicateOf, index.repoFullName)) duplicateNumber = duplicateOf.number
    else cross(duplicateOf)
  }
  const relatesTo = sameNumbers(issue.relatesTo?.nodes)
  const closedByPrs = sameNumbers(issue.closedByPullRequestsReferences?.nodes)
  const progress = subIssueProgress(issue, index)

  return {
    kind: 'issue',
    number: issue.number,
    title: issue.title,
    url: issue.url,
    state: issue.state === 'CLOSED' ? 'closed' : 'open',
    workState: issueWorkState(issue, openPrsByIssue),
    assignees: (issue.assignees?.nodes ?? []).map(toPerson),
    labels: (issue.labels?.nodes ?? []).map((label) => ({
      name: label.name,
      color: label.color
    })),
    parent: parentNumber,
    subIssues,
    ...(progress ? { subIssueProgress: progress } : {}),
    blockedBy,
    blocking,
    duplicateOf: duplicateNumber,
    relatesTo,
    closedByPrs,
    crossRepoRefs,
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

/** An open issue is in review only when an open linked PR is waiting for review. */
function issueWorkState(
  issue: RawIssue,
  openPrsByIssue: Map<number, RawPullRequest[]>
): IssueWorkState {
  if (issue.state === 'CLOSED') return 'closed'
  const closing = openPrsByIssue.get(issue.number) ?? []
  if (closing.length === 0) return 'todo'
  if (closing.some((pr) => reviewState(pr.reviewDecision) === 'pending')) return 'in_review'
  return 'in_progress'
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

function subIssueProgress(
  issue: RawIssue,
  index: IssueIndex
): { done: number; total: number } | undefined {
  const summary = issue.subIssuesSummary
  if (summary && Number.isFinite(summary.total)) {
    if (summary.total <= 0) return undefined
    const done = Math.max(0, Math.min(summary.total, summary.completed ?? 0))
    return { done, total: summary.total }
  }

  const descendants = collectDescendants(issue.number, index)
  if (descendants.length === 0) return undefined
  const done = descendants.filter(
    (number) => index.byNumber.get(number)?.state === 'CLOSED'
  ).length
  return { done, total: descendants.length }
}

function collectDescendants(root: number, index: IssueIndex): number[] {
  const found: number[] = []
  const seen = new Set<number>([root])
  const walk = (number: number): void => {
    for (const child of index.children.get(number) ?? []) {
      if (seen.has(child)) continue
      seen.add(child)
      found.push(child)
      walk(child)
    }
  }
  walk(root)
  return found
}

function buildIssueGroups(visibleIssues: RawIssue[], index: IssueIndex): IssueGroup[] {
  const visible = new Set(visibleIssues.map((issue) => issue.number))
  const members = new Map<string, number[]>()

  for (const issue of visibleIssues) {
    const root = resolveRoot(issue.number, index)
    const key = isParentIssue(root, index) ? `epic:${root}` : 'orphan'
    const list = members.get(key) ?? []
    list.push(issue.number)
    members.set(key, list)
  }

  const epicGroups: { root: number; group: IssueGroup }[] = []
  for (const [key, numbers] of members) {
    if (key === 'orphan') continue
    const root = Number(key.slice('epic:'.length))
    epicGroups.push({
      root,
      group: {
        key,
        title: index.byNumber.get(root)?.title ?? `#${root}`,
        kind: 'epic',
        issueNumbers: flatten([root], visible, index, numbers)
      }
    })
  }
  epicGroups.sort((left, right) => left.root - right.root)

  const groups = epicGroups.map((entry) => entry.group)
  const orphanNumbers = members.get('orphan')
  if (orphanNumbers && orphanNumbers.length > 0) {
    groups.push({
      key: 'orphan',
      title: '未归入 epic',
      kind: 'orphan',
      issueNumbers: flatten([...orphanNumbers].sort(ascending), visible, index, orphanNumbers)
    })
  }
  return groups
}

/** A root with at least one same-repository child is an epic / parent issue. */
function isParentIssue(number: number, index: IssueIndex): boolean {
  return (index.children.get(number)?.length ?? 0) > 0
}

/**
 * Depth-first order: a parent before its children, children in GitHub order.
 * Hidden nodes are walked through so their visible descendants still appear.
 */
function flatten(
  starts: number[],
  visible: Set<number>,
  index: IssueIndex,
  members: number[]
): number[] {
  const order: number[] = []
  const seen = new Set<number>()
  const walk = (number: number): void => {
    if (seen.has(number)) return
    seen.add(number)
    if (visible.has(number)) order.push(number)
    for (const child of index.children.get(number) ?? []) walk(child)
  }
  for (const start of starts) walk(start)
  // Safety net for odd data (cycles, missing parents): keep every visible member once.
  for (const number of [...members].sort(ascending)) walk(number)
  return order
}

function resolveRoot(number: number, index: IssueIndex): number {
  const cached = index.roots.get(number)
  if (cached !== undefined) return cached

  let current = number
  const seen = new Set<number>([number])
  for (;;) {
    const issue = index.byNumber.get(current)
    const parent = issue?.parent
    if (!parent || !isSameRepo(parent, index.repoFullName)) break
    if (seen.has(parent.number)) break
    seen.add(parent.number)
    current = parent.number
  }
  index.roots.set(number, current)
  return current
}

function buildIssueEdges(
  issues: RawIssue[],
  visible: Set<number>,
  repoFullName: string
): RelationEdge[] {
  const edges: RelationEdge[] = []
  const seen = new Set<string>()

  const add = (
    from: number,
    to: number,
    kind: RelationEdge['kind'],
    strength: RelationEdge['strength'],
    unordered = false
  ): void => {
    if (from === to || !visible.has(from) || !visible.has(to)) return
    let start = from
    let end = to
    if (unordered && end < start) [start, end] = [end, start]
    const key = unordered
      ? `${kind}:${Math.min(from, to)}:${Math.max(from, to)}`
      : `${kind}:${from}:${to}`
    if (seen.has(key)) return
    seen.add(key)
    edges.push({ from: start, to: end, kind, strength })
  }

  for (const issue of issues) {
    const parent = issue.parent
    if (parent && isSameRepo(parent, repoFullName)) {
      add(parent.number, issue.number, 'parent', 'hard')
    }
    for (const ref of issue.blockedBy?.nodes ?? []) {
      if (isSameRepo(ref, repoFullName)) add(ref.number, issue.number, 'blocks', 'hard')
    }
    for (const ref of issue.blocking?.nodes ?? []) {
      if (isSameRepo(ref, repoFullName)) add(issue.number, ref.number, 'blocks', 'hard')
    }
    const duplicate = issue.duplicateOf
    if (duplicate && isSameRepo(duplicate, repoFullName)) {
      add(issue.number, duplicate.number, 'duplicate', 'soft')
    }
    for (const ref of issue.relatesTo?.nodes ?? []) {
      if (isSameRepo(ref, repoFullName)) add(issue.number, ref.number, 'relates', 'soft', true)
    }
  }
  return edges
}

function isSameRepo(ref: RawRef, repoFullName: string): boolean {
  const full = ref.repository?.nameWithOwner
  // Fixtures and older payloads may omit the repository; assume the current one.
  return !full || full.toLowerCase() === repoFullName.toLowerCase()
}

function unique(numbers: number[]): number[] {
  const seen = new Set<number>()
  const result: number[] = []
  for (const number of numbers) {
    if (seen.has(number)) continue
    seen.add(number)
    result.push(number)
  }
  return result
}

function pushUnique<T>(list: T[], value: T): void {
  if (!list.includes(value)) list.push(value)
}

function ascending(left: number, right: number): number {
  return left - right
}
