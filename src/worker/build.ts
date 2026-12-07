import type { RawGitHubData, RawIssue, RawPerson, RawPullRequest } from './github.ts'
import type {
  BoardModel,
  IssueNode,
  IssueWorkState,
  Person,
  PrGroup,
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

  const prs = buildPrNodes(visiblePrs, input.repo)

  return {
    repo: input.repo,
    fetchedAt: input.fetchedAt ?? new Date().toISOString(),
    stale: false,
    issues: visibleIssues.map(toIssueNode),
    prs,
    issueGroups: [],
    prGroups: buildPrGroups(prs),
    edges: buildPrEdges(prs),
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

function toPerson(person: RawPerson): Person {
  return { login: person.login, name: person.name ?? null }
}

/** PR nodes, with stacks, closing references and same-issue siblings resolved. */
function buildPrNodes(prs: RawPullRequest[], repo: RepoRef): PrNode[] {
  const nativeStacks = new Map<number, number[]>()
  for (const pr of prs) {
    const stack = nativeStackOf(pr)
    if (stack) nativeStacks.set(pr.number, stack)
  }
  const inferred = inferStacks(prs.filter((pr) => !nativeStacks.has(pr.number)))

  const nodes: PrNode[] = prs.map((pr) => {
    const closing = closingRefs(pr, repo)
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
      stack: nativeStacks.get(pr.number) ?? inferred.get(pr.number) ?? null,
      closesIssues: closing.issues,
      sameIssuePrs: [],
      crossRepoRefs: closing.crossRepo,
      updatedAt: pr.updatedAt
    }
  })

  const sameIssue = sameIssueIndex(nodes)
  for (const node of nodes) node.sameIssuePrs = sameIssue.get(node.number) ?? []
  return nodes
}

/** Native stack numbers in base → head order, or null when the PR is not stacked. */
function nativeStackOf(pr: RawPullRequest): number[] | null {
  const entries = pr.stack?.entries?.nodes
  if (!Array.isArray(entries) || entries.length < 2) return null

  const ordered = entries
    .map((entry) => ({ position: entry.position, number: entry.pullRequest?.number }))
    .filter((entry): entry is { position: number; number: number } => typeof entry.number === 'number')
    .sort((a, b) => a.position - b.position)

  const numbers: number[] = []
  for (const entry of ordered) {
    if (!numbers.includes(entry.number)) numbers.push(entry.number)
  }
  return numbers.length >= 2 ? numbers : null
}

/**
 * Without a native stack, a PR whose base branch matches another PR's head branch
 * sits on top of it. Only linear, acyclic chains become stacks; anything ambiguous
 * stays null so it falls back to issue grouping.
 */
function inferStacks(prs: RawPullRequest[]): Map<number, number[]> {
  const sorted = [...prs].sort((a, b) => a.number - b.number)
  const byHead = new Map<string, number[]>()
  for (const pr of sorted) {
    if (!pr.headRefName) continue
    const numbers = byHead.get(pr.headRefName) ?? []
    numbers.push(pr.number)
    byHead.set(pr.headRefName, numbers)
  }

  const parentOf = new Map<number, number>()
  for (const pr of sorted) {
    if (!pr.baseRefName) continue
    for (const candidate of byHead.get(pr.baseRefName) ?? []) {
      if (candidate === pr.number) continue
      if (createsCycle(pr.number, candidate, parentOf)) continue
      parentOf.set(pr.number, candidate)
      break
    }
  }

  const childrenOf = new Map<number, number[]>()
  for (const [child, parent] of parentOf) {
    const children = childrenOf.get(parent) ?? []
    children.push(child)
    childrenOf.set(parent, children)
  }

  const stacks = new Map<number, number[]>()
  for (const pr of sorted) {
    const chain = chainFor(pr.number, parentOf, childrenOf)
    if (chain.length < 2) continue
    for (const number of chain) stacks.set(number, chain)
  }
  return stacks
}

function createsCycle(
  child: number,
  parent: number,
  parentOf: Map<number, number>
): boolean {
  const seen = new Set<number>()
  let current: number | undefined = parent
  while (current !== undefined) {
    if (current === child || seen.has(current)) return true
    seen.add(current)
    current = parentOf.get(current)
  }
  return false
}

/** The longest linear chain through `start`, walked up to its base then down its head. */
function chainFor(
  start: number,
  parentOf: Map<number, number>,
  childrenOf: Map<number, number[]>
): number[] {
  let top = start
  const seenUp = new Set<number>([top])
  for (;;) {
    const parent = parentOf.get(top)
    if (parent === undefined || seenUp.has(parent)) break
    seenUp.add(parent)
    top = parent
  }

  const chain = [top]
  const seen = new Set<number>(chain)
  let current = top
  for (;;) {
    const children = (childrenOf.get(current) ?? []).filter((child) => !seen.has(child))
    if (children.length !== 1) break
    current = children[0]
    seen.add(current)
    chain.push(current)
  }
  return chain
}

type ClosingRefs = { issues: number[]; crossRepo: string[] }

function closingRefs(pr: RawPullRequest, repo: RepoRef): ClosingRefs {
  const issues: number[] = []
  const crossRepo: string[] = []
  for (const node of pr.closingIssuesReferences?.nodes ?? []) {
    const nameWithOwner = node.repository?.nameWithOwner
    if (!nameWithOwner || isSameRepo(nameWithOwner, repo)) {
      if (!issues.includes(node.number)) issues.push(node.number)
      continue
    }
    const ref = `${nameWithOwner}#${node.number}`
    if (!crossRepo.includes(ref)) crossRepo.push(ref)
  }
  return { issues, crossRepo }
}

function isSameRepo(nameWithOwner: string, repo: RepoRef): boolean {
  return nameWithOwner.toLowerCase() === `${repo.owner}/${repo.name}`.toLowerCase()
}

/** Other visible PRs closing at least one of the same issues, newest first. */
function sameIssueIndex(prs: PrNode[]): Map<number, number[]> {
  const result = new Map<number, number[]>()
  for (const node of prs) {
    const siblings = prs
      .filter(
        (other) =>
          other.number !== node.number &&
          other.closesIssues.some((issue) => node.closesIssues.includes(issue))
      )
      .sort(byUpdatedDesc)
      .map((other) => other.number)
    result.set(node.number, siblings)
  }
  return result
}

function byUpdatedDesc(a: { updatedAt: string; number: number }, b: { updatedAt: string; number: number }): number {
  const byTime = b.updatedAt.localeCompare(a.updatedAt)
  return byTime !== 0 ? byTime : a.number - b.number
}

function buildPrGroups(prs: PrNode[]): PrGroup[] {
  const byNumber = new Map(prs.map((node) => [node.number, node]))
  const stackGroups: PrGroup[] = []
  const seenStacks = new Set<string>()

  for (const node of prs) {
    if (!node.stack) continue
    const visible = node.stack.filter((number) => byNumber.has(number))
    if (visible.length < 2) continue
    const key = visible.join(',')
    if (seenStacks.has(key)) continue
    seenStacks.add(key)
    const base = byNumber.get(visible[0])
    const head = byNumber.get(visible[visible.length - 1])
    if (!base || !head) continue
    stackGroups.push({
      key: `stack:${key}`,
      title: `PR 栈 #${base.number} → #${head.number}`,
      kind: 'stack',
      prNumbers: visible
    })
  }

  const baseUpdatedAt = (group: PrGroup): string =>
    byNumber.get(group.prNumbers[0])?.updatedAt ?? ''
  stackGroups.sort((a, b) => {
    const byTime = baseUpdatedAt(b).localeCompare(baseUpdatedAt(a))
    return byTime !== 0 ? byTime : a.prNumbers[0] - b.prNumbers[0]
  })

  const stacked = new Set(stackGroups.flatMap((group) => group.prNumbers))
  const issueBuckets = new Map<number, PrNode[]>()
  const standalone: PrNode[] = []

  for (const node of prs) {
    if (stacked.has(node.number)) continue
    const issue = node.closesIssues[0]
    if (issue === undefined) {
      standalone.push(node)
      continue
    }
    const bucket = issueBuckets.get(issue) ?? []
    bucket.push(node)
    issueBuckets.set(issue, bucket)
  }

  const issueGroups: PrGroup[] = [...issueBuckets.entries()]
    .sort(([a], [b]) => a - b)
    .map(([issue, bucket]) => ({
      key: `issue:${issue}`,
      title: `关联 issue #${issue}`,
      kind: 'issue' as const,
      prNumbers: [...bucket].sort(byUpdatedDesc).map((node) => node.number)
    }))

  standalone.sort(byUpdatedDesc)

  const groups = [...stackGroups, ...issueGroups]
  if (standalone.length > 0) {
    groups.push({
      key: 'standalone',
      title: '独立 PR',
      kind: 'standalone',
      prNumbers: standalone.map((node) => node.number)
    })
  }
  return groups
}

/** Hard stack edges between adjacent visible PRs, plus soft same-issue links. */
function buildPrEdges(prs: PrNode[]): RelationEdge[] {
  const byNumber = new Map(prs.map((node) => [node.number, node]))
  const edges: RelationEdge[] = []
  const stackPairs = new Set<string>()
  const seenStacks = new Set<string>()

  for (const node of prs) {
    if (!node.stack) continue
    const visible = node.stack.filter((number) => byNumber.has(number))
    if (visible.length < 2) continue
    const key = visible.join(',')
    if (seenStacks.has(key)) continue
    seenStacks.add(key)
    for (let index = 0; index < visible.length - 1; index += 1) {
      const from = visible[index]
      const to = visible[index + 1]
      edges.push({ from, to, kind: 'stack', strength: 'hard' })
      stackPairs.add(pairKey(from, to))
    }
  }

  const seenIssues = new Set<number>()
  const softPairs = new Set<string>()
  for (const node of prs) {
    for (const issue of node.closesIssues) {
      if (seenIssues.has(issue)) continue
      seenIssues.add(issue)
      const members = prs
        .filter((other) => other.closesIssues.includes(issue))
        .sort(byUpdatedDesc)
      const first = members[0]
      if (!first) continue
      for (const other of members.slice(1)) {
        const pair = pairKey(first.number, other.number)
        if (stackPairs.has(pair) || softPairs.has(pair)) continue
        softPairs.add(pair)
        edges.push({ from: first.number, to: other.number, kind: 'same_issue', strength: 'soft' })
      }
    }
  }

  return edges
}

function pairKey(a: number, b: number): string {
  return a < b ? `${a}-${b}` : `${b}-${a}`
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
