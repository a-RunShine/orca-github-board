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
        band: 'upstream'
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
        band: 'upstream'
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
    for (const number of node.subIssues) {
      downstream.push({
        key: `issue-${number}`,
        kind: 'issue',
        number,
        prefix: '子',
        title: issueTitle(model, number),
        tone: 'hard',
        band: 'downstream'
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
        band: 'downstream'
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
        band: 'downstream'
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
        band: 'downstream'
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
        band: 'downstream'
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
        band: 'downstream'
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
        band: 'downstream'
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

  return {
    upstream: dedupedUpstream,
    center,
    downstream: dedupedDownstream,
    total: dedupedUpstream.length + dedupedDownstream.length
  }
}

export type RenderLocalGraphOptions = {
  graph: LocalGraph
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

/**
 * Renders the 1-hop 局部关系图 into `host`: a header row with the
 * 收起/展开 toggle plus a 3-column stage (upstream → center → downstream)
 * with real cubic-Bezier SVG connectors measured against node positions
 * (solid = 硬关系, dashed = 软关系).
 * In-repo nodes keep the legacy `ghb-drawer-rel-chip` /
 * `ghb-drawer-rel-external` classes so older drawer-history assertions
 * keep working; the new `ghb-drawer-graph-*` classes carry band + edge.
 */
export function renderLocalGraph(host: HTMLElement, options: RenderLocalGraphOptions): void {
  const { graph, collapsed, onNavigate, onOpenExternal, onToggle } = options
  stageObservers.get(host)?.disconnect()
  stageObservers.delete(host)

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

  const hasUp = graph.upstream.length > 0
  const hasDown = graph.downstream.length > 0
  const stage = element('div', 'ghb-drawer-graph-stage')
  stage.dataset.sides = hasUp && hasDown ? 'both' : hasUp ? 'up' : hasDown ? 'down' : 'none'

  const nodeElements = new Map<GraphNode, HTMLElement>()

  const paintNode = (node: GraphNode, bandClass: string): HTMLElement => {
    if (node.kind === 'cross') {
      const chip = element(
        'button',
        'ghb-drawer-graph-node ghb-drawer-rel-external',
        node.ref ?? node.title
      )
      chip.type = 'button'
      chip.dataset.ref = node.ref ?? ''
      chip.dataset.band = node.band
      chip.dataset.edge = node.tone
      chip.classList.add(bandClass)
      const kindLabel = node.crossKind === 'pr' ? 'PR' : 'issue'
      chip.title = `${node.ref}（跨仓库${kindLabel}关联，点击在外部浏览器打开）`
      chip.setAttribute('aria-label', `${node.ref}（跨仓库${kindLabel}，在外部打开）`)
      chip.addEventListener('click', () => {
        const url = graphReferenceUrl(node.ref ?? '', node.crossKind ?? 'issue')
        if (url) onOpenExternal(url)
      })
      nodeElements.set(node, chip)
      return chip
    }
    const chip = element(
      'button',
      `ghb-drawer-graph-node ghb-drawer-rel-chip ghb-rel-chip ghb-rel-${node.tone === 'hard' ? (node.band === 'upstream' ? 'in' : 'out') : 'soft'}`
    )
    chip.type = 'button'
    chip.dataset.kind = node.kind
    chip.dataset.number = String(node.number ?? '')
    chip.dataset.band = node.band
    chip.dataset.edge = node.tone
    chip.classList.add(bandClass)
    chip.append(
      element('span', 'ghb-drawer-graph-node-tag', `${node.prefix} #${node.number}`)
    )
    if (node.title) {
      chip.append(element('span', 'ghb-drawer-graph-node-text', node.title))
    }
    const label = nodeLabel(node)
    chip.title = `${label}（点击在抽屉内打开）`
    chip.setAttribute('aria-label', `${label}（点击在抽屉内打开）`)
    const targetKind = node.kind === 'pr' ? 'pr' : 'issue'
    const targetNumber = node.number ?? 0
    chip.addEventListener('click', () => onNavigate(targetKind, targetNumber))
    nodeElements.set(node, chip)
    return chip
  }

  const upCol = element('div', 'ghb-drawer-graph-col ghb-drawer-graph-col--up')
  upCol.dataset.band = 'upstream'
  upCol.dataset.empty = hasUp ? 'false' : 'true'
  upCol.append(element('span', 'ghb-drawer-graph-col-head', `上游 ${graph.upstream.length}`))
  if (!hasUp) {
    upCol.append(element('span', 'ghb-drawer-graph-empty', '无'))
  } else {
    for (const node of graph.upstream) {
      upCol.append(paintNode(node, 'ghb-drawer-graph-node--up'))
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

  const downCol = element('div', 'ghb-drawer-graph-col ghb-drawer-graph-col--down')
  downCol.dataset.band = 'downstream'
  downCol.dataset.empty = hasDown ? 'false' : 'true'
  downCol.append(element('span', 'ghb-drawer-graph-col-head', `下游 ${graph.downstream.length}`))
  if (!hasDown) {
    downCol.append(element('span', 'ghb-drawer-graph-empty', '无'))
  } else {
    for (const node of graph.downstream) {
      downCol.append(paintNode(node, 'ghb-drawer-graph-node--down'))
    }
  }

  const svg = svgElement('svg', 'ghb-drawer-graph-edges')
  svg.setAttribute('aria-hidden', 'true')
  const all = [...graph.upstream, ...graph.downstream]
  const edgeBindings: Array<{ node: GraphNode; path: SVGElement; dot: SVGElement }> = []

  for (const node of all) {
    const path = svgElement('path', `ghb-drawer-graph-edge ghb-drawer-graph-edge--${node.tone}`)
    path.setAttribute('data-edge', node.tone)
    path.setAttribute('data-band', node.band)
    path.dataset.edge = node.tone
    path.dataset.band = node.band
    if (node.kind !== 'cross' && node.number !== undefined) {
      path.setAttribute('data-number', String(node.number))
      path.dataset.number = String(node.number)
    }
    if (node.ref) {
      path.setAttribute('data-ref', node.ref)
      path.dataset.ref = node.ref
    }
    const dot = svgElement('circle', `ghb-drawer-graph-dot ghb-drawer-graph-dot--${node.tone}`)
    dot.setAttribute('r', '2.4')
    svg.append(path, dot)
    edgeBindings.push({ node, path, dot })
  }

  const layoutEdges = (): void => {
    if (body.hidden) return
    if (typeof stage.getBoundingClientRect !== 'function') return
    const stageRect = stage.getBoundingClientRect()
    const centerRect = centerNode.getBoundingClientRect()
    if (!stageRect || !centerRect || stageRect.width <= 0 || stageRect.height <= 0) return

    const w = Math.ceil(stageRect.width)
    const h = Math.ceil(stageRect.height)
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`)
    svg.setAttribute('width', String(w))
    svg.setAttribute('height', String(h))

    const centerY = centerRect.top + centerRect.height / 2 - stageRect.top
    const centerLeft = centerRect.left - stageRect.left
    const centerRight = centerRect.right - stageRect.left

    for (const { node, path, dot } of edgeBindings) {
      const nodeEl = nodeElements.get(node)
      if (!nodeEl || typeof nodeEl.getBoundingClientRect !== 'function') continue
      const rect = nodeEl.getBoundingClientRect()
      if (rect.width <= 0 && rect.height <= 0) continue

      const nodeY = rect.top + rect.height / 2 - stageRect.top
      const isUp = node.band === 'upstream'
      const x1 = isUp ? rect.right - stageRect.left + 1 : centerRight + 1
      const y1 = isUp ? nodeY : centerY
      const x2 = isUp ? centerLeft - 3 : rect.left - stageRect.left - 3
      const y2 = isUp ? centerY : nodeY
      const span = Math.max(14, Math.abs(x2 - x1) * 0.5)
      path.setAttribute(
        'd',
        `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${(x1 + span).toFixed(1)} ${y1.toFixed(1)}, ${(x2 - span).toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`
      )
      dot.setAttribute('cx', x2.toFixed(1))
      dot.setAttribute('cy', y2.toFixed(1))
    }
  }

  stage.append(svg, upCol, centerCol, downCol)
  body.append(stage)
  host.append(body)

  if (!collapsed) {
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => layoutEdges())
    } else {
      layoutEdges()
    }
    if (typeof ResizeObserver === 'function') {
      const observer = new ResizeObserver(() => layoutEdges())
      observer.observe(stage)
      stageObservers.set(host, observer)
    }
  }
}
