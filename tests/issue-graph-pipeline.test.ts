import { assert, test } from 'orca/testing'
import { buildModel, type BuildInput } from '../src/worker/build.ts'
import type { RawIssue } from '../src/worker/github.ts'
import type { BoardModel } from '../src/worker/model.ts'
import { buildLocalGraph } from '../src/ui/drawer-graph.ts'
import { issueRelations, visibleParent } from '../src/ui/issue-relations.ts'

function rawIssue(
  number: number,
  state: 'OPEN' | 'CLOSED',
  extra: Partial<RawIssue> = {}
): RawIssue {
  return {
    number,
    title: `Issue #${number}`,
    url: `https://github.com/acme/widgets/issues/${number}`,
    state,
    updatedAt: '2026-12-10T00:00:00Z',
    assignees: { nodes: [] },
    labels: { nodes: [] },
    parent: null,
    subIssues: { nodes: [] },
    blockedBy: { nodes: [] },
    blocking: { nodes: [] },
    duplicateOf: null,
    relatesTo: { nodes: [] },
    closedByPullRequestsReferences: { nodes: [] },
    ...extra
  }
}

const ref = (number: number) => ({ number, repository: { nameWithOwner: 'acme/widgets' } })

function modelOf(issues: RawIssue[], includeClosed = false): BoardModel {
  const input: BuildInput = {
    repo: { owner: 'acme', name: 'widgets', url: 'https://github.com/acme/widgets' },
    includeClosed,
    totalIssues: issues.length,
    issues,
    prs: []
  }
  return buildModel(input)
}

function checkInvariants(model: BoardModel, label: string): void {
  const visible = new Set(model.issues.map((i) => i.number))
  const members = new Map<number, string>()
  for (const group of model.issueGroups) {
    for (const number of group.issueNumbers) {
      assert.ok(visible.has(number), `${label}: non-visible #${number} in ${group.key}`)
      assert.equal(members.has(number), false, `${label}: #${number} in two groups`)
      members.set(number, group.key)
    }
  }
  for (const number of visible) assert.ok(members.has(number), `${label}: #${number} in no group`)

  const groupByKey = new Map(model.issueGroups.map((g) => [g.key, g]))
  const waveOf = new Map<number, { index: number; cycle: boolean }>()
  for (const group of model.issueWaveGroups ?? []) {
    assert.ok(groupByKey.has(group.key), `${label}: wave group ${group.key} has no tree group`)
    for (const wave of group.waves) {
      for (const number of wave.issueNumbers) {
        assert.ok(visible.has(number), `${label}: non-visible #${number} in wave`)
        assert.equal(members.get(number), group.key, `${label}: #${number} wave/tree group mismatch`)
        assert.equal(waveOf.has(number), false, `${label}: #${number} in two waves`)
        waveOf.set(number, { index: wave.index, cycle: wave.cycle === true })
      }
    }
  }
  for (const number of visible) {
    const focus = model.issueFocus[String(number)]
    assert.ok(focus, `${label}: missing focus #${number}`)
    assert.equal(focus.upstream.includes(number), false, `${label}: self upstream #${number}`)
    assert.equal(focus.downstream.includes(number), false, `${label}: self downstream #${number}`)
    for (const upstream of focus.upstream) {
      if (!visible.has(upstream)) continue
      assert.ok(model.issueFocus[String(upstream)]?.downstream.includes(number), `${label}: focus asymmetry #${number} <- #${upstream}`)
    }
    for (const downstream of focus.downstream) {
      if (!visible.has(downstream)) continue
      assert.ok(model.issueFocus[String(downstream)]?.upstream.includes(number), `${label}: focus asymmetry #${number} -> #${downstream}`)
    }
  }
  for (const edge of model.edges) {
    assert.ok(visible.has(edge.from) && visible.has(edge.to), `${label}: edge references hidden endpoint`)
    assert.notEqual(edge.from, edge.to, `${label}: self edge`)
    if (edge.kind === 'parent' || edge.kind === 'blocks') {
      assert.ok(model.issueFocus[String(edge.from)]?.downstream.includes(edge.to), `${label}: edge ${edge.from}->${edge.to} missing downstream`)
      assert.ok(model.issueFocus[String(edge.to)]?.upstream.includes(edge.from), `${label}: edge ${edge.from}->${edge.to} missing upstream`)
    }
    if (edge.kind === 'blocks') {
      const fromWave = waveOf.get(edge.from)
      const toWave = waveOf.get(edge.to)
      if (fromWave && toWave && !fromWave.cycle && !toWave.cycle) {
        assert.ok(fromWave.index < toWave.index, `${label}: #${edge.from} not before #${edge.to}`)
      }
    }
  }
}

test('GitHub pipeline: open grandchild through a hidden closed parent lands in one visible epic', () => {
  const model = modelOf([
    rawIssue(100, 'OPEN', { subIssues: { nodes: [ref(200)] } }),
    rawIssue(300, 'OPEN', { parent: ref(200) })
  ])
  checkInvariants(model, 'hidden parent')
  assert.deepEqual(model.issueGroups.map((g) => [g.key, g.issueNumbers]), [['epic:100', [100, 300]]])
  assert.deepEqual(model.issueWaveGroups?.map((g) => g.key), ['epic:100'])
})

test('GitHub pipeline: subIssues(first: 50) truncation still yields parent-only children everywhere', () => {
  const model = modelOf([
    rawIssue(1, 'OPEN', { subIssues: { nodes: [ref(101)] } }),
    rawIssue(101, 'OPEN', { parent: ref(1) }),
    rawIssue(102, 'OPEN', { parent: ref(1) })
  ])
  checkInvariants(model, 'subIssues cap')
  assert.deepEqual(model.issueGroups[0]?.issueNumbers, [1, 101, 102])
  assert.ok(model.issueFocus['1']?.downstream.includes(101))
  assert.ok(model.issueFocus['1']?.downstream.includes(102))
})

test('GitHub pipeline: truncated blockedBy/blocking sides still agree across edges, waves and focus', () => {
  const onlyBlocking = modelOf([rawIssue(10, 'OPEN', { blocking: { nodes: [ref(20)] } }), rawIssue(20, 'OPEN')])
  checkInvariants(onlyBlocking, 'only blocking')
  assert.deepEqual(onlyBlocking.edges, [{ from: 10, to: 20, kind: 'blocks', strength: 'hard' }])
  assert.deepEqual(onlyBlocking.issueWaveGroups?.[0]?.waves, [
    { index: 1, issueNumbers: [10] },
    { index: 2, issueNumbers: [20] }
  ])

  const onlyBlockedBy = modelOf([rawIssue(10, 'OPEN', { blockedBy: { nodes: [ref(20)] } }), rawIssue(20, 'OPEN')])
  checkInvariants(onlyBlockedBy, 'only blockedBy')
  assert.deepEqual(onlyBlockedBy.edges, [{ from: 20, to: 10, kind: 'blocks', strength: 'hard' }])
  assert.deepEqual(onlyBlockedBy.issueWaveGroups?.[0]?.waves, [
    { index: 1, issueNumbers: [20] },
    { index: 2, issueNumbers: [10] }
  ])
})

test('GitHub pipeline: self references stay out of focus and edges', () => {
  const model = modelOf([
    rawIssue(1, 'OPEN', { blockedBy: { nodes: [ref(1)] }, blocking: { nodes: [ref(1)] } })
  ])
  checkInvariants(model, 'self blocking')
  assert.deepEqual(model.edges, [])
  assert.deepEqual(model.issueFocus['1']?.upstream, [])
  assert.deepEqual(model.issueFocus['1']?.downstream, [])
})

test('UI relation projections read one-sided blocking from canonical edges on both sides', () => {
  const model = modelOf([
    rawIssue(10, 'OPEN', { blocking: { nodes: [ref(20)] } }),
    rawIssue(20, 'OPEN')
  ])
  assert.deepEqual(issueRelations(model, 10).blocking, [20])
  assert.deepEqual(issueRelations(model, 20).blockedBy, [10])
  const blocker = buildLocalGraph({ kind: 'issue', number: 10 }, model)
  assert.ok(blocker.downstream.some((node) => node.number === 20 && node.prefix === '阻塞'))
  const blocked = buildLocalGraph({ kind: 'issue', number: 20 }, model)
  assert.ok(blocked.upstream.some((node) => node.number === 10 && node.prefix === '被阻'))
  assert.ok(!blocked.downstream.some((node) => node.number === 10))
})

test('UI depth walks through a hidden intermediate parent to the visible ancestor', () => {
  const model = modelOf([
    rawIssue(100, 'OPEN', { subIssues: { nodes: [ref(200)] } }),
    rawIssue(300, 'OPEN', { parent: ref(200) })
  ])
  assert.equal(visibleParent(model, 300), 100)
  assert.equal(visibleParent(model, 100), null)
})
