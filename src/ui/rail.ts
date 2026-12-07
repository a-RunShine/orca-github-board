import type { RelationEdge } from '../worker/model.ts'

/**
 * Pure geometry and colour planning for the wide-page dependency rail (原型 C).
 * The renderer in `issues.ts` measures rows, hands the placements and blocking
 * edges to `planRail`, and turns the result into SVG. Keeping the arithmetic
 * here makes lane placement and chain colouring testable without a DOM.
 */

/** The rail column's fixed width; the tree reserves a little more for the gap. */
export const RAIL_WIDTH = 150

/** The palette size; chain colours wrap around after eight. */
export const RAIL_CHAIN_COUNT = 8

/** The node column, `#N` start labels, and where lane lines begin. */
export const RAIL_NODE_X = 22
export const RAIL_LABEL_X = RAIL_NODE_X - 6
export const RAIL_START_X = RAIL_NODE_X + 4
const RAIL_LANE_START = 38
const RAIL_LANE_END_GAP = 14
const MAX_LANE_STEP = 12

/** `from` blocks `to`; the arrow lands on `to`. */
export type RailBlock = { from: number; to: number }

/** One visible row's centre, relative to the tree content box. */
export type RailPlacement = { number: number; y: number }

export type RailEdge = {
  from: number
  to: number
  fromY: number
  toY: number
  lane: number
  chain: number
}

export type RailPlan = {
  edges: RailEdge[]
  laneCount: number
  /** Every node that takes part in a blocking edge gets a chain colour. */
  chainOfNode: Map<number, number>
}

export function edgeKey(from: number, to: number): string {
  return `${from}-${to}`
}

/** Keeps only blocking edges that connect two visible issues, one per pair. */
export function visibleBlocks(
  edges: RelationEdge[],
  issueNumbers: Iterable<number>
): RailBlock[] {
  const visible = new Set(issueNumbers)
  const seen = new Set<string>()
  const blocks: RailBlock[] = []
  for (const edge of edges) {
    if (edge.kind !== 'blocks') continue
    if (!visible.has(edge.from) || !visible.has(edge.to)) continue
    if (edge.from === edge.to) continue
    const key = edgeKey(edge.from, edge.to)
    if (seen.has(key)) continue
    seen.add(key)
    blocks.push({ from: edge.from, to: edge.to })
  }
  return blocks
}

/**
 * Greedy lane packing: longest spans first, then each edge takes the first lane
 * whose intervals do not overlap it. Returns the lane of every input span in
 * input order, so callers can keep their own edge order.
 */
export function assignLanes(spans: { fromY: number; toY: number }[]): {
  lanes: number[]
  laneCount: number
} {
  const order = spans
    .map((span, index) => ({ span, index }))
    .sort((left, right) => {
      const spanLeft = Math.abs(left.span.toY - left.span.fromY)
      const spanRight = Math.abs(right.span.toY - right.span.fromY)
      if (spanRight !== spanLeft) return spanRight - spanLeft
      if (left.span.fromY !== right.span.fromY) return left.span.fromY - right.span.fromY
      return left.span.toY - right.span.toY
    })

  const lanes: [number, number][][] = []
  const assigned = new Array<number>(spans.length).fill(0)

  for (const { span, index } of order) {
    const min = Math.min(span.fromY, span.toY)
    const max = Math.max(span.fromY, span.toY)
    let lane = 0
    for (;;) {
      const used = lanes[lane]
      if (!used) {
        lanes[lane] = [[min, max]]
        assigned[index] = lane
        break
      }
      const overlaps = used.some(([from, to]) => !(max <= from || min >= to))
      if (!overlaps) {
        used.push([min, max])
        assigned[index] = lane
        break
      }
      lane += 1
    }
  }

  return { lanes: assigned, laneCount: lanes.length }
}

/**
 * Colours edges by branch chain. A root starts chain 1; a single continuation
 * keeps the chain, and the first time a node fans out each target takes the next
 * palette colour. Merged nodes follow their smallest-numbered blocker, so the
 * result does not depend on input order. Cycles are coloured deterministically
 * after the acyclic pass instead of being left blank.
 */
export function chainColors(
  blocks: RailBlock[],
  nodes: Iterable<number>
): { edges: Map<string, number>; nodes: Map<number, number> } {
  const outgoing = new Map<number, number[]>()
  const incoming = new Map<number, number[]>()
  for (const number of nodes) {
    outgoing.set(number, [])
    incoming.set(number, [])
  }
  for (const block of blocks) {
    if (block.from === block.to) continue
    if (!outgoing.has(block.from) || !incoming.has(block.to)) continue
    outgoing.get(block.from)?.push(block.to)
    incoming.get(block.to)?.push(block.from)
  }
  for (const list of outgoing.values()) list.sort(ascending)
  for (const list of incoming.values()) list.sort(ascending)

  const chainOfEdge = new Map<string, number>()
  const chainOfNode = new Map<number, number>()
  const indegree = new Map<number, number>()
  for (const [number, blockers] of incoming) {
    indegree.set(number, blockers.length)
  }

  const roots = [...outgoing]
    .filter(([number, targets]) => targets.length > 0 && indegree.get(number) === 0)
    .map(([number]) => number)
    .sort(ascending)
  for (const root of roots) chainOfNode.set(root, 1)

  const queue = [...roots]
  const branched = new Set<number>()
  let nextColor = 1

  while (queue.length > 0) {
    queue.sort(ascending)
    const number = queue.shift()
    if (number === undefined) break
    const targets = outgoing.get(number) ?? []
    const base = chainOfNode.get(number) ?? 1

    for (const target of targets) {
      let chain = base
      if (targets.length > 1 && !branched.has(number)) {
        nextColor += 1
        chain = ((nextColor - 1) % RAIL_CHAIN_COUNT) + 1
        branched.add(target)
      } else if (branched.has(number)) {
        branched.add(target)
      }
      chainOfEdge.set(edgeKey(number, target), chain)

      const remaining = (indegree.get(target) ?? 0) - 1
      indegree.set(target, remaining)
      if (remaining === 0) {
        const first = (incoming.get(target) ?? []).find((blocker) =>
          chainOfEdge.has(edgeKey(blocker, target))
        )
        if (first !== undefined) {
          chainOfNode.set(target, chainOfEdge.get(edgeKey(first, target)) ?? chain)
        } else if (!chainOfNode.has(target)) {
          chainOfNode.set(target, chain)
        }
        queue.push(target)
      }
    }
  }

  // Cycles (and anything only reachable through them) never lose their indegree.
  // Walk the remainder in number order and inherit an already-coloured blocker
  // when one exists, so the colour is still stable and inside the palette.
  for (const number of [...outgoing.keys()].sort(ascending)) {
    if (chainOfNode.has(number)) continue
    const targets = outgoing.get(number) ?? []
    const blockers = incoming.get(number) ?? []
    if (targets.length === 0 && blockers.length === 0) continue

    let chain = 1
    for (const blocker of blockers) {
      const known = chainOfEdge.get(edgeKey(blocker, number))
      if (known !== undefined) {
        chain = known
        break
      }
    }
    chainOfNode.set(number, chain)
    for (const target of targets) {
      if (!chainOfEdge.has(edgeKey(number, target))) {
        chainOfEdge.set(edgeKey(number, target), chain)
      }
    }
  }

  return { edges: chainOfEdge, nodes: chainOfNode }
}

/**
 * Combines placement, per-node fan-out offsets, lane packing and chain colours
 * into the drawable edge list. Edges keep the `from → to` (blocker → blocked)
 * direction of the model; the renderer draws the arrowhead at `toY`.
 */
export function planRail(placements: RailPlacement[], blocks: RailBlock[]): RailPlan {
  const yOf = new Map(placements.map((placement) => [placement.number, placement.y]))
  const nodes = placements.map((placement) => placement.number)

  const seen = new Set<string>()
  const edges: RailEdge[] = []
  for (const block of blocks) {
    if (block.from === block.to) continue
    const fromY = yOf.get(block.from)
    const toY = yOf.get(block.to)
    if (fromY === undefined || toY === undefined) continue
    const key = edgeKey(block.from, block.to)
    if (seen.has(key)) continue
    seen.add(key)
    edges.push({ from: block.from, to: block.to, fromY, toY, lane: 0, chain: 1 })
  }

  fanOut(edges, (edge) => edge.from, (edge) => edge.toY, (edge, offset) => {
    edge.fromY += offset
  })
  fanOut(edges, (edge) => edge.to, (edge) => edge.fromY, (edge, offset) => {
    edge.toY += offset
  })

  const { lanes, laneCount } = assignLanes(edges)
  lanes.forEach((lane, index) => {
    const edge = edges[index]
    if (edge) edge.lane = lane
  })

  const colors = chainColors(
    edges.map((edge) => ({ from: edge.from, to: edge.to })),
    nodes
  )
  for (const edge of edges) {
    edge.chain = colors.edges.get(edgeKey(edge.from, edge.to)) ?? 1
  }

  return { edges, laneCount, chainOfNode: colors.nodes }
}

/** Nudges edges that leave or enter the same node by up to 2.5px each. */
function fanOut(
  edges: RailEdge[],
  groupKey: (edge: RailEdge) => number,
  sortKey: (edge: RailEdge) => number,
  apply: (edge: RailEdge, offset: number) => void
): void {
  const groups = new Map<number, RailEdge[]>()
  for (const edge of edges) {
    const key = groupKey(edge)
    const list = groups.get(key)
    if (list) list.push(edge)
    else groups.set(key, [edge])
  }
  for (const list of groups.values()) {
    list.sort((left, right) => sortKey(left) - sortKey(right))
    const step = Math.min(2.5, 6 / Math.max(1, list.length - 1))
    list.forEach((edge, index) => {
      apply(edge, (index - (list.length - 1) / 2) * step)
    })
  }
}

/** The x of one lane, spread evenly inside the rail without crossing its edge. */
export function laneX(lane: number, laneCount: number, width = RAIL_WIDTH): number {
  const step = Math.min(
    MAX_LANE_STEP,
    Math.max(0, width - RAIL_LANE_START - RAIL_LANE_END_GAP) / Math.max(1, laneCount - 1)
  )
  return RAIL_LANE_START + lane * step
}

/**
 * Orthogonal path with 4px rounded corners: out of the source row, down the
 * lane, back into the target row. Rows at the same centre would be a flat line
 * with no meaning, so they return null.
 */
export function orthoPath(
  startX: number,
  lane: number,
  fromY: number,
  toY: number
): string | null {
  const dy = toY - fromY
  if (Math.abs(dy) < 0.5) return null
  const direction = dy > 0 ? 1 : -1
  const radius = Math.min(4, Math.abs(dy) / 2)
  const bendX = lane - radius
  return [
    `M ${round(startX)} ${round(fromY)}`,
    `L ${round(bendX)} ${round(fromY)}`,
    `Q ${round(lane)} ${round(fromY)} ${round(lane)} ${round(fromY + direction * radius)}`,
    `L ${round(lane)} ${round(toY - direction * radius)}`,
    `Q ${round(lane)} ${round(toY)} ${round(bendX)} ${round(toY)}`,
    `L ${round(startX)} ${round(toY)}`
  ].join(' ')
}

function round(value: number): number {
  return Math.round(value * 10) / 10
}

function ascending(left: number, right: number): number {
  return left - right
}
