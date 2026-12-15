import { assert, test } from 'orca/testing'
import {
  buildIssueGraph,
  type IssueGroupMeta,
  type StandardIssueInput
} from '../src/worker/issue-graph.ts'
import type { BoardModel } from '../src/worker/model.ts'

function issue(
  number: number,
  overrides: Partial<StandardIssueInput> = {}
): StandardIssueInput {
  return {
    kind: 'issue',
    number,
    title: `Issue #${number}`,
    url: `https://example.com/issues/${number}`,
    state: 'open',
    workState: 'todo',
    assignees: [],
    labels: [],
    parent: null,
    subIssues: [],
    blockedBy: [],
    blocking: [],
    duplicateOf: null,
    relatesTo: [],
    closedByPrs: [],
    crossRepoRefs: [],
    updatedAt: '2026-12-10T00:00:00Z',
    ...overrides
  }
}

function checkInvariants(model: BoardModel, label: string): void {
  const visible = new Set(model.issues.map((i) => i.number))
  const members = new Map<number, string>()
  for (const group of model.issueGroups) {
    for (const number of group.issueNumbers) {
      assert.ok(visible.has(number), `${label}: group ${group.key} contains non-visible #${number}`)
      assert.equal(members.has(number), false, `${label}: #${number} appears in both ${members.get(number)} and ${group.key}`)
      members.set(number, group.key)
    }
  }
  for (const number of visible) {
    assert.ok(members.has(number), `${label}: visible #${number} is in no issueGroup`)
  }

  const groupByKey = new Map(model.issueGroups.map((g) => [g.key, g]))
  const waveOf = new Map<number, { key: string; index: number; cycle: boolean }>()
  for (const group of model.issueWaveGroups ?? []) {
    const tree = groupByKey.get(group.key)
    assert.ok(tree, `${label}: wave group ${group.key} has no matching issueGroup`)
    for (const wave of group.waves) {
      for (const number of wave.issueNumbers) {
        assert.ok(visible.has(number), `${label}: wave contains non-visible #${number}`)
        assert.equal(members.get(number), group.key, `${label}: wave group ${group.key} contains #${number} from ${members.get(number)}`)
        assert.equal(waveOf.has(number), false, `${label}: #${number} appears in two waves`)
        waveOf.set(number, { key: group.key, index: wave.index, cycle: wave.cycle === true })
      }
    }
  }

  for (const number of visible) {
    assert.ok(model.issueFocus[String(number)], `${label}: no focus for #${number}`)
  }
  for (const [key, focus] of Object.entries(model.issueFocus)) {
    const self = Number(key)
    assert.equal(focus.upstream.includes(self), false, `${label}: focus #${key} lists itself upstream`)
    assert.equal(focus.downstream.includes(self), false, `${label}: focus #${key} lists itself downstream`)
    assert.equal(new Set(focus.upstream).size, focus.upstream.length, `${label}: focus #${key} has duplicate upstream`)
    assert.equal(new Set(focus.downstream).size, focus.downstream.length, `${label}: focus #${key} has duplicate downstream`)
    if (visible.has(self)) {
      for (const upstream of focus.upstream) {
        if (!visible.has(upstream)) continue
        assert.ok(model.issueFocus[String(upstream)]?.downstream.includes(self), `${label}: focus #${self} upstream #${upstream} has no matching downstream`)
      }
      for (const downstream of focus.downstream) {
        if (!visible.has(downstream)) continue
        assert.ok(model.issueFocus[String(downstream)]?.upstream.includes(self), `${label}: focus #${self} downstream #${downstream} has no matching upstream`)
      }
    }
  }

  const edgeKeys = new Set<string>()
  for (const edge of model.edges) {
    assert.ok(visible.has(edge.from) && visible.has(edge.to), `${label}: edge references hidden endpoint`)
    assert.notEqual(edge.from, edge.to, `${label}: self edge ${edge.kind}`)
    const key = `${edge.kind}:${Math.min(edge.from, edge.to)}:${Math.max(edge.from, edge.to)}`
    if (edge.kind === 'relates' || edge.kind === 'same_issue') {
      assert.equal(edgeKeys.has(key), false, `${label}: duplicate unordered edge ${key}`)
    } else {
      assert.equal(edgeKeys.has(`${edge.kind}:${edge.from}:${edge.to}`), false, `${label}: duplicate directed edge ${key}`)
    }
    edgeKeys.add(key)
    if (edge.kind === 'parent' || edge.kind === 'blocks') {
      const downstream = model.issueFocus[String(edge.from)]?.downstream ?? []
      const upstream = model.issueFocus[String(edge.to)]?.upstream ?? []
      assert.ok(downstream.includes(edge.to), `${label}: ${edge.kind} edge ${edge.from}->${edge.to} missing from downstream focus`)
      assert.ok(upstream.includes(edge.from), `${label}: ${edge.kind} edge ${edge.from}->${edge.to} missing from upstream focus`)
    }
  }

  for (const edge of model.edges) {
    if (edge.kind !== 'blocks') continue
    const fromWave = waveOf.get(edge.from)
    const toWave = waveOf.get(edge.to)
    if (!fromWave || !toWave || fromWave.cycle || toWave.cycle) continue
    assert.ok(fromWave.index < toWave.index, `${label}: blocker #${edge.from} (wave ${fromWave.index}) is not before #${edge.to} (wave ${toWave.index})`)
  }
}

const groups = new Map<string, IssueGroupMeta>([
  ['feature:a', { key: 'feature:a', title: 'a', kind: 'epic' }],
  ['feature:b', { key: 'feature:b', title: 'b', kind: 'epic' }]
])

const scenarios: Record<string, { issues: StandardIssueInput[]; groups?: Map<string, IssueGroupMeta> }> = {
  'baseline chain': {
    issues: [
      issue(100, { title: 'Epic 100', state: 'closed', subIssues: [101, 102] }),
      issue(101, { parent: 100, blocking: [102] }),
      issue(102, { parent: 100, blockedBy: [101] }),
      issue(200, { title: 'Orphan 200', relatesTo: [101] })
    ]
  },
  'hidden intermediate parent': {
    issues: [
      issue(100, { title: 'Epic A', subIssues: [200] }),
      issue(300, { parent: 200 })
    ]
  },
  'parent listed only on parent': {
    issues: [issue(1, { subIssues: [2] }), issue(2)]
  },
  'parent listed only on child': {
    issues: [issue(1), issue(2, { parent: 1 })]
  },
  'parent cycle': {
    issues: [issue(1, { parent: 2, subIssues: [2] }), issue(2, { parent: 1, subIssues: [1] })]
  },
  'self parent': {
    issues: [issue(1, { parent: 1, subIssues: [1] })]
  },
  'blocking only on blocking side': {
    issues: [issue(10, { blocking: [20] }), issue(20)]
  },
  'blocking only on blockedBy side': {
    issues: [issue(10, { blockedBy: [20] }), issue(20)]
  },
  'self blocking': {
    issues: [issue(1, { blockedBy: [1], blocking: [1] })]
  },
  'explicit group isolation': {
    issues: [
      issue(1, { groupKey: 'feature:a', subIssues: [2] }),
      issue(2, { groupKey: 'feature:b', parent: 1 })
    ],
    groups
  }
}

for (const [name, scenario] of Object.entries(scenarios)) {
  test(`invariants: ${name}`, () => {
    const result = buildIssueGraph({
      issues: scenario.issues,
      includeClosed: false,
      ...(scenario.groups ? { groups: scenario.groups } : {})
    })
    checkInvariants({ ...placeholder(result), source: 'github' }, name)
  })
}

test('invariants: repeating a scenario in reverse input order gives the same result', () => {
  for (const [name, scenario] of Object.entries(scenarios)) {
    const forward = buildIssueGraph({
      issues: scenario.issues,
      includeClosed: false,
      ...(scenario.groups ? { groups: scenario.groups } : {})
    })
    const backward = buildIssueGraph({
      issues: [...scenario.issues].reverse(),
      includeClosed: false,
      ...(scenario.groups ? { groups: scenario.groups } : {})
    })
    const projection = (result: ReturnType<typeof buildIssueGraph>) => ({
      issues: [...result.issues].sort((a, b) => a.number - b.number),
      issueGroups: result.issueGroups,
      issueWaveGroups: result.issueWaveGroups,
      edges: result.edges,
      issueFocus: result.issueFocus
    })
    assert.deepEqual(projection(backward), projection(forward), `${name}: result depends on input order`)
  }
})

test('one-sided blocking is normalized into edges, waves and focus', () => {
  const blocking = buildIssueGraph({
    issues: [issue(10, { blocking: [20] }), issue(20)],
    includeClosed: false
  })
  assert.deepEqual(blocking.edges, [
    { from: 10, to: 20, kind: 'blocks', strength: 'hard' }
  ])
  assert.deepEqual(blocking.issueWaveGroups[0]?.waves, [
    { index: 1, issueNumbers: [10] },
    { index: 2, issueNumbers: [20] }
  ])
  assert.deepEqual(blocking.issueFocus['10']?.downstream, [20])
  assert.deepEqual(blocking.issueFocus['20']?.upstream, [10])
})

test('parent-only child appears in tree, edge and focus', () => {
  const result = buildIssueGraph({
    issues: [issue(1), issue(2, { parent: 1 })],
    includeClosed: false
  })
  assert.deepEqual(result.issueGroups, [
    { key: 'epic:1', title: 'Issue #1', kind: 'epic', issueNumbers: [1, 2] }
  ])
  assert.deepEqual(result.edges, [
    { from: 1, to: 2, kind: 'parent', strength: 'hard' }
  ])
  assert.deepEqual(result.issueFocus['1']?.downstream, [2])
})

test('hidden intermediate parent folds grandchild into the visible epic once', () => {
  const result = buildIssueGraph({
    issues: [
      issue(100, { title: 'Epic A', subIssues: [200] }),
      issue(300, { parent: 200 })
    ],
    includeClosed: false
  })
  assert.deepEqual(result.issueGroups, [
    { key: 'epic:100', title: 'Epic A', kind: 'epic', issueNumbers: [100, 300] }
  ])
  assert.deepEqual(result.issueWaveGroups?.map((g) => g.key), ['epic:100'])
})

test('self parent stays a work item in the execution order', () => {
  const result = buildIssueGraph({
    issues: [issue(1, { parent: 1, subIssues: [1] })],
    includeClosed: false
  })
  assert.deepEqual(result.issueGroups, [
    { key: 'orphan', title: '未归入 epic', kind: 'orphan', issueNumbers: [1] }
  ])
  assert.deepEqual(result.issueWaveGroups, [
    { key: 'orphan', title: '未归入 epic', kind: 'orphan', waves: [{ index: 1, issueNumbers: [1] }] }
  ])
})

test('explicit groups stay isolated even with a parent link across them', () => {
  const result = buildIssueGraph({
    issues: [
      issue(1, { groupKey: 'feature:a', subIssues: [2] }),
      issue(2, { groupKey: 'feature:b', parent: 1 })
    ],
    groups,
    includeClosed: false
  })
  assert.deepEqual(result.issueGroups.map((g) => [g.key, g.issueNumbers]), [
    ['feature:a', [1]],
    ['feature:b', [2]]
  ])
})

function placeholder(result: ReturnType<typeof buildIssueGraph>): BoardModel {
  return {
    repo: { owner: 'a', name: 'b', url: '' },
    fetchedAt: '2026-12-10T00:00:00Z',
    stale: false,
    issues: result.issues,
    prs: [],
    issueGroups: result.issueGroups,
    issueWaveGroups: result.issueWaveGroups,
    prGroups: [],
    edges: result.edges,
    issueFocus: result.issueFocus,
    prFocus: {},
    counts: { ...result.counts, openPrs: 0, hiddenPrs: 0 },
    empty: false,
    demo: false
  }
}
