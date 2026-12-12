import { element, svgElement } from './dom.ts'
import type { BoardModel } from '../worker/model.ts'

export type GraphItem = { kind: 'issue' | 'pr'; number: number }
export type GraphNodeKind = 'issue' | 'pr' | 'cross'
export type GraphTone = 'hard' | 'soft'
export type GraphBand = 'upstream' | 'center' | 'downstream'

export type GraphNode = {
  key: string
  kind: GraphNodeKind
  /** In-repo issue/PR number; absent for cross-repo refs. */
  number?: number
  /** Raw `owner/repo#N` ref for cross-repo nodes. */
  ref?: string
  /** 'issue' | 'pr' for cross-repo URL building. */
  crossKind?: 'issue' | 'pr'
  /** Short relation label, e.g. 父 / 被阻 / 子 / 阻塞 / 相关. */
  prefix: string
  title: string
  tone: GraphTone
  band: GraphBand
  /** Closed (or merged) items render muted with a ✓ marker. */
  closed?: boolean
}

export type LocalGraph = {
  upstream: GraphNode[]
  center: GraphNode
  downstream: GraphNode[]
  total: number
}

function splitRefKind(reference: string): { ref: string; kind: 'issue' | 'pr' | null } {
  if (reference.endsWith(':pr')) return { ref: reference.slice(0, -':pr'.length), kind: 'pr' }
  if (reference.endsWith(':issue')) return { ref: reference.slice(0, -':issue'.length), kind: 'issue' }
  return { ref: reference, kind: null }
}

/**
 * Infer the cross-repo kind for URL building. Repos rarely carry a `:pr`/`:issue`
 * suffix (worker `build.ts` never appends one), so without a suffix the kind
 * comes from `prRefs` membership when the caller passes it; otherwise it
 * defaults to `issue`. Callers with a PR ref list should pass it; PR-side
 * callers without one keep the `issue` default.
 */
function crossKindOf(ref: string, prRefs?: readonly string[]): 'issue' | 'pr' {
  const suffixed = splitRefKind(ref).kind
  if (suffixed) return suffixed
  if (prRefs?.includes(ref)) return 'pr'
  return 'issue'
}

/** `owner/repo#N` → GitHub URL (`/pull/` for PRs, `/issues/` for issues). */
export function graphReferenceUrl(reference: string, kind: 'issue' | 'pr' = 'issue'): string | null {
  const clean = splitRefKind(reference).ref
  const hash = clean.lastIndexOf('#')
  if (hash <= 0) return null
  const repo = clean.slice(0, hash)
  const number = clean.slice(hash + 1)
  if (!/^\d+$/.test(number)) return null
  return kind === 'pr'
    ? `https://github.com/${repo}/pull/${number}`
    : `https://github.com/${repo}/issues/${number}`
}

function issueTitle(model: BoardModel, number: number): string {
  return model.issues.find((entry) => entry.number === number)?.title ?? ''
}

function prTitle(model: BoardModel, number: number): string {
  return model.prs.find((entry) => entry.number === number)?.title ?? ''
}

function issueClosed(model: BoardModel | null | undefined, number: number): boolean {
  return model?.issues.find((entry) => entry.number === number)?.state === 'closed'
}

function prClosed(model: BoardModel | null | undefined, number: number): boolean {
  const state = model?.prs.find((entry) => entry.number === number)?.state
  return state === 'closed' || state === 'merged'
}

const UPSTREAM_RANK: Record<string, number> = { '父': 0, '被阻': 1, '跨仓阻': 2 }
const DOWNSTREAM_RANK: Record<string, number> = {
  '子': 0,
  '阻塞': 1,
  '关闭': 2,
  PR: 3,
  '同题PR': 3,
  '重复': 4,
  '相关': 5,
  '跨仓': 6
}

function sortGraphNodes(nodes: GraphNode[], rank: Record<string, number>): GraphNode[] {
  return [...nodes].sort((a, b) => {
    const rankDiff = (rank[a.prefix] ?? 99) - (rank[b.prefix] ?? 99)
    if (rankDiff !== 0) return rankDiff
    const aNum = a.number ?? Number.POSITIVE_INFINITY
    const bNum = b.number ?? Number.POSITIVE_INFINITY
    if (aNum !== bNum) return aNum - bNum
    return (a.ref ?? '').localeCompare(b.ref ?? '')
  })
}

/**
 * Pure 1-hop graph builder: splits the drawer's direct relations into
 * upstream (parent / blockedBy / cross-repo blockers) → center →
 * downstream (everything else). No DOM here, so unit tests can assert
 * banding and hard/soft tones without a drawer harness.
 */
export function buildLocalGraph(item: GraphItem, model: BoardModel | null): LocalGraph {
  const centerTitle =
    model == null
      ? ''
      : item.kind === 'issue'
        ? issueTitle(model, item.number)
        : prTitle(model, item.number)
  const center: GraphNode = {
    key: `${item.kind}-${item.number}`,
    kind: item.kind,
    number: item.number,
    prefix: '',
    title: centerTitle,
    tone: 'hard',
    band: 'center'
  }
  if (!model) return { upstream: [], center, downstream: [], total: 0 }

  const upstream: GraphNode[] = []
  const downstream: GraphNode[] = []
  const subIssueSet = item.kind === 'issue' ? new Set(model.issues.find((e) => e.number === item.number)?.subIssues ?? []) : new Set<number>()
  const isBlockedBySiblingSub = (num: number): boolean => {
    if (subIssueSet.size <= 1) return false
    const entry = model.issues.find((e) => e.number === num)
    if (!entry) return false
    return entry.blockedBy.some((blocker) => blocker !== num && subIssueSet.has(blocker))
  }

  if (item.kind === 'issue') {
    const node = model.issues.find((entry) => entry.number === item.number)
    if (!node) return { upstream, center, downstream, total: 0 }
    if (node.parent !== null) {
      upstream.push({
        key: `issue-${node.parent}`,
        kind: 'issue',
        number: node.parent,
        prefix: '父',
        title: issueTitle(model, node.parent),
        tone: 'hard',
        band: 'upstream',
        closed: issueClosed(model, node.parent)
      })
    }
    for (const number of node.blockedBy) {
      upstream.push({
        key: `issue-${number}`,
        kind: 'issue',
        number,
        prefix: '被阻',
        title: issueTitle(model, number),
        tone: 'hard',
        band: 'upstream',
        closed: issueClosed(model, number)
      })
    }
    const seenCross = new Set<string>()
    for (const raw of node.crossRepoBlockedBy ?? []) {
      const { ref } = splitRefKind(raw)
      if (seenCross.has(ref)) continue
      seenCross.add(ref)
      upstream.push({
        key: `cross-${ref}`,
        kind: 'cross',
        ref,
        crossKind: crossKindOf(raw, node.crossRepoPrRefs),
        prefix: '跨仓阻',
        title: ref,
        tone: 'soft',
        band: 'upstream'
      })
    }
    // 按执行顺序：如果子 issue 之间存在同组阻塞链，首层仅放第 1 波（无同组前置阻塞）的子项；
    // 后续波次可通过点击前置节点的展开连接向右逐层展开。若全部子项成环则兜底全展示。
    const wave1Subs = node.subIssues.filter((number) => !isBlockedBySiblingSub(number))
    const initialSubs = wave1Subs.length > 0 ? wave1Subs : node.subIssues
    for (const number of initialSubs) {
      downstream.push({
        key: `issue-${number}`,
        kind: 'issue',
        number,
        prefix: '子',
        title: issueTitle(model, number),
        tone: 'hard',
        band: 'downstream',
        closed: issueClosed(model, number)
      })
    }
    for (const number of node.blocking) {
      downstream.push({
        key: `issue-${number}`,
        kind: 'issue',
        number,
        prefix: '阻塞',
        title: issueTitle(model, number),
        tone: 'hard',
        band: 'downstream',
        closed: issueClosed(model, number)
      })
    }
    for (const number of node.closedByPrs) {
      downstream.push({
        key: `pr-${number}`,
        kind: 'pr',
        number,
        prefix: 'PR',
        title: prTitle(model, number),
        tone: 'hard',
        band: 'downstream',
        closed: prClosed(model, number)
      })
    }
    if (node.duplicateOf !== null) {
      downstream.push({
        key: `issue-${node.duplicateOf}`,
        kind: 'issue',
        number: node.duplicateOf,
        prefix: '重复',
        title: issueTitle(model, node.duplicateOf),
        tone: 'soft',
        band: 'downstream',
        closed: issueClosed(model, node.duplicateOf)
      })
    }
    for (const number of node.relatesTo) {
      downstream.push({
        key: `issue-${number}`,
        kind: 'issue',
        number,
        prefix: '相关',
        title: issueTitle(model, number),
        tone: 'soft',
        band: 'downstream',
        closed: issueClosed(model, number)
      })
    }
    const seenDown = new Set<string>()
    const downRefs = [
      ...(node.crossRepoBlocking ?? []),
      ...node.crossRepoRefs
    ]
    for (const raw of downRefs) {
      const { ref } = splitRefKind(raw)
      if (seenDown.has(ref) || seenCross.has(ref)) continue
      seenDown.add(ref)
      downstream.push({
        key: `cross-${ref}`,
        kind: 'cross',
        ref,
        crossKind: crossKindOf(raw, node.crossRepoPrRefs),
        prefix: '跨仓',
        title: ref,
        tone: 'soft',
        band: 'downstream'
      })
    }
  } else {
    const node = model.prs.find((entry) => entry.number === item.number)
    if (!node) return { upstream, center, downstream, total: 0 }
    for (const number of node.closesIssues) {
      downstream.push({
        key: `issue-${number}`,
        kind: 'issue',
        number,
        prefix: '关闭',
        title: issueTitle(model, number),
        tone: 'hard',
        band: 'downstream',
        closed: issueClosed(model, number)
      })
    }
    for (const number of node.sameIssuePrs) {
      downstream.push({
        key: `pr-${number}`,
        kind: 'pr',
        number,
        prefix: '同题PR',
        title: prTitle(model, number),
        tone: 'hard',
        band: 'downstream',
        closed: prClosed(model, number)
      })
    }
    const seen = new Set<string>()
    for (const raw of node.crossRepoRefs) {
      const { ref } = splitRefKind(raw)
      if (seen.has(ref)) continue
      seen.add(ref)
      downstream.push({
        key: `cross-${ref}`,
        kind: 'cross',
        ref,
        // PR 模型没有 crossRepoPrRefs 列表，跨仓 ref 默认按 issue 拼 URL（见 crossKindOf 注释）。
        crossKind: crossKindOf(raw),
        prefix: '跨仓',
        title: ref,
        tone: 'soft',
        band: 'downstream'
      })
    }
  }

  // 同一编号可能同时出现在上下游两带（如 parent 又被 blockedBy，或 duplicateOf 又在 relatesTo）：
  // 按 key 去重，上游优先，保证同一张图里一个节点只渲染一次。
  // 去重后再按“关系组 → 编号”稳定排序，避免 #4, #5, #3 这类随机顺序。
  const seenUp = new Set<string>()
  const dedupedUpstream = upstream.filter((node) => {
    if (seenUp.has(node.key)) return false
    seenUp.add(node.key)
    return true
  })
  const seenAll = new Set<string>(seenUp)
  const dedupedDownstream = downstream.filter((node) => {
    if (seenAll.has(node.key)) return false
    seenAll.add(node.key)
    return true
  })

  const sortedUpstream = sortGraphNodes(dedupedUpstream, UPSTREAM_RANK)
  const sortedDownstream = sortGraphNodes(dedupedDownstream, DOWNSTREAM_RANK)

  return {
    upstream: sortedUpstream,
    center,
    downstream: sortedDownstream,
    total: sortedUpstream.length + sortedDownstream.length
  }
}

export type RenderLocalGraphOptions = {
  graph: LocalGraph
  model?: BoardModel | null
  collapsed: boolean
  onNavigate: (kind: 'issue' | 'pr', number: number) => void
  onOpenExternal: (url: string) => void
  onToggle: () => void
}

function nodeLabel(node: GraphNode): string {
  if (node.kind === 'cross') return node.ref ?? node.title
  const title = node.title ? `：${node.title}` : ''
  return `${node.prefix} #${node.number}${title}`
}

const stageObservers = new WeakMap<HTMLElement, ResizeObserver>()
const expandedByHost = new WeakMap<HTMLElement, { centerKey: string; expanded: Set<string> }>()

function nextOrderChildren(
  parent: GraphNode,
  model: BoardModel | null | undefined,
  seenKeys: Set<string>
): GraphNode[] {
  if (!model || parent.kind !== 'issue' || parent.number === undefined) return []
  const entry = model.issues.find((e) => e.number === parent.number)
  if (!entry) return []
  const children: GraphNode[] = []
  const added = new Set<string>()
  for (const num of [...entry.subIssues].sort((a, b) => a - b)) {
    const key = `issue-${num}`
    if (seenKeys.has(key) || added.has(key)) continue
    added.add(key)
    children.push({
      key,
      kind: 'issue',
      number: num,
      prefix: '子',
      title: issueTitle(model, num),
      tone: 'hard',
      band: 'downstream',
      closed: issueClosed(model, num)
    })
  }
  for (const num of [...entry.blocking].sort((a, b) => a - b)) {
    const key = `issue-${num}`
    if (seenKeys.has(key) || added.has(key)) continue
    added.add(key)
    children.push({
      key,
      kind: 'issue',
      number: num,
      prefix: '阻塞',
      title: issueTitle(model, num),
      tone: 'hard',
      band: 'downstream',
      closed: issueClosed(model, num)
    })
  }
  return sortGraphNodes(children, DOWNSTREAM_RANK)
}

/**
 * Renders the 局部关系图 into `host`: a header row with the 收起/展开
 * toggle, a dedicated 所属父级 bar on top (hierarchy, not execution
 * order), plus a horizontally scrollable stage (execution-order upstream
 * → center → wave-1 downstream → progressively expanded next-wave
 * columns) with real cubic-Bezier SVG connectors measured against node
 * positions (solid = 硬关系, dashed = 软关系).
 *
 * `buildLocalGraph` keeps returning parent nodes inside `upstream` for
 * backward compatibility; this renderer visually lifts them out of the
 * 上游 column into the parent bar. Parent chips keep
 * `ghb-drawer-rel-chip`, `data-band="upstream"` and `data-edge="hard"`,
 * and parent edges keep their `data-band`/`data-edge` path attributes,
 * so edge counts and navigation history stay intact.
 */
export function renderLocalGraph(host: HTMLElement, options: RenderLocalGraphOptions): void {
  const { graph, model, collapsed, onNavigate, onOpenExternal, onToggle } = options
  stageObservers.get(host)?.disconnect()
  stageObservers.delete(host)

  let state = expandedByHost.get(host)
  const sameCenter = state?.centerKey === graph.center.key
  let prevScrollLeft = 0
  let prevScrollTop = 0
  if (sameCenter && typeof host.querySelector === 'function') {
    const prevBody = host.querySelector('.ghb-drawer-graph-body') as HTMLElement | null
    if (prevBody) {
      prevScrollLeft = prevBody.scrollLeft ?? 0
      prevScrollTop = prevBody.scrollTop ?? 0
    }
  }

  if (!state || !sameCenter) {
    state = { centerKey: graph.center.key, expanded: new Set<string>() }
    expandedByHost.set(host, state)
  }
  const expandedKeys = state.expanded

  host.replaceChildren()
  host.dataset.collapsed = collapsed ? 'true' : 'false'

  const head = element('div', 'ghb-drawer-graph-head')
  const title = element('span', 'ghb-drawer-graph-title', `局部关系图（${graph.total}）`)
  const toggle = element(
    'button',
    'ghb-drawer-graph-toggle',
    collapsed ? '展开关系图' : '收起关系图'
  )
  toggle.type = 'button'
  toggle.title = collapsed ? '展开局部关系图' : '收起局部关系图'
  toggle.setAttribute('aria-label', collapsed ? '展开关系图' : '收起关系图')
  toggle.setAttribute('aria-expanded', collapsed ? 'false' : 'true')
  toggle.addEventListener('click', () => onToggle())
  head.append(title, toggle)
  host.append(head)

  const body = element('div', 'ghb-drawer-graph-body')
  body.hidden = collapsed

  // Hierarchy (父) and linked PRs are not execution-order blockers: lift them out
  // of the graph columns into dedicated top bars while keeping builder output intact.
  const parentNodes = graph.upstream.filter((node) => node.prefix === '父')
  const execUpstream = graph.upstream.filter((node) => node.prefix !== '父')
  const prNodes = graph.downstream.filter((node) => node.kind === 'pr')
  const execDownstream = graph.downstream.filter((node) => node.kind !== 'pr')
  const hasParent = parentNodes.length > 0
  const hasPrs = prNodes.length > 0
  const hasUp = execUpstream.length > 0
  const hasDown = execDownstream.length > 0

  type EdgeLink = {
    sourceKey: string
    target: GraphNode
    tone: GraphTone
    band: 'upstream' | 'downstream'
  }

  // Build progressive execution-order columns to the right of layer 1.
  const seenKeys = new Set<string>([
    graph.center.key,
    ...graph.upstream.map((n) => n.key),
    ...graph.downstream.map((n) => n.key)
  ])
  const extraLayers: GraphNode[][] = []
  const extraEdges: EdgeLink[] = []
  const childrenByParent = new Map<string, GraphNode[]>()

  let frontier: GraphNode[] = execDownstream
  let depth = 0
  while (frontier.length > 0 && depth < 6) {
    const nextLayer: GraphNode[] = []
    const nextLayerKeys = new Set<string>()
    for (const parent of frontier) {
      const kids = nextOrderChildren(parent, model, seenKeys)
      if (kids.length > 0) childrenByParent.set(parent.key, kids)
      if (!expandedKeys.has(parent.key) || kids.length === 0) continue
      for (const kid of kids) {
        extraEdges.push({
          sourceKey: parent.key,
          target: kid,
          tone: kid.tone,
          band: 'downstream'
        })
        if (!nextLayerKeys.has(kid.key)) {
          nextLayerKeys.add(kid.key)
          nextLayer.push(kid)
        }
      }
    }
    if (nextLayer.length === 0) break
    for (const key of nextLayerKeys) seenKeys.add(key)
    extraLayers.push(nextLayer)
    frontier = nextLayer
    depth += 1
  }
  // Compute child counts for the deepest visible layer so its nodes also show +N ›.
  for (const leaf of frontier) {
    if (childrenByParent.has(leaf.key)) continue
    const kids = nextOrderChildren(leaf, model, seenKeys)
    if (kids.length > 0) childrenByParent.set(leaf.key, kids)
  }

  const stage = element('div', 'ghb-drawer-graph-stage')
  stage.dataset.sides = hasUp && hasDown ? 'both' : hasUp ? 'up' : hasDown ? 'down' : 'none'
  stage.dataset.depth = String(1 + extraLayers.length)

  const anchorElements = new Map<string, HTMLElement>()

  const paintNode = (node: GraphNode, bandClass: string, allowExpand: boolean): HTMLElement => {
    const wrap = element('div', 'ghb-drawer-graph-node-wrap')
    const closed =
      node.closed ??
      (node.kind === 'issue' && node.number !== undefined
        ? issueClosed(model, node.number)
        : node.kind === 'pr' && node.number !== undefined
          ? prClosed(model, node.number)
          : false)
    let chip: HTMLElement
    if (node.kind === 'cross') {
      chip = element(
        'button',
        'ghb-drawer-graph-node ghb-drawer-rel-external',
        node.ref ?? node.title
      )
      ;(chip as HTMLButtonElement).type = 'button'
      chip.dataset.ref = node.ref ?? ''
      chip.dataset.band = node.band
      chip.dataset.edge = node.tone
      chip.classList.add(bandClass)
      if (node.tone === 'soft') chip.classList.add('ghb-drawer-graph-node--soft')
      if (node.crossKind === 'pr') chip.classList.add('ghb-drawer-graph-node--pr')
      const kindLabel = node.crossKind === 'pr' ? 'PR' : 'issue'
      chip.title = `${node.ref}（跨仓库${kindLabel}关联，点击在外部浏览器打开）`
      chip.setAttribute('aria-label', `${node.ref}（跨仓库${kindLabel}，在外部打开）`)
      chip.addEventListener('click', () => {
        const url = graphReferenceUrl(node.ref ?? '', node.crossKind ?? 'issue')
        if (url) onOpenExternal(url)
      })
    } else {
      chip = element(
        'button',
        `ghb-drawer-graph-node ghb-drawer-rel-chip ghb-rel-chip ghb-rel-${node.tone === 'hard' ? (node.band === 'upstream' ? 'in' : 'out') : 'soft'}`
      )
      ;(chip as HTMLButtonElement).type = 'button'
      chip.dataset.kind = node.kind
      chip.dataset.number = String(node.number ?? '')
      chip.dataset.band = node.band
      chip.dataset.edge = node.tone
      chip.dataset.state = closed ? 'closed' : 'open'
      chip.classList.add(bandClass)
      if (node.prefix === '父') chip.classList.add('ghb-drawer-graph-node--parent')
      else if (node.kind === 'pr') chip.classList.add('ghb-drawer-graph-node--pr')
      if (node.tone === 'soft') chip.classList.add('ghb-drawer-graph-node--soft')
      if (closed) chip.classList.add('ghb-drawer-graph-node--closed')
      chip.append(
        element('span', 'ghb-drawer-graph-node-tag', `${node.prefix} #${node.number}`)
      )
      if (node.title) {
        chip.append(element('span', 'ghb-drawer-graph-node-text', node.title))
      }
      if (closed) {
        chip.append(element('span', 'ghb-drawer-graph-node-done', '✓'))
      }
      const label = nodeLabel(node)
      const stateSuffix = closed ? '（已关闭）' : ''
      chip.title = `${label}${stateSuffix}（点击在抽屉内打开）`
      chip.setAttribute('aria-label', `${label}${stateSuffix}（点击在抽屉内打开）`)
      const targetKind = node.kind === 'pr' ? 'pr' : 'issue'
      const targetNumber = node.number ?? 0
      chip.addEventListener('click', () => onNavigate(targetKind, targetNumber))
    }
    wrap.append(chip)

    const kids = allowExpand ? childrenByParent.get(node.key) ?? [] : []
    if (kids.length > 0) {
      const isExpanded = expandedKeys.has(node.key)
      const expandBtn = element(
        'button',
        'ghb-drawer-graph-expand',
        isExpanded ? '‹' : `+${kids.length} ›`
      )
      expandBtn.type = 'button'
      expandBtn.dataset.expanded = isExpanded ? 'true' : 'false'
      expandBtn.dataset.nodeKey = node.key
      expandBtn.setAttribute('aria-expanded', isExpanded ? 'true' : 'false')
      expandBtn.title = isExpanded
        ? '收起下一层执行顺序'
        : `展开下一层执行顺序（${kids.length} 项）`
      expandBtn.setAttribute('aria-label', expandBtn.title)
      expandBtn.addEventListener('click', (event) => {
        event.stopPropagation()
        if (expandedKeys.has(node.key)) expandedKeys.delete(node.key)
        else expandedKeys.add(node.key)
        renderLocalGraph(host, options)
      })
      wrap.append(expandBtn)
    }

    anchorElements.set(node.key, wrap)
    return wrap
  }

  let parentBar: HTMLElement | null = null
  if (hasParent) {
    parentBar = element('div', 'ghb-drawer-graph-parent')
    parentBar.dataset.band = 'upstream'
    parentBar.append(element('span', 'ghb-drawer-graph-parent-label', '所属父级'))
    for (const node of parentNodes) {
      parentBar.append(paintNode(node, 'ghb-drawer-graph-node--parent', false))
    }
  }

  let prBar: HTMLElement | null = null
  if (hasPrs) {
    prBar = element('div', 'ghb-drawer-graph-pr')
    prBar.dataset.band = 'downstream'
    prBar.append(element('span', 'ghb-drawer-graph-parent-label', '关联 PR'))
    for (const node of prNodes) {
      prBar.append(paintNode(node, 'ghb-drawer-graph-node--pr-bar', false))
    }
  }

  const upCol = element('div', 'ghb-drawer-graph-col ghb-drawer-graph-col--up')
  upCol.dataset.band = 'upstream'
  upCol.dataset.empty = hasUp ? 'false' : 'true'
  upCol.append(element('span', 'ghb-drawer-graph-col-head', `上游 · 被阻 ${execUpstream.length}`))
  if (!hasUp) {
    upCol.append(element('span', 'ghb-drawer-graph-empty', '无'))
  } else {
    for (const node of execUpstream) {
      upCol.append(paintNode(node, 'ghb-drawer-graph-node--up', false))
    }
  }

  const centerCol = element('div', 'ghb-drawer-graph-col ghb-drawer-graph-col--center')
  centerCol.dataset.band = 'center'
  centerCol.append(element('span', 'ghb-drawer-graph-col-head', '当前'))
  const centerNode = element(
    'div',
    'ghb-drawer-graph-node ghb-drawer-graph-node--center',
    `#${graph.center.number}`
  )
  centerNode.dataset.kind = graph.center.kind === 'cross' ? 'cross' : graph.center.kind
  centerNode.dataset.number = String(graph.center.number ?? '')
  centerNode.dataset.band = 'center'
  centerNode.dataset.edge = 'hard'
  const centerTitle = graph.center.title
    ? `#${graph.center.number}：${graph.center.title}`
    : `#${graph.center.number}`
  centerNode.title = centerTitle
  centerNode.setAttribute('aria-label', `当前${graph.center.kind === 'pr' ? 'PR' : 'Issue'} ${centerTitle}`)
  centerNode.setAttribute('aria-current', 'true')
  centerCol.append(centerNode)
  anchorElements.set(graph.center.key, centerNode)

  const downCol = element('div', 'ghb-drawer-graph-col ghb-drawer-graph-col--down')
  downCol.dataset.band = 'downstream'
  downCol.dataset.empty = hasDown ? 'false' : 'true'
  const downHeadText = extraLayers.length > 0 ? `第 1 层 · ${execDownstream.length}` : `下游 ${execDownstream.length}`
  downCol.append(element('span', 'ghb-drawer-graph-col-head', downHeadText))
  if (!hasDown) {
    downCol.append(element('span', 'ghb-drawer-graph-empty', '无'))
  } else {
    for (const node of execDownstream) {
      downCol.append(paintNode(node, 'ghb-drawer-graph-node--down', true))
    }
  }

  const extraCols: HTMLElement[] = extraLayers.map((layer, index) => {
    const col = element('div', 'ghb-drawer-graph-col ghb-drawer-graph-col--layer')
    col.dataset.band = 'downstream'
    col.dataset.layer = String(index + 2)
    col.append(element('span', 'ghb-drawer-graph-col-head', `第 ${index + 2} 层 · ${layer.length}`))
    for (const node of layer) {
      col.append(paintNode(node, 'ghb-drawer-graph-node--down', true))
    }
    return col
  })

  const svg = svgElement('svg', 'ghb-drawer-graph-edges')
  svg.setAttribute('aria-hidden', 'true')
  const allEdges: EdgeLink[] = [
    // Hierarchy edges (parent bar → center) keep data-band="upstream" /
    // data-edge="hard" so counts and existing assertions stay intact; only
    // their visual anchor moves out of the execution-order column.
    ...parentNodes.map((node) => ({
      sourceKey: node.key,
      target: node,
      tone: node.tone,
      band: 'upstream' as const
    })),
    ...execUpstream.map((node) => ({
      sourceKey: node.key,
      target: node,
      tone: node.tone,
      band: 'upstream' as const
    })),
    ...graph.downstream.map((node) => ({
      sourceKey: graph.center.key,
      target: node,
      tone: node.tone,
      band: 'downstream' as const
    })),
    ...extraEdges
  ]
  const edgeBindings: Array<{ link: EdgeLink; path: SVGElement; dot: SVGElement }> = []

  for (const link of allEdges) {
    const path = svgElement('path', `ghb-drawer-graph-edge ghb-drawer-graph-edge--${link.tone}`)
    path.setAttribute('data-edge', link.tone)
    path.setAttribute('data-band', link.band)
    path.dataset.edge = link.tone
    path.dataset.band = link.band
    if (link.target.kind !== 'cross' && link.target.number !== undefined) {
      path.setAttribute('data-number', String(link.target.number))
      path.dataset.number = String(link.target.number)
    }
    if (link.target.ref) {
      path.setAttribute('data-ref', link.target.ref)
      path.dataset.ref = link.target.ref
    }
    const dot = svgElement('circle', `ghb-drawer-graph-dot ghb-drawer-graph-dot--${link.tone}`)
    dot.setAttribute('r', '2.4')
    svg.append(path, dot)
    edgeBindings.push({ link, path, dot })
  }

  const layoutEdges = (): void => {
    if (body.hidden) return
    if (typeof stage.getBoundingClientRect !== 'function') return
    const stageRect = stage.getBoundingClientRect()
    if (!stageRect || stageRect.width <= 0 || stageRect.height <= 0) return

    const w = Math.ceil(stageRect.width)
    const h = Math.ceil(stageRect.height)
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`)
    svg.setAttribute('width', String(w))
    svg.setAttribute('height', String(h))

    for (const { link, path, dot } of edgeBindings) {
      // 所属父级与关联 PR 独立展示在顶部条里，不画斜穿执行顺序图的水平连线。
      if (
        (link.band === 'upstream' && link.target.prefix === '父') ||
        (link.band === 'downstream' && link.target.kind === 'pr')
      ) {
        path.style.display = 'none'
        dot.style.display = 'none'
        continue
      }
      const fromEl =
        link.band === 'upstream'
          ? anchorElements.get(link.sourceKey)
          : anchorElements.get(link.sourceKey)
      const toEl =
        link.band === 'upstream'
          ? anchorElements.get(graph.center.key)
          : anchorElements.get(link.target.key)
      if (!fromEl || !toEl) continue
      if (typeof fromEl.getBoundingClientRect !== 'function' || typeof toEl.getBoundingClientRect !== 'function') continue
      const fromRect = fromEl.getBoundingClientRect()
      const toRect = toEl.getBoundingClientRect()
      if ((fromRect.width <= 0 && fromRect.height <= 0) || (toRect.width <= 0 && toRect.height <= 0)) continue

      const x1 = fromRect.right - stageRect.left + 1
      const y1 = fromRect.top + fromRect.height / 2 - stageRect.top
      const x2 = toRect.left - stageRect.left - 3
      const y2 = toRect.top + toRect.height / 2 - stageRect.top
      const span = Math.max(14, Math.abs(x2 - x1) * 0.5)
      path.setAttribute(
        'd',
        `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${(x1 + span).toFixed(1)} ${y1.toFixed(1)}, ${(x2 - span).toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`
      )
      dot.setAttribute('cx', x2.toFixed(1))
      dot.setAttribute('cy', y2.toFixed(1))
    }
  }

  stage.append(svg, upCol, centerCol, downCol, ...extraCols)
  if (!hasUp && !hasDown) stage.hidden = true
  if (parentBar) body.append(parentBar)
  if (prBar) body.append(prBar)
  body.append(stage)
  host.append(body)

  if (sameCenter && !collapsed) {
    if (prevScrollLeft > 0) body.scrollLeft = prevScrollLeft
    if (prevScrollTop > 0) body.scrollTop = prevScrollTop
  }

  if (!collapsed) {
    layoutEdges()
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => layoutEdges())
    }
    if (typeof ResizeObserver === 'function') {
      const observer = new ResizeObserver(() => layoutEdges())
      observer.observe(stage)
      stageObservers.set(host, observer)
    }
  }
}
