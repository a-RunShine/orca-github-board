import { assert, test } from 'orca/testing'
import {
  assignLanes,
  chainColors,
  edgeKey,
  laneX,
  orthoPath,
  planRail,
  visibleBlocks,
  type RailBlock
} from '../src/ui/rail.ts'
import type { RelationEdge } from '../src/worker/model.ts'

test('the rail draws blocking edges only, between visible issues, once per pair', () => {
  const edge = (
    from: number,
    to: number,
    kind: RelationEdge['kind']
  ): RelationEdge => ({ from, to, kind, strength: kind === 'blocks' ? 'hard' : 'soft' })

  const blocks = visibleBlocks(
    [
      edge(1, 2, 'blocks'),
      edge(1, 2, 'blocks'),
      edge(2, 3, 'blocks'),
      edge(1, 3, 'relates'),
      edge(1, 4, 'duplicate'),
      edge(1, 99, 'blocks')
    ],
    [1, 2, 3]
  )

  assert.deepEqual(blocks, [
    { from: 1, to: 2 },
    { from: 2, to: 3 }
  ])
})

test('edges whose vertical spans overlap get different lanes; disjoint spans share one', () => {
  const { lanes, laneCount } = assignLanes([
    { fromY: 0, toY: 100 },
    { fromY: 50, toY: 150 },
    { fromY: 200, toY: 300 }
  ])

  assert.deepEqual(lanes, [0, 1, 0])
  assert.equal(laneCount, 2)
})

test('lane assignment places the longest span first and backfills around it', () => {
  const { lanes, laneCount } = assignLanes([
    { fromY: 0, toY: 10 },
    { fromY: 0, toY: 100 },
    { fromY: 20, toY: 30 }
  ])

  // The 100px span owns lane 0; the two short spans fit beside it in lane 1.
  assert.deepEqual(lanes, [1, 0, 1])
  assert.equal(laneCount, 2)
})

test('a chain keeps one colour, and each first branch gets its own colour', () => {
  const blocks: RailBlock[] = [
    { from: 1, to: 2 },
    { from: 2, to: 3 },
    { from: 2, to: 4 },
    { from: 4, to: 5 }
  ]

  const colors = chainColors(blocks, [1, 2, 3, 4, 5])

  assert.equal(colors.edges.get(edgeKey(1, 2)), 1)
  assert.equal(colors.edges.get(edgeKey(2, 3)), 2)
  assert.equal(colors.edges.get(edgeKey(2, 4)), 3)
  assert.equal(colors.edges.get(edgeKey(4, 5)), 3)
  assert.equal(colors.nodes.get(1), 1)
  assert.equal(colors.nodes.get(2), 1)
  assert.equal(colors.nodes.get(3), 2)
  assert.equal(colors.nodes.get(4), 3)
})

test('chain colours stay the same when the block and node order is shuffled', () => {
  const blocks: RailBlock[] = [
    { from: 1, to: 2 },
    { from: 2, to: 3 },
    { from: 2, to: 4 },
    { from: 4, to: 5 }
  ]

  const forward = chainColors(blocks, [1, 2, 3, 4, 5])
  const shuffled = chainColors([...blocks].reverse(), [5, 4, 3, 2, 1])

  assert.deepEqual([...shuffled.edges], [...forward.edges])
  assert.deepEqual([...shuffled.nodes], [...forward.nodes])
})

test('a blocking cycle still gets a stable colour and never loops', () => {
  const blocks: RailBlock[] = [
    { from: 11, to: 12 },
    { from: 12, to: 11 },
    { from: 12, to: 13 }
  ]

  const first = chainColors(blocks, [11, 12, 13])
  const second = chainColors([...blocks].reverse(), [13, 12, 11])

  for (const block of blocks) {
    const chain = first.edges.get(edgeKey(block.from, block.to))
    assert.equal(typeof chain, 'number')
    assert.ok(chain !== undefined && chain >= 1 && chain <= 8)
  }
  assert.deepEqual([...second.edges], [...first.edges])
  assert.deepEqual([...second.nodes], [...first.nodes])
})

test('a plan points every edge from blocker to blocked and spreads edges at one node', () => {
  const plan = planRail(
    [
      { number: 1, y: 10 },
      { number: 2, y: 50 },
      { number: 3, y: 90 }
    ],
    [
      { from: 1, to: 2 },
      { from: 1, to: 3 }
    ]
  )

  const intoTwo = plan.edges.find((edge) => edge.to === 2)
  const intoThree = plan.edges.find((edge) => edge.to === 3)
  assert.ok(intoTwo && intoThree)
  // Both edges leave #1; their start points fan out by a few pixels.
  assert.notEqual(intoTwo?.fromY, intoThree?.fromY)
  assert.ok(Math.abs((intoTwo?.fromY ?? 0) - 10) <= 2.5)
  assert.ok(Math.abs((intoThree?.fromY ?? 0) - 10) <= 2.5)
  assert.equal(intoTwo?.toY, 50)
  assert.equal(intoThree?.toY, 90)
  // The longer edge gets the outer lane, and the two lanes never overlap.
  assert.equal(plan.laneCount, 2)
  assert.notEqual(intoTwo?.lane, intoThree?.lane)
})

test('a plan ignores self edges and edges whose endpoint is not in the tree', () => {
  const plan = planRail(
    [
      { number: 1, y: 10 },
      { number: 2, y: 50 }
    ],
    [
      { from: 1, to: 1 },
      { from: 1, to: 99 },
      { from: 1, to: 2 },
      { from: 1, to: 2 }
    ]
  )

  assert.equal(plan.edges.length, 1)
  assert.equal(plan.edges[0]?.from, 1)
  assert.equal(plan.edges[0]?.to, 2)
})

test('orthogonal paths leave and enter at the node column and turn at the lane', () => {
  const path = orthoPath(26, 70, 10, 90)

  assert.ok(path)
  assert.ok(path?.startsWith('M 26 10'))
  assert.ok(path?.endsWith('L 26 90'))
  assert.ok(path?.includes('L 70 86'))
  assert.equal(orthoPath(26, 70, 10, 10), null)
})

test('lanes are spread inside the fixed rail width and never exceed it', () => {
  const wide = laneX(0, 5)
  const last = laneX(4, 5)

  assert.ok(wide >= 30)
  assert.ok(last <= 150 - 8)
  assert.ok(last > wide)
})
