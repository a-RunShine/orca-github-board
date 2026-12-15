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
 * Canonical relation view shared by every projection. Parent and blocking links
 * are merged from both sides once, self-links are dropped, parent cycles are
 * broken deterministically, and hidden intermediate nodes stay in the parent
 * graph only as connectors.
 */
type NormalizedRelations = {
  byNumber: Map<number, StandardIssueInput>
  parentOf: Map<number, number>
  childrenOf: Map<number, number[]>
  blockedByOf: Map<number, Set<number>>
  blockingOf: Map<number, Set<number>>
  groupOf: (issue: StandardIssueInput) => ResolvedGroup
}

/**
 * Shared issue-graph builder seam. Accepts adapter-normalized issues whose
 * parent/subIssues and blockedBy/blocking fields may disagree or contain cycles,
 * then builds one canonical relation view for grouping, DFS flattening, Kahn
 * wave layering, focus neighborhoods, relation edges, and counts.
 */
export function buildIssueGraph(input: BuildIssueGraphInput): IssueGraphResult {
  const groupsMap = normalizeGroupsMap(input.groups)
  const relations = normalizeRelations(input.issues, groupsMap)
  const closedBlockers = new Set<number>(input.closedBlockerNumbers)
  for (const issue of input.issues) {
    if (issue.state === 'closed') closedBlockers.add(issue.number)
  }

  const openIssues = input.issues.filter((issue) => issue.state === 'open').length
  const totalIssues = input.totalIssues ?? input.issues.length
  const hiddenIssues = input.includeClosed ? 0 : Math.max(0, totalIssues - openIssues)
  const visibleInputs = input.includeClosed
    ? input.issues
    : input.issues.filter((issue) => issue.state === 'open')
  const issues = visibleInputs.map(stripGroupKey)
  const visibleNumbers = new Set(issues.map((issue) => issue.number))

  const hiddenCountsByGroup = new Map<string, number>()
  if (!input.includeClosed) {
    for (const issue of input.issues) {
      if (issue.state !== 'closed' || issue.groupKey === undefined) continue
      const key = relations.groupOf(issue).key
      hiddenCountsByGroup.set(key, (hiddenCountsByGroup.get(key) ?? 0) + 1)
    }
  }

  return {
    issues,
    issueGroups: buildIssueGroups(visibleInputs, relations, groupsMap, hiddenCountsByGroup),
    issueWaveGroups: buildWaveGroups(visibleInputs, relations, closedBlockers),
    edges: buildIssueEdges(input.issues, visibleNumbers, relations),
    issueFocus: buildIssueFocus(visibleInputs, relations),
    counts: { openIssues, hiddenIssues }
  }
}

function normalizeRelations(
  issues: StandardIssueInput[],
  groupsMap: Map<string, IssueGroupMeta>
): NormalizedRelations {
  const byNumber = new Map(issues.map((issue) => [issue.number, issue]))

  // Parent candidates: an explicit child -> parent pointer wins over a parent's
  // subIssues list; conflicting list entries resolve to the smallest parent.
  const explicitParent = new Map<number, number>()
  const listedParents = new Map<number, number[]>()
  const rawParent = new Map<number, number>()

  for (const issue of issues) {
    const parent = issue.parent
    if (parent !== null && parent !== issue.number) {
      explicitParent.set(issue.number, parent)
      rawParent.set(issue.number, parent)
    }
    for (const child of issue.subIssues) {
      if (child === issue.number) continue
      const list = listedParents.get(child) ?? []
      if (!list.includes(issue.number)) list.push(issue.number)
      listedParents.set(child, list)
    }
  }
  for (const [child, parents] of listedParents) {
    if (explicitParent.has(child)) continue
    const parent = [...parents].sort(ascending)[0]
    if (parent !== undefined && parent !== child) rawParent.set(child, parent)
  }

  // Deterministically break parent cycles by making the smallest member the root.
  for (let guard = 0; guard <= rawParent.size; guard += 1) {
    const cycle = findParentCycle(rawParent)
    if (!cycle) break
    rawParent.delete(Math.min(...cycle))
  }

  const listedChildren = new Map<number, number[]>()
  for (const issue of issues) listedChildren.set(issue.number, unique(issue.subIssues))
  const appendedChildren = new Map<number, number[]>()
  for (const [child, parent] of rawParent) {
    if ((listedChildren.get(parent) ?? []).includes(child)) continue
    const list = appendedChildren.get(parent) ?? []
    if (!list.includes(child)) list.push(child)
    appendedChildren.set(parent, list)
  }
  const childrenOf = new Map<number, number[]>()
  const allParents = new Set([
    ...rawParent.values(),
    ...listedChildren.keys(),
    ...appendedChildren.keys()
  ])
  for (const parent of allParents) {
    childrenOf.set(parent, [
      ...(listedChildren.get(parent) ?? []).filter((child) => rawParent.get(child) === parent),
      ...(appendedChildren.get(parent) ?? []).sort(ascending)
    ])
  }

  const rootCache = new Map<number, number>()
  const rootOf = (number: number): number => {
    const cached = rootCache.get(number)
    if (cached !== undefined) return cached
    let current = number
    while (rawParent.has(current)) {
      const next = rawParent.get(current)
      if (next === undefined || next === current) break
      current = next
    }
    rootCache.set(number, current)
    return current
  }
  const isEpicRoot = (root: number): boolean => (childrenOf.get(root)?.length ?? 0) > 0

  const blockedByOf = new Map<number, Set<number>>()
  const blockingOf = new Map<number, Set<number>>()
  const addBlock = (blocker: number, blocked: number): void => {
    if (blocker === blocked) return
    const by = blockedByOf.get(blocked) ?? new Set<number>()
    by.add(blocker)
    blockedByOf.set(blocked, by)
    const ing = blockingOf.get(blocker) ?? new Set<number>()
    ing.add(blocked)
    blockingOf.set(blocker, ing)
  }
  for (const issue of issues) {
    for (const blocker of issue.blockedBy) addBlock(blocker, issue.number)
    for (const blocked of issue.blocking) addBlock(issue.number, blocked)
  }

  const groupCache = new Map<number, ResolvedGroup>()
  const groupOf = (issue: StandardIssueInput): ResolvedGroup => {
    const cached = groupCache.get(issue.number)
    if (cached) return cached
    let resolved: ResolvedGroup
    if (issue.groupKey !== undefined) {
      const meta = groupsMap.get(issue.groupKey)
      resolved = {
        key: issue.groupKey,
        title: meta?.title ?? issue.groupKey,
        kind: meta?.kind ?? 'epic',
        ...(meta?.order !== undefined ? { order: meta.order } : {}),
        ...(meta?.docPath ? { docPath: meta.docPath } : {}),
        ...(meta?.docLabel ? { docLabel: meta.docLabel } : {})
      }
    } else {
      const root = rootOf(issue.number)
      const epic = isEpicRoot(root)
      resolved = {
        key: epic ? `epic:${root}` : 'orphan',
        title: epic ? (byNumber.get(root)?.title ?? `#${root}`) : '未归入 epic',
        kind: epic ? 'epic' : 'orphan',
        root
      }
    }
    groupCache.set(issue.number, resolved)
    return resolved
  }

  return { byNumber, parentOf: rawParent, childrenOf, blockedByOf, blockingOf, groupOf }
}

function findParentCycle(parentOf: Map<number, number>): number[] | null {
  const done = new Set<number>()
  for (const start of [...parentOf.keys()].sort(ascending)) {
    if (done.has(start)) continue
    const trail: number[] = []
    const index = new Map<number, number>()
    let current: number | undefined = start
    while (current !== undefined && !done.has(current)) {
      const at = index.get(current)
      if (at !== undefined) return trail.slice(at)
      index.set(current, trail.length)
      trail.push(current)
      current = parentOf.get(current)
    }
    for (const number of trail) done.add(number)
  }
  return null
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

function buildWaveGroups(
  visibleIssues: StandardIssueInput[],
  relations: NormalizedRelations,
  closedBlockers: ReadonlySet<number>
): IssueWaveGroup[] {
  const waveInputs: WaveIssueInput[] = visibleIssues.map((issue) => {
    const resolved = relations.groupOf(issue)
    const root = resolved.root ?? issue.number
    return {
      number: issue.number,
      state: issue.state,
      blockedBy: [...(relations.blockedByOf.get(issue.number) ?? [])]
        .filter((number) => !closedBlockers.has(number))
        .sort(ascending),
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
  return buildIssueWaves(waveInputs)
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

function buildIssueGroups(
  visibleIssues: StandardIssueInput[],
  relations: NormalizedRelations,
  groupsMap: Map<string, IssueGroupMeta>,
  hiddenCountsByGroup: Map<string, number>
): IssueGroup[] {
  const buckets = new Map<string, ResolvedGroup & { members: number[]; hasExplicitKey: boolean }>()

  for (const issue of visibleIssues) {
    const resolved = relations.groupOf(issue)
    let bucket = buckets.get(resolved.key)
    if (!bucket) {
      bucket = {
        ...resolved,
        members: [],
        hasExplicitKey: issue.groupKey !== undefined
      }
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
    const members = new Set(bucket.members)
    const starts =
      !bucket.hasExplicitKey && bucket.kind === 'epic' && bucket.root !== undefined
        ? [bucket.root]
        : [...bucket.members].sort(ascending)

    const hiddenCount = hiddenCountsByGroup.get(bucket.key) ?? 0
    return {
      key: bucket.key,
      title: bucket.title,
      kind: bucket.kind,
      issueNumbers: flatten(starts, members, relations),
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

/**
 * Depth-first order within one bucket. Hidden nodes are walked through so their
 * visible descendants still appear; visible nodes owned by another bucket are
 * not entered, so explicit groups stay isolated.
 */
function flatten(
  starts: number[],
  members: Set<number>,
  relations: NormalizedRelations
): number[] {
  const order: number[] = []
  const seen = new Set<number>()
  const visible = relations.byNumber
  const walk = (number: number): void => {
    if (seen.has(number)) return
    seen.add(number)
    if (members.has(number)) order.push(number)
    for (const child of relations.childrenOf.get(number) ?? []) {
      const known = visible.has(child)
      if (known && !members.has(child)) continue
      walk(child)
    }
  }
  for (const start of starts) walk(start)
  // Safety net for odd data: keep every visible member once.
  for (const number of [...members].sort(ascending)) walk(number)
  return order
}

/**
 * Focus neighbourhoods for every visible issue. Upstream is the parent plus the
 * issues blocking it; downstream is its children plus the issues it blocks; tail
 * is the pull requests that close it. Empty groups stay in the record.
 */
function buildIssueFocus(
  issues: StandardIssueInput[],
  relations: NormalizedRelations
): Record<string, FocusNeighborhood> {
  const focus: Record<string, FocusNeighborhood> = {}
  for (const issue of issues) {
    const parent = relations.parentOf.get(issue.number) ?? null
    focus[String(issue.number)] = {
      focus: issue.number,
      upstream: sortedNumbers([
        parent,
        ...(relations.blockedByOf.get(issue.number) ?? [])
      ]),
      downstream: sortedNumbers([
        ...(relations.childrenOf.get(issue.number) ?? []),
        ...(relations.blockingOf.get(issue.number) ?? [])
      ]),
      tail: sortedNumbers(issue.closedByPrs)
    }
  }
  return focus
}

function buildIssueEdges(
  issues: StandardIssueInput[],
  visible: Set<number>,
  relations: NormalizedRelations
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

  for (const [child, parent] of [...relations.parentOf].sort(([a], [b]) => a - b)) {
    add(parent, child, 'parent', 'hard')
  }
  for (const [blocker, blockedSet] of [...relations.blockingOf].sort(([a], [b]) => a - b)) {
    for (const blocked of [...blockedSet].sort(ascending)) {
      add(blocker, blocked, 'blocks', 'hard')
    }
  }
  for (const issue of [...issues].sort((a, b) => a.number - b.number)) {
    if (issue.duplicateOf !== null) {
      add(issue.number, issue.duplicateOf, 'duplicate', 'soft')
    }
    for (const related of [...issue.relatesTo].sort(ascending)) {
      add(issue.number, related, 'relates', 'soft', true)
    }
  }
  return edges.sort(
    (left, right) =>
      left.from - right.from || left.to - right.to || left.kind.localeCompare(right.kind)
  )
}

/** Drops nulls and duplicates, then sorts ascending so the UI renders a stable list. */
function sortedNumbers(numbers: Iterable<number | null>): number[] {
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
