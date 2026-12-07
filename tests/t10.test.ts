import { assert, mockHost, mountWorker, test } from 'orca/testing'
import { DEMO_REPO } from '../src/worker/demo.ts'
import * as main from '../src/worker/main.ts'

function hostWithoutWorkspace() {
  const host = mockHost({})
  host.respond('workspace.readContext', null)
  host.respond('workspace.list', { workspaces: [], truncated: false })
  return host
}

async function demoWorker(options: { variant?: 'default' | 'empty' | 'stale' } = {}) {
  const host = hostWithoutWorkspace()
  const worker = await mountWorker(main, { host })
  await worker.request('board.setDemo', { on: true, variant: options.variant })
  return { host, worker }
}

test('demo mode builds the full fixture through buildModel without a workspace or token', async () => {
  const { worker } = await demoWorker()

  const result = await worker.request('board.get', {})

  assert.equal(result.ok, true)
  if (!result.ok) return
  const model = result.model
  assert.equal(model.demo, true)
  assert.deepEqual(model.repo, DEMO_REPO)
  assert.equal(model.stale, false)
  assert.ok(model.issues.length >= 10)
  assert.ok(model.prs.length >= 3)
  assert.equal(Number.isNaN(Date.parse(model.fetchedAt)), false)
})

test('the demo fixture covers grouping, relations, stacks and every PR status', async () => {
  const { worker } = await demoWorker()

  const result = await worker.request('board.get', { includeClosed: true })
  assert.equal(result.ok, true)
  if (!result.ok) return
  const model = result.model

  // Multi-level parent/child plus orphans.
  const issue = (number: number) => model.issues.find((node) => node.number === number)
  assert.equal(issue(110)?.parent, 104)
  assert.equal(issue(104)?.parent, 101)
  assert.equal(issue(101)?.parent, null)
  assert.ok(model.issueGroups.some((group) => group.kind === 'epic'))
  assert.ok(model.issueGroups.some((group) => group.kind === 'orphan'))

  // Hard and soft issue relations, including a duplicate and a closed blocker.
  const kinds = new Set(model.edges.map((edge) => edge.kind))
  assert.ok(kinds.has('blocks'))
  assert.ok(kinds.has('relates'))
  assert.ok(kinds.has('duplicate'))
  assert.equal(issue(109)?.blockedBy.includes(108), true)
  assert.equal(issue(104)?.duplicateOf, 110)
  assert.equal(issue(113)?.blockedBy.includes(90), true)

  // Cross-repository references stay chips.
  assert.equal(issue(113)?.crossRepoRefs.includes('another-org/design#7'), true)
  assert.equal(
    model.prs.find((node) => node.number === 206)?.crossRepoRefs.includes('another-org/design#42'),
    true
  )

  // A three-PR stack, two PRs closing one issue, a standalone PR.
  const stackGroup = model.prGroups.find((group) => group.kind === 'stack')
  assert.deepEqual(stackGroup?.prNumbers, [201, 202, 203])
  assert.ok(model.prGroups.some((group) => group.kind === 'standalone'))
  const sameIssue = model.edges.filter((edge) => edge.kind === 'same_issue')
  assert.equal(sameIssue.length > 0, true)

  // Every PR status appears in the fixture.
  const statuses = new Set(model.prs.map((node) => node.status))
  for (const status of ['draft', 'open', 'review', 'merged', 'closed'] as const) {
    assert.equal(statuses.has(status), true)
  }

  // Sub-issue progress is present.
  assert.deepEqual(issue(101)?.subIssueProgress, { done: 1, total: 3 })
})

test('the demo fixture shows deep execution-order waves, cross-epic blocking and a cycle', async () => {
  const { worker } = await demoWorker()

  const result = await worker.request('board.get', {})
  assert.equal(result.ok, true)
  if (!result.ok) return
  const model = result.model

  const groups = model.issueWaveGroups ?? []
  const waves = groups.flatMap((group) => group.waves)
  assert.ok(Math.max(...waves.map((wave) => wave.index)) >= 3)

  const waveOf = (number: number) => {
    const group = groups.find((candidate) =>
      candidate.waves.some((wave) => wave.issueNumbers.includes(number))
    )
    const wave = group?.waves.find((candidate) => candidate.issueNumbers.includes(number))
    return { group: group?.key, index: wave?.index }
  }
  // #106 (epic #105) waits on #102 (epic #101), so the order crosses epics.
  assert.equal(waveOf(102).group, 'epic:101')
  assert.equal(waveOf(106).group, 'epic:105')
  assert.ok((waveOf(106).index ?? 0) > (waveOf(102).index ?? 0))
  // The second epic alone carries three waves for the wide screenshot.
  assert.deepEqual(
    groups.find((group) => group.key === 'epic:105')?.waves.map((wave) => wave.index),
    [1, 2, 3]
  )
  // Epic roots #101 and #105 are block titles, not wave rows.
  assert.equal(waveOf(101).group, undefined)
  assert.equal(waveOf(105).group, undefined)

  // The fixture keeps one blocked pair in a cycle for the cycle hint.
  assert.ok(waves.some((wave) => wave.cycle === true))
  // A blocker that is already closed no longer holds its dependent back.
  assert.equal(waveOf(113).index, 1)
  // And one cross-repository blocker for the 外部阻塞 chip.
  assert.deepEqual(
    model.issues.find((issue) => issue.number === 103)?.crossRepoBlockedBy,
    ['infra-org/gateway#21']
  )
})

test('the empty demo variant yields the empty model, not a placeholder error', async () => {
  const { worker } = await demoWorker({ variant: 'empty' })

  const result = await worker.request('board.get', {})

  assert.equal(result.ok, true)
  if (!result.ok) return
  assert.equal(result.model.demo, true)
  assert.equal(result.model.empty, true)
  assert.equal(result.model.issues.length, 0)
  assert.equal(result.model.prs.length, 0)
  assert.equal(result.model.counts.openIssues, 0)
})

test('the stale demo variant keeps the data and marks it stale with a reason', async () => {
  const { worker } = await demoWorker({ variant: 'stale' })

  const result = await worker.request('board.get', {})

  assert.equal(result.ok, true)
  if (!result.ok) return
  assert.equal(result.model.stale, true)
  assert.ok(result.model.issues.length > 0)
  assert.equal(result.model.lastError?.code, 'network')
})

test('board.setUiState writes the UI keys the panel restores on mount', async () => {
  const host = hostWithoutWorkspace()
  const worker = await mountWorker(main, { host })

  const result = await worker.request('board.setUiState', {
    view: 'pr',
    issueLayout: 'focus',
    prLayout: 'tree',
    focus: { issue: 108, pr: 202 }
  })

  assert.deepEqual(result, { ok: true })
  const storage = host.data().storage
  assert.equal(storage['view.active'], 'pr')
  assert.equal(storage['view.issueLayout'], 'focus')
  assert.equal(storage['view.prLayout'], 'tree')
  assert.equal(storage['view.focusIssue'], 108)
  assert.equal(storage['view.focusPr'], 202)
})

test('board.setUiState writes the issue relation-line toggle and pinned row', async () => {
  const host = hostWithoutWorkspace()
  const worker = await mountWorker(main, { host })

  await worker.request('board.setUiState', { issueLines: true, issuePinned: 8 })

  const storage = host.data().storage
  assert.equal(storage['view.issueLines'], true)
  assert.equal(storage['view.issuePinned'], 8)

  // `null` clears the pin so the next board opens with no pinned row.
  await worker.request('board.setUiState', { issuePinned: null, issueLines: false })
  const cleared = host.data().storage
  assert.equal(cleared['view.issuePinned'], null)
  assert.equal(cleared['view.issueLines'], false)
})

test('board.setUiState writes the dependency rail toggle', async () => {
  const host = hostWithoutWorkspace()
  const worker = await mountWorker(main, { host })

  await worker.request('board.setUiState', { issueRail: true })

  assert.equal(host.data().storage['view.issueRail'], true)

  await worker.request('board.setUiState', { issueRail: false })
  assert.equal(host.data().storage['view.issueRail'], false)
})

test('board.setUiState accepts the execution-order issue layout', async () => {
  const host = hostWithoutWorkspace()
  const worker = await mountWorker(main, { host })

  const result = await worker.request('board.setUiState', { issueLayout: 'order' })

  assert.deepEqual(result, { ok: true })
  assert.equal(host.data().storage['view.issueLayout'], 'order')
})

test('board.setUiState and demo state share the same storage as the layout memory', async () => {
  const host = hostWithoutWorkspace()
  const worker = await mountWorker(main, { host })

  await worker.request('board.setUiState', { prLayout: 'tree' })
  await worker.request('board.setDemo', { on: true })

  assert.equal(host.data().storage['view.prLayout'], 'tree')
  assert.equal(host.data().storage.demo, true)
})
