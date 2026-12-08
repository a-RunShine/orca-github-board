import type {
  RawGitHubData,
  RawIssue,
  RawIssueRef,
  RawPerson,
  RawPullRequest
} from './github.ts'
import type {
  BoardModel,
  FocusNeighborhood,
  IssueGroup,
  IssueNode,
  IssueWaveGroup,
  IssueWorkState,
  Person,
  PrGroup,
  PrNode,
  PrStatus,
  RelationEdge,
  RepoRef,
  Wave
} from './model.ts'

export type BuildInput = RawGitHubData & {
  repo: RepoRef
  includeClosed: boolean
  fetchedAt?: string
  currentBranch?: string
  /** Unfiltered counts from GitHub; when absent the fetched nodes stand in for them. */
  totalIssues?: number | null
  totalPrs?: number | null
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
  // GitHub's unfiltered total is authoritative; fixtures without it fall back to fetched nodes.
  const totalIssues = input.totalIssues ?? input.issues.length
  const totalPrs = input.totalPrs ?? input.prs.length

  const visibleIssues = input.includeClosed
    ? input.issues
    : input.issues.filter((issue) => issue.state === 'OPEN')
  const visiblePrs = input.includeClosed
    ? input.prs
    : input.prs.filter((pr) => pr.state === 'OPEN')

  const issues = visibleIssues.map((issue) => toIssueNode(issue, index, openPrsByIssue))
  const visibleNumbers = new Set(issues.map((issue) => issue.number))
  const prs = buildPrNodes(visiblePrs, repoFullName)

  // Wave layering uses the same topmost-root grouping as the tree. Relation refs
  // already carry the target's state, so a blocker that is known closed is
  // dropped here even when the visible model no longer includes it.
  const closedBlockers = collectClosedBlockers(input.issues, repoFullName)
  const issueWaveGroups = buildIssueWaves(
    issues.map((issue) => {
      const root = resolveRoot(issue.number, index)
      return {
        number: issue.number,
        state: issue.state,
        blockedBy: issue.blockedBy.filter((number) => !closedBlockers.has(number)),
        root,
        epic: isParentIssue(root, index),
        groupTitle: index.byNumber.get(root)?.title ?? `#${root}`
      }
    })
  )

  return {
    repo: input.repo,
    fetchedAt: input.fetchedAt ?? new Date().toISOString(),
    stale: false,
    ...(input.currentBranch ? { currentBranch: input.currentBranch } : {}),
    issues,
    prs,
    issueGroups: buildIssueGroups(visibleIssues, index),
    issueWaveGroups,
    prGroups: buildPrGroups(prs),
    edges: [...buildIssueEdges(input.issues, visibleNumbers, repoFullName), ...buildPrEdges(prs)],
    issueFocus: buildIssueFocus(issues),
    prFocus: buildPrFocus(prs),
    counts: {
      openIssues,
      openPrs,
      hiddenIssues: input.includeClosed ? 0 : Math.max(0, totalIssues - openIssues),
      hiddenPrs: input.includeClosed ? 0 : Math.max(0, totalPrs - openPrs)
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
  const pushCross = (ref: RawIssueRef, list: string[]): void => {
    const repo = ref.repository?.nameWithOwner
    if (repo) pushUnique(list, `${repo}#${ref.number}`)
  }
  const cross = (ref: RawIssueRef): void => pushCross(ref, crossRepoRefs)
  /** Same-repository numbers; cross-repository refs join the generic tail and the optional specific list. */
  const sameNumbers = (nodes: RawIssueRef[] | undefined, crossList?: string[]): number[] => {
    const numbers: number[] = []
    for (const ref of nodes ?? []) {
      if (isSameRepo(ref, index.repoFullName)) pushUnique(numbers, ref.number)
      else {
        cross(ref)
        if (crossList && crossList !== crossRepoRefs) pushCross(ref, crossList)
      }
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
  const crossRepoBlockedBy: string[] = []
  const crossRepoBlocking: string[] = []
  const blockedBy = sameNumbers(issue.blockedBy?.nodes, crossRepoBlockedBy)
  const blocking = sameNumbers(issue.blocking?.nodes, crossRepoBlocking)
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
    ...(crossRepoBlockedBy.length > 0 ? { crossRepoBlockedBy } : {}),
    ...(crossRepoBlocking.length > 0 ? { crossRepoBlocking } : {}),
    duplicateOf: duplicateNumber,
    relatesTo,
    closedByPrs,
    crossRepoRefs,
    updatedAt: issue.updatedAt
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

/** PR nodes, with stacks, closing references and same-issue siblings resolved. */
function buildPrNodes(prs: RawPullRequest[], repoFullName: string): PrNode[] {
  const nativeStacks = new Map<number, number[]>()
  for (const pr of prs) {
    const stack = nativeStackOf(pr)
    if (stack) nativeStacks.set(pr.number, stack)
  }
  const inferred = inferStacks(prs.filter((pr) => !nativeStacks.has(pr.number)))

  const nodes: PrNode[] = prs.map((pr) => {
    const closing = closingRefs(pr, repoFullName)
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

function closingRefs(pr: RawPullRequest, repoFullName: string): ClosingRefs {
  const issues: number[] = []
  const crossRepo: string[] = []
  for (const node of pr.closingIssuesReferences?.nodes ?? []) {
    const nameWithOwner = node.repository?.nameWithOwner
    if (sameRepoName(nameWithOwner, repoFullName)) {
      if (!issues.includes(node.number)) issues.push(node.number)
      continue
    }
    const ref = `${nameWithOwner}#${node.number}`
    if (!crossRepo.includes(ref)) crossRepo.push(ref)
  }
  return { issues, crossRepo }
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

/** Each visible stack once, base → head; shared by the group list and the edge painter. */
type VisibleStack = { key: string; numbers: number[] }

function visibleStacks(
  prs: PrNode[],
  byNumber: Map<number, PrNode>
): VisibleStack[] {
  const stacks: VisibleStack[] = []
  const seen = new Set<string>()
  for (const node of prs) {
    if (!node.stack) continue
    const numbers = node.stack.filter((number) => byNumber.has(number))
    if (numbers.length < 2) continue
    const key = numbers.join(',')
    if (seen.has(key)) continue
    seen.add(key)
    stacks.push({ key, numbers })
  }
  return stacks
}

function buildPrGroups(prs: PrNode[]): PrGroup[] {
  const byNumber = new Map(prs.map((node) => [node.number, node]))
  const stackGroups: PrGroup[] = []

  for (const stack of visibleStacks(prs, byNumber)) {
    const base = byNumber.get(stack.numbers[0])
    const head = byNumber.get(stack.numbers[stack.numbers.length - 1])
    if (!base || !head) continue
    stackGroups.push({
      key: `stack:${stack.key}`,
      title: `PR 栈 #${base.number} → #${head.number}`,
      kind: 'stack',
      prNumbers: stack.numbers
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

  for (const stack of visibleStacks(prs, byNumber)) {
    for (let index = 0; index < stack.numbers.length - 1; index += 1) {
      const from = stack.numbers[index]
      const to = stack.numbers[index + 1]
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

/**
 * Each PR's focus neighbourhood: the base PR upstream, stacked and same-issue
 * PRs downstream, closed issues as the tail. Only visible PR numbers enter the
 * upstream/downstream lists; issues stay in the tail.
 */
function buildPrFocus(prs: PrNode[]): Record<string, FocusNeighborhood> {
  const byNumber = new Map(prs.map((node) => [node.number, node]))
  const focus: Record<string, FocusNeighborhood> = {}

  for (const node of prs) {
    const upstream = basePrOf(node, prs, byNumber)
    const downstream: number[] = []

    for (const number of stackedChildrenOf(node, prs, byNumber)) pushUnique(downstream, number)
    for (const number of node.sameIssuePrs) {
      if (number === upstream || downstream.includes(number)) continue
      if (byNumber.has(number)) pushUnique(downstream, number)
    }

    focus[String(node.number)] = {
      focus: node.number,
      upstream: upstream === null ? [] : [upstream],
      downstream,
      tail: unique(node.closesIssues)
    }
  }
  return focus
}

/** The PR this one is based on: the previous stack entry, or the base/head chain. */
function basePrOf(
  node: PrNode,
  prs: PrNode[],
  byNumber: Map<number, PrNode>
): number | null {
  if (node.stack) {
    const at = node.stack.indexOf(node.number)
    const previous = at > 0 ? node.stack[at - 1] : undefined
    return previous !== undefined && byNumber.has(previous) ? previous : null
  }
  const candidates = prs
    .filter((other) => other.number !== node.number && other.headRef === node.baseRef)
    .sort((a, b) => a.number - b.number)
  return candidates.length === 1 ? candidates[0].number : null
}

/** PRs stacked directly on top of this one, in stable number order. */
function stackedChildrenOf(
  node: PrNode,
  prs: PrNode[],
  byNumber: Map<number, PrNode>
): number[] {
  if (node.stack) {
    const at = node.stack.indexOf(node.number)
    if (at < 0) return []
    return node.stack.slice(at + 1).filter((number) => byNumber.has(number))
  }
  return prs
    .filter((other) => other.number !== node.number && other.baseRef === node.headRef)
    .sort((a, b) => a.number - b.number)
    .map((other) => other.number)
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

/** One visible issue as the wave algorithm sees it: its group root and same-repo blockers. */
export type WaveIssueInput = {
  number: number
  state: 'open' | 'closed'
  /** Same-repository `blockedBy` numbers; cross-repository blockers never reach this list. */
  blockedBy: number[]
  /** Topmost same-repository parent, or the issue itself when it has no parent. */
  root: number
  /** Whether the group rooted at `root` is an epic (it has at least one visible child). */
  epic: boolean
  /** Title of the epic, or a placeholder for an orphan row. */
  groupTitle: string
}

/**
 * Kahn layering over the visible issue graph. Only open issues take part in the
 * dependency edges: a closed issue neither waits nor blocks, and a same-repo
 * blocker outside the visible set counts as closed. Cycles are emptied into one
 * flagged wave so the walk always terminates. Wave indices are global; the
 * groups only filter them, so an empty wave is simply absent from a group.
 */
export function buildIssueWaves(issues: WaveIssueInput[]): IssueWaveGroup[] {
  // An epic root is the block heading, not a work item: it never occupies a
  // wave. Children stay in the layering, so a blocked ticket can start wave 1.
  const items = issues.filter((issue) => !(issue.epic && issue.number === issue.root))
  const visible = new Map(items.map((issue) => [issue.number, issue]))

  // Unsatisfied blockers of each open issue. Closed or absent blockers are satisfied.
  const blockersOf = new Map<number, number[]>()
  for (const issue of items) {
    if (issue.state !== 'open') continue
    const blockers: number[] = []
    for (const number of issue.blockedBy) {
      if (number === issue.number) continue
      // Only a visible open issue can still hold this one back.
      const target = visible.get(number)
      if (target?.state === 'open') pushUnique(blockers, number)
    }
    blockersOf.set(issue.number, blockers)
  }

  const remaining = new Set(items.map((issue) => issue.number))
  const waves: Wave[] = []
  let index = 1
  while (remaining.size > 0) {
    const ready = [...remaining]
      .filter((number) => (blockersOf.get(number) ?? []).every((blocker) => !remaining.has(blocker)))
      .sort(ascending)
    if (ready.length === 0) {
      waves.push({ index, issueNumbers: [...remaining].sort(ascending), cycle: true })
      break
    }
    waves.push({ index, issueNumbers: ready })
    for (const number of ready) remaining.delete(number)
    index += 1
  }

  // Group by the same topmost root rule as `buildIssueGroups`, then filter each
  // global wave down to the group's members and drop the now-empty waves.
  const groups = new Map<
    string,
    { root: number; epic: boolean; title: string; members: Set<number> }
  >()
  for (const issue of items) {
    const key = issue.epic ? `epic:${issue.root}` : 'orphan'
    let group = groups.get(key)
    if (!group) {
      group = {
        root: issue.root,
        epic: issue.epic,
        title: issue.epic ? issue.groupTitle : '未归入 epic',
        members: new Set()
      }
      groups.set(key, group)
    }
    group.members.add(issue.number)
  }

  const epicGroups = [...groups.values()]
    .filter((group) => group.epic)
    .sort((left, right) => left.root - right.root)
  const orphan = groups.get('orphan')
  const ordered = orphan ? [...epicGroups, orphan] : epicGroups

  return ordered.map((group) => ({
    key: group.epic ? `epic:${group.root}` : 'orphan',
    title: group.title,
    kind: group.epic ? 'epic' : 'orphan',
    waves: waves
      .map((wave) => ({
        ...wave,
        issueNumbers: wave.issueNumbers.filter((number) => group.members.has(number))
      }))
      .filter((wave) => wave.issueNumbers.length > 0)
  }))
}

/** Same-repository issue numbers known closed, from issue nodes and relation refs. */
function collectClosedBlockers(issues: RawIssue[], repoFullName: string): Set<number> {
  const closed = new Set<number>()
  for (const issue of issues) {
    if (issue.state === 'CLOSED') closed.add(issue.number)
    for (const ref of [...(issue.blockedBy?.nodes ?? []), ...(issue.blocking?.nodes ?? [])]) {
      if (isSameRepo(ref, repoFullName) && ref.state === 'CLOSED') closed.add(ref.number)
    }
  }
  return closed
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

/**
 * Focus neighbourhoods for every visible issue. Upstream is the parent plus the
 * issues blocking it; downstream is its children plus the issues it blocks; tail
 * is the pull requests that close it. Empty groups stay in the record.
 */
function buildIssueFocus(issues: IssueNode[]): Record<string, FocusNeighborhood> {
  const focus: Record<string, FocusNeighborhood> = {}
  for (const issue of issues) {
    focus[String(issue.number)] = {
      focus: issue.number,
      upstream: sortedNumbers([issue.parent, ...issue.blockedBy]),
      downstream: sortedNumbers([...issue.subIssues, ...issue.blocking]),
      tail: sortedNumbers(issue.closedByPrs)
    }
  }
  return focus
}

/** Drops nulls and duplicates, then sorts ascending so the UI renders a stable list. */
function sortedNumbers(numbers: (number | null)[]): number[] {
  const seen = new Set<number>()
  const result: number[] = []
  for (const number of numbers) {
    if (number === null || seen.has(number)) continue
    seen.add(number)
    result.push(number)
  }
  return result.sort(ascending)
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

function isSameRepo(ref: RawIssueRef, repoFullName: string): boolean {
  return sameRepoName(ref.repository?.nameWithOwner, repoFullName)
}

/** One same-repository rule for issues, PRs and closing refs. Missing repo means this repo. */
function sameRepoName(nameWithOwner: string | null | undefined, repoFullName: string): boolean {
  return !nameWithOwner || nameWithOwner.toLowerCase() === repoFullName.toLowerCase()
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
