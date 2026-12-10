import type {
  FocusNeighborhood,
  IssueGroup,
  IssueNode,
  IssueWaveGroup,
  RelationEdge,
  Wave
} from './model.ts'

export type StandardIssueInput = IssueNode & {
  /** Optional explicit group key when the adapter groups issues (e.g. `.scratch/` feature directory). */
  groupKey?: string
}

export type IssueGroupMeta = {
  key: string
  title: string
  kind: 'epic' | 'orphan'
  /** Optional sort rank; lower comes first. Ties break by key. */
  order?: number
  docPath?: string
  docLabel?: string
}

export type BuildIssueGraphInput = {
  /** All issues (open and closed) known to the adapter; visibility filtering happens inside. */
  issues: StandardIssueInput[]
  includeClosed: boolean
  /** Unfiltered total issue count when the adapter fetched a capped subset; defaults to `issues.length`. */
  totalIssues?: number | null
  /** Issue numbers known to be closed even if absent from `issues` (e.g. GitHub relation ref states). */
  closedBlockerNumbers?: ReadonlySet<number>
  /** Optional explicit group metadata keyed by `StandardIssueInput.groupKey`. */
  groups?: ReadonlyMap<string, IssueGroupMeta> | Record<string, IssueGroupMeta>
}

export type IssueGraphResult = {
  issues: IssueNode[]
  issueGroups: IssueGroup[]
  issueWaveGroups: IssueWaveGroup[]
  edges: RelationEdge[]
  issueFocus: Record<string, FocusNeighborhood>
  counts: { openIssues: number; hiddenIssues: number }
}

/** One visible issue as the wave algorithm sees it: its group root and same-source blockers. */
export type WaveIssueInput = {
  number: number
  state: 'open' | 'closed'
  /** Same-repository / same-source `blockedBy` numbers; cross-repository blockers never reach this list. */
  blockedBy: number[]
  /** Topmost same-source parent, or the issue itself when it has no parent. */
  root: number
  /** Whether the group rooted at `root` is an epic (it has at least one child). */
  epic: boolean
  /** Title of the epic, or a placeholder for an orphan row. */
  groupTitle: string
  /** Explicit group key when the adapter supplies groups directly (e.g. `.scratch/` feature directories). */
  groupKey?: string
  kind?: 'epic' | 'orphan'
  order?: number
  docPath?: string
  docLabel?: string
}

type IssueIndex = {
  byNumber: Map<number, StandardIssueInput>
  children: Map<number, number[]>
  roots: Map<number, number>
}

type ResolvedGroup = {
  key: string
  title: string
  kind: 'epic' | 'orphan'
  root?: number
  order?: number
  docPath?: string
  docLabel?: string
}

/**
 * Shared issue-graph builder seam: resolves epic/feature grouping, DFS tree
 * flattening, Kahn wave layering, focus neighborhoods, relation edges, and counts
 * from adapter-normalized issues.
 */
export function buildIssueGraph(input: BuildIssueGraphInput): IssueGraphResult {
  const groupsMap = normalizeGroupsMap(input.groups)
  const index = buildIssueIndex(input.issues)

  const openIssues = input.issues.filter((issue) => issue.state === 'open').length
  const totalIssues = input.totalIssues ?? input.issues.length
  const hiddenIssues = input.includeClosed ? 0 : Math.max(0, totalIssues - openIssues)

  const visibleInputs = input.includeClosed
    ? input.issues
    : input.issues.filter((issue) => issue.state === 'open')
  const issues = visibleInputs.map(stripGroupKey)
  const visibleNumbers = new Set(issues.map((issue) => issue.number))

  const closedBlockers = new Set<number>(input.closedBlockerNumbers)
  for (const issue of input.issues) {
    if (issue.state === 'closed') closedBlockers.add(issue.number)
  }

  const waveInputs: WaveIssueInput[] = visibleInputs.map((issue) => {
    const resolved = resolveGroup(issue, index, groupsMap)
    const root = resolved.root ?? issue.number
    return {
      number: issue.number,
      state: issue.state,
      blockedBy: issue.blockedBy.filter((number) => !closedBlockers.has(number)),
      root,
      epic: resolved.kind === 'epic',
      groupTitle: resolved.title,
      ...(issue.groupKey !== undefined ? { groupKey: issue.groupKey } : {}),
      kind: resolved.kind,
      ...(resolved.order !== undefined ? { order: resolved.order } : {}),
      ...(resolved.docPath ? { docPath: resolved.docPath } : {}),
      ...(resolved.docLabel ? { docLabel: resolved.docLabel } : {})
    }
  })

  const hiddenCountsByGroup = new Map<string, number>()
  if (!input.includeClosed) {
    for (const issue of input.issues) {
      if (issue.state !== 'closed' || issue.groupKey === undefined) continue
      const key = resolveGroup(issue, index, groupsMap).key
      hiddenCountsByGroup.set(key, (hiddenCountsByGroup.get(key) ?? 0) + 1)
    }
  }

  return {
    issues,
    issueGroups: buildIssueGroups(visibleInputs, index, groupsMap, hiddenCountsByGroup),
    issueWaveGroups: buildIssueWaves(waveInputs),
    edges: buildIssueEdges(input.issues, visibleNumbers),
    issueFocus: buildIssueFocus(issues),
    counts: { openIssues, hiddenIssues }
  }
}

/**
 * Kahn layering over the visible issue graph. Only open issues take part in the
 * dependency edges: a closed issue neither waits nor blocks, and a same-source
 * blocker outside the visible set counts as closed. Cycles are emptied into one
 * flagged wave so the walk always terminates. Wave indices are global; the
 * groups only filter them, so an empty wave is simply absent from a group.
 */
export function buildIssueWaves(issues: WaveIssueInput[]): IssueWaveGroup[] {
  // An epic root (without an explicit adapter groupKey) is the block heading,
  // not a work item: it never occupies a wave.
  const items = issues.filter(
    (issue) => issue.groupKey !== undefined || !(issue.epic && issue.number === issue.root)
  )
  const visible = new Map(items.map((issue) => [issue.number, issue]))

  // Unsatisfied blockers of each open issue. Closed or absent blockers are satisfied.
  const blockersOf = new Map<number, number[]>()
  for (const issue of items) {
    if (issue.state !== 'open') continue
    const blockers: number[] = []
    for (const number of issue.blockedBy) {
      if (number === issue.number) continue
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

  const groups = new Map<
    string,
    ResolvedGroup & { members: Set<number> }
  >()
  for (const issue of items) {
    const kind = issue.kind ?? (issue.epic ? 'epic' : 'orphan')
    const key = issue.groupKey ?? (issue.epic ? `epic:${issue.root}` : 'orphan')
    let group = groups.get(key)
    if (!group) {
      group = {
        key,
        title: issue.groupKey !== undefined ? issue.groupTitle : issue.epic ? issue.groupTitle : '未归入 epic',
        kind,
        root: issue.groupKey !== undefined ? undefined : issue.root,
        order: issue.order,
        docPath: issue.docPath,
        docLabel: issue.docLabel,
        members: new Set()
      }
      groups.set(key, group)
    }
    group.members.add(issue.number)
  }

  const ordered = sortGroups([...groups.values()])

  return ordered.map((group) => ({
    key: group.key,
    title: group.title,
    kind: group.kind,
    ...(group.docPath ? { docPath: group.docPath } : {}),
    ...(group.docLabel ? { docLabel: group.docLabel } : {}),
    waves: waves
      .map((wave) => ({
        ...wave,
        issueNumbers: wave.issueNumbers.filter((number) => group.members.has(number))
      }))
      .filter((wave) => wave.issueNumbers.length > 0)
  }))
}

function stripGroupKey(input: StandardIssueInput): IssueNode {
  const { groupKey: _groupKey, ...node } = input
  return node
}

function normalizeGroupsMap(
  groups: BuildIssueGraphInput['groups']
): Map<string, IssueGroupMeta> {
  if (!groups) return new Map()
  if (groups instanceof Map) return new Map(groups)
  return new Map(Object.entries(groups))
}

function buildIssueIndex(issues: StandardIssueInput[]): IssueIndex {
  const byNumber = new Map(issues.map((issue) => [issue.number, issue]))
  const listedChildren = new Map<number, number[]>()
  for (const issue of issues) {
    listedChildren.set(issue.number, unique(issue.subIssues))
  }

  // Children known only through their own `parent` pointer append in number order.
  const appendedChildren = new Map<number, number[]>()
  for (const issue of issues) {
    const parent = issue.parent
    if (parent === null) continue
    if ((listedChildren.get(parent) ?? []).includes(issue.number)) continue
    const extra = appendedChildren.get(parent) ?? []
    if (!extra.includes(issue.number)) extra.push(issue.number)
    appendedChildren.set(parent, extra)
  }

  const children = new Map<number, number[]>()
  const allParents = new Set([...listedChildren.keys(), ...appendedChildren.keys()])
  for (const parent of allParents) {
    children.set(parent, [
      ...(listedChildren.get(parent) ?? []),
      ...[...(appendedChildren.get(parent) ?? [])].sort(ascending)
    ])
  }

  return { byNumber, children, roots: new Map() }
}

function resolveGroup(
  issue: StandardIssueInput,
  index: IssueIndex,
  groupsMap: Map<string, IssueGroupMeta>
): ResolvedGroup {
  if (issue.groupKey !== undefined) {
    const meta = groupsMap.get(issue.groupKey)
    return {
      key: issue.groupKey,
      title: meta?.title ?? issue.groupKey,
      kind: meta?.kind ?? 'epic',
      order: meta?.order,
      docPath: meta?.docPath,
      docLabel: meta?.docLabel
    }
  }

  const root = resolveRoot(issue.number, index)
  const epic = isParentIssue(root, index)
  return {
    key: epic ? `epic:${root}` : 'orphan',
    title: epic ? (index.byNumber.get(root)?.title ?? `#${root}`) : '未归入 epic',
    kind: epic ? 'epic' : 'orphan',
    root
  }
}

function buildIssueGroups(
  visibleIssues: StandardIssueInput[],
  index: IssueIndex,
  groupsMap: Map<string, IssueGroupMeta>,
  hiddenCountsByGroup: Map<string, number>
): IssueGroup[] {
  const visible = new Set(visibleIssues.map((issue) => issue.number))
  const buckets = new Map<string, ResolvedGroup & { members: number[]; hasExplicitKey: boolean }>()

  for (const issue of visibleIssues) {
    const resolved = resolveGroup(issue, index, groupsMap)
    let bucket = buckets.get(resolved.key)
    if (!bucket) {
      bucket = { ...resolved, members: [], hasExplicitKey: issue.groupKey !== undefined }
      buckets.set(resolved.key, bucket)
    }
    bucket.members.push(issue.number)
  }

  for (const [key, meta] of groupsMap) {
    if (buckets.has(key)) continue
    buckets.set(key, {
      key: meta.key,
      title: meta.title,
      kind: meta.kind,
      order: meta.order,
      docPath: meta.docPath,
      docLabel: meta.docLabel,
      members: [],
      hasExplicitKey: true
    })
  }

  return sortGroups([...buckets.values()]).map((bucket) => {
    const starts =
      !bucket.hasExplicitKey && bucket.kind === 'epic' && bucket.root !== undefined
        ? [bucket.root]
        : [...bucket.members].sort(ascending)

    const hiddenCount = hiddenCountsByGroup.get(bucket.key) ?? 0
    return {
      key: bucket.key,
      title: bucket.title,
      kind: bucket.kind,
      issueNumbers: flatten(starts, visible, index, bucket.members),
      ...(hiddenCount > 0 ? { hiddenCount } : {}),
      ...(bucket.docPath ? { docPath: bucket.docPath } : {}),
      ...(bucket.docLabel ? { docLabel: bucket.docLabel } : {})
    }
  })
}

function sortGroups<T extends ResolvedGroup>(groups: T[]): T[] {
  const epics = groups.filter((group) => group.kind === 'epic')
  const orphans = groups.filter((group) => group.kind === 'orphan')

  epics.sort((left, right) => {
    if (left.order !== undefined && right.order !== undefined && left.order !== right.order) {
      return left.order - right.order
    }
    if (left.order !== undefined && right.order === undefined) return -1
    if (left.order === undefined && right.order !== undefined) return 1
    if (left.root !== undefined && right.root !== undefined && left.root !== right.root) {
      return left.root - right.root
    }
    return left.key.localeCompare(right.key)
  })

  orphans.sort((left, right) => left.key.localeCompare(right.key))
  return [...epics, ...orphans]
}

function isParentIssue(number: number, index: IssueIndex): boolean {
  return (index.children.get(number)?.length ?? 0) > 0
}

/**
 * Depth-first order: a parent before its children, children in source order.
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
    if (parent === null || parent === undefined) break
    if (seen.has(parent)) break
    seen.add(parent)
    current = parent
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

function buildIssueEdges(
  issues: StandardIssueInput[],
  visible: Set<number>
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
    if (issue.parent !== null) {
      add(issue.parent, issue.number, 'parent', 'hard')
    }
    for (const blocker of issue.blockedBy) {
      add(blocker, issue.number, 'blocks', 'hard')
    }
    for (const blocked of issue.blocking) {
      add(issue.number, blocked, 'blocks', 'hard')
    }
    if (issue.duplicateOf !== null) {
      add(issue.number, issue.duplicateOf, 'duplicate', 'soft')
    }
    for (const related of issue.relatesTo) {
      add(issue.number, related, 'relates', 'soft', true)
    }
  }
  return edges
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
