import { assert, test } from 'orca/testing'
import type { BoardModel, IssueNode, PrNode } from '../src/worker/model.ts'
import {
  currentLayout,
  focusItem,
  goBack,
  initialState,
  jumpToIssue,
  jumpToPr,
  loadStoredLayouts,
  loadStoredViewState,
  saveActiveView,
  saveIssueLines,
  saveIssuePinned,
  saveIssueRail,
  setIssueRail,
  saveLayout,
  setIssueLines,
  setIssuePinned,
  switchLayout,
  switchView,
  VIEW_STORAGE_KEYS,
  type ViewStateStorage
} from '../src/ui/view-state.ts'

const REPO = { owner: 'acme', name: 'widgets', url: 'https://github.com/acme/widgets' }

function issue(number: number, overrides: Partial<IssueNode> = {}): IssueNode {
  return {
    kind: 'issue',
    number,
    title: `Issue ${number}`,
    url: `${REPO.url}/issues/${number}`,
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
    updatedAt: '2026-12-01T00:00:00Z',
    ...overrides
  }
}

function pr(number: number, overrides: Partial<PrNode> = {}): PrNode {
  return {
    kind: 'pr',
    number,
    title: `PR ${number}`,
    url: `${REPO.url}/pull/${number}`,
    state: 'open',
    status: 'open',
    reviewState: 'none',
    author: null,
    baseRef: 'main',
    headRef: `feature-${number}`,
    stack: null,
    closesIssues: [],
    sameIssuePrs: [],
    crossRepoRefs: [],
    updatedAt: '2026-12-01T00:00:00Z',
    ...overrides
  }
}

/** Three issues and two PRs; #2 and #10 are the newest, #10 sits on the current branch. */
function sampleModel(overrides: Partial<BoardModel> = {}): BoardModel {
  return {
    repo: REPO,
    fetchedAt: '2026-12-07T00:00:00Z',
    stale: false,
    currentBranch: 'feature-10',
    issues: [
      issue(1, { updatedAt: '2026-12-01T00:00:00Z' }),
      issue(2, { updatedAt: '2026-12-05T00:00:00Z' }),
      issue(3, { state: 'closed', workState: 'closed' })
    ],
    prs: [
      pr(10, { headRef: 'feature-10', updatedAt: '2026-12-04T00:00:00Z' }),
      pr(11, { headRef: 'feature-11', updatedAt: '2026-12-02T00:00:00Z' })
    ],
    issueGroups: [],
    prGroups: [],
    edges: [],
    issueFocus: {},
    prFocus: {},
    counts: { openIssues: 2, openPrs: 2, hiddenIssues: 1, hiddenPrs: 0 },
    empty: false,
    demo: false,
    ...overrides
  }
}

function fakeStorage(initial: Record<string, unknown> = {}): ViewStateStorage & {
  data: Record<string, unknown>
  writes: string[]
} {
  const data = { ...initial }
  const writes: string[] = []
  return {
    data,
    writes,
    async get(key: string) {
      return data[key] ?? null
    },
    async set(key: string, value: string | number | boolean | null) {
      data[key] = value
      writes.push(key)
    }
  }
}

test('the first open is the issue tree, while the PR view is focused', () => {
  const state = initialState(sampleModel())

  assert.equal(state.view, 'issue')
  assert.equal(currentLayout(state), 'tree')
  assert.deepEqual(state.layouts, { issue: 'tree', pr: 'focus' })
  assert.deepEqual(state.issueFocus, { focus: 2, history: [2] })
  assert.deepEqual(state.prFocus, { focus: 10, history: [10] })
})

test('remembered layouts replace the defaults per view', () => {
  const state = initialState(sampleModel(), { issue: 'focus', pr: 'tree' })

  assert.deepEqual(state.layouts, { issue: 'focus', pr: 'tree' })
  assert.equal(currentLayout(state), 'focus')
})

test('each view keeps its own layout when switching back and forth', () => {
  let state = initialState(sampleModel())

  state = switchLayout(state, 'focus')
  state = switchView(state, 'pr')
  assert.equal(currentLayout(state), 'focus')

  state = switchLayout(state, 'tree')
  state = switchView(state, 'issue')
  assert.equal(currentLayout(state), 'focus')

  state = switchView(state, 'pr')
  assert.equal(currentLayout(state), 'tree')
})

test('switching the layout only rewrites the current view', () => {
  const start = initialState(sampleModel())

  const next = switchLayout(start, 'focus')

  assert.deepEqual(next.layouts, { issue: 'focus', pr: 'focus' })
  assert.equal(next.issueFocus, start.issueFocus)
  assert.equal(next.prFocus, start.prFocus)
})

test('focusItem appends the new focus to the breadcrumb history', () => {
  const model = sampleModel()
  let state = initialState(model)

  state = focusItem(state, model, { kind: 'issue', number: 1 })

  assert.equal(state.view, 'issue')
  assert.deepEqual(state.issueFocus, { focus: 1, history: [2, 1] })
})

test('focusItem ignores an item that is not in the model', () => {
  const model = sampleModel()
  const state = initialState(model)

  const next = focusItem(state, model, { kind: 'pr', number: 99 })

  assert.equal(next, state)
})

test('focusItem switches to the other view and keeps its layout', () => {
  const model = sampleModel()
  let state = initialState(model)
  state = switchLayout(state, 'focus') // issue becomes focused

  state = focusItem(state, model, { kind: 'pr', number: 11 })

  assert.equal(state.view, 'pr')
  assert.equal(currentLayout(state), 'focus')
  assert.deepEqual(state.prFocus, { focus: 11, history: [10, 11] })
  assert.deepEqual(state.issueFocus, { focus: 2, history: [2] })
})

test('goBack drops the last breadcrumb in the current view only', () => {
  const model = sampleModel()
  let state = initialState(model)
  state = focusItem(state, model, { kind: 'issue', number: 1 })

  state = goBack(state)

  assert.deepEqual(state.issueFocus, { focus: 2, history: [2] })
})

test('goBack does nothing at the start of the trail', () => {
  const state = initialState(sampleModel())

  assert.equal(goBack(state), state)
})

test('goBack works on the PR view history too', () => {
  const model = sampleModel()
  let state = initialState(model)
  state = focusItem(state, model, { kind: 'pr', number: 11 })

  state = goBack(state)

  assert.deepEqual(state.prFocus, { focus: 10, history: [10] })
})

test('jumpToPr switches view, focuses the PR, resets history and forces the focus layout', () => {
  const model = sampleModel()
  let state = initialState(model)
  state = focusItem(state, model, { kind: 'pr', number: 11 })
  state = switchView(state, 'issue')

  const outcome = jumpToPr(state, model, 10)

  assert.equal(outcome.found, true)
  assert.equal(outcome.state.view, 'pr')
  assert.deepEqual(outcome.state.prFocus, { focus: 10, history: [10] })
  assert.equal(outcome.state.layouts.pr, 'focus')
  assert.equal(outcome.state.layouts.issue, 'tree')
  assert.equal(outcome.url, `${REPO.url}/pull/10`)
})

test('jumpToPr reports a filtered-out PR without touching the current state', () => {
  const model = sampleModel()
  const state = initialState(model)

  const outcome = jumpToPr(state, model, 99)

  assert.equal(outcome.found, false)
  assert.equal(outcome.state, state)
  assert.equal(outcome.url, `${REPO.url}/pull/99`)
})

test('jumpToIssue switches view, focuses the issue and resets the breadcrumb', () => {
  const model = sampleModel()
  let state = initialState(model)
  state = switchView(state, 'pr')
  state = focusItem(state, model, { kind: 'issue', number: 1 })

  const outcome = jumpToIssue(state, model, 2)

  assert.equal(outcome.found, true)
  assert.equal(outcome.state.view, 'issue')
  assert.deepEqual(outcome.state.issueFocus, { focus: 2, history: [2] })
  assert.equal(outcome.state.layouts.issue, 'focus')
  assert.equal(outcome.state.layouts.pr, 'focus')
  assert.equal(outcome.url, `${REPO.url}/issues/2`)
})

test('jumpToIssue reports a filtered-out issue and keeps an external link', () => {
  const model = sampleModel()
  const state = initialState(model)

  const outcome = jumpToIssue(state, model, 99)

  assert.equal(outcome.found, false)
  assert.equal(outcome.state, state)
  assert.equal(outcome.url, `${REPO.url}/issues/99`)
})

test('stored layouts are read from the per-view storage keys and bad values are ignored', async () => {
  const storage = fakeStorage({
    [VIEW_STORAGE_KEYS.issue]: 'focus',
    [VIEW_STORAGE_KEYS.pr]: 'infinite'
  })

  const stored = await loadStoredLayouts(storage)

  assert.deepEqual(stored, { issue: 'focus' })
  assert.equal(initialState(sampleModel(), stored).layouts.pr, 'focus')
})

test('saving a layout writes only that view’s storage key', async () => {
  const storage = fakeStorage()

  await saveLayout(storage, 'pr', 'tree')

  assert.deepEqual(storage.writes, [VIEW_STORAGE_KEYS.pr])
  assert.equal(VIEW_STORAGE_KEYS.pr, 'view.prLayout')
  assert.equal(storage.data[VIEW_STORAGE_KEYS.pr], 'tree')
})

test('the stored view state restores the active view, layouts and pinned focus', async () => {
  const storage = fakeStorage({
    'view.active': 'pr',
    'view.issueLayout': 'focus',
    'view.prLayout': 'tree',
    'view.focusIssue': 108,
    'view.focusPr': 202
  })

  const stored = await loadStoredViewState(storage)

  assert.equal(stored.view, 'pr')
  assert.deepEqual(stored.layouts, { issue: 'focus', pr: 'tree' })
  assert.deepEqual(stored.focus, { issue: 108, pr: 202 })
})

test('bad stored view state falls back instead of breaking the board', async () => {
  const storage = fakeStorage({
    'view.active': 'timeline',
    'view.issueLayout': 'grid',
    'view.focusIssue': 'not-a-number',
    'view.focusPr': -3
  })

  const stored = await loadStoredViewState(storage)

  assert.equal(stored.view, null)
  assert.deepEqual(stored.layouts, {})
  assert.deepEqual(stored.focus, { issue: null, pr: null })
})

test('the issue layout accepts order, while the PR layout stays two-valued', () => {
  let state = initialState(sampleModel())

  state = switchLayout(state, 'order')
  assert.equal(currentLayout(state), 'order')

  state = switchView(state, 'pr')
  assert.equal(currentLayout(state), 'focus')
  // PR never accepts the issue-only execution-order layout.
  state = switchLayout(state, 'order')
  assert.equal(currentLayout(state), 'focus')
})

test('a stored order layout is restored for the issue view only', async () => {
  const storage = fakeStorage({
    'view.issueLayout': 'order',
    'view.prLayout': 'order'
  })

  const stored = await loadStoredLayouts(storage)

  assert.deepEqual(stored, { issue: 'order' })
  assert.equal(initialState(sampleModel(), stored).layouts.issue, 'order')
})

test('saving the active view writes its own key', async () => {
  const storage = fakeStorage()

  await saveActiveView(storage, 'issue')

  assert.deepEqual(storage.writes, ['view.active'])
  assert.equal(storage.data['view.active'], 'issue')
})

// --- Issue relation lines (B): wide toggle and pinned row ---

test('relation lines start off with no pinned row', () => {
  const state = initialState(sampleModel())

  assert.equal(state.issueLines, false)
  assert.equal(state.issuePinned, null)
})

test('the lines toggle and the pinned row are restored from their own keys', async () => {
  const storage = fakeStorage({
    'view.issueLines': true,
    'view.issuePinned': 8
  })

  const stored = await loadStoredViewState(storage)

  assert.equal(stored.issueLines, true)
  assert.equal(stored.issuePinned, 8)
})

test('a non-boolean lines flag and a non-positive pin fall back to off', async () => {
  const storage = fakeStorage({
    'view.issueLines': 'yes',
    'view.issuePinned': -3
  })

  const stored = await loadStoredViewState(storage)

  assert.equal(stored.issueLines, false)
  assert.equal(stored.issuePinned, null)
})

test('saving the lines toggle and the pin writes one key each, clearing with null', async () => {
  const storage = fakeStorage()

  await saveIssueLines(storage, true)
  await saveIssuePinned(storage, 8)
  assert.deepEqual(storage.writes, ['view.issueLines', 'view.issuePinned'])
  assert.equal(storage.data['view.issueLines'], true)
  assert.equal(storage.data['view.issuePinned'], 8)

  await saveIssuePinned(storage, null)
  assert.equal(storage.data['view.issuePinned'], null)
})

test('setIssueLines toggles only the lines flag', () => {
  const start = initialState(sampleModel())

  const next = setIssueLines(start, true)

  assert.equal(next.issueLines, true)
  assert.equal(next.issuePinned, start.issuePinned)
  assert.equal(next.view, start.view)
  assert.deepEqual(next.layouts, start.layouts)
  assert.equal(setIssueLines(next, true), next)
})

test('setIssuePinned pins one row and null clears it', () => {
  const start = initialState(sampleModel())

  const pinned = setIssuePinned(start, 2)
  assert.equal(pinned.issuePinned, 2)
  assert.equal(pinned.issueLines, start.issueLines)
  assert.equal(setIssuePinned(pinned, null).issuePinned, null)
})

test('turning relation lines off clears the pinned row', () => {
  const on = setIssueLines(initialState(sampleModel()), true)
  const pinned = setIssuePinned(on, 2)

  const off = setIssueLines(pinned, false)

  assert.equal(off.issueLines, false)
  assert.equal(off.issuePinned, null)
})

// --- Dependency rail (C): wide-only global blocking overview ---

test('the dependency rail starts off, independently of the relation lines', () => {
  const state = initialState(sampleModel())

  assert.equal(state.issueRail, false)
  assert.equal(state.issueLines, false)
})

test('the rail toggle is restored from its own storage key', async () => {
  const storage = fakeStorage({ 'view.issueRail': true })

  const stored = await loadStoredViewState(storage)

  assert.equal(stored.issueRail, true)
})

test('a non-boolean rail flag falls back to off', async () => {
  const storage = fakeStorage({ 'view.issueRail': 'on' })

  const stored = await loadStoredViewState(storage)

  assert.equal(stored.issueRail, false)
})

test('saving the rail toggle writes one key and leaves the lines and pin alone', async () => {
  const storage = fakeStorage()

  await saveIssueRail(storage, true)

  assert.deepEqual(storage.writes, ['view.issueRail'])
  assert.equal(storage.data['view.issueRail'], true)
  assert.equal(storage.data['view.issueLines'], undefined)
})

test('setIssueRail toggles only the rail flag', () => {
  const start = initialState(sampleModel())
  const withLines = setIssueLines(start, true)
  const pinned = setIssuePinned(withLines, 2)

  const on = setIssueRail(pinned, true)
  assert.equal(on.issueRail, true)
  assert.equal(on.issueLines, true)
  assert.equal(on.issuePinned, 2)
  assert.equal(setIssueRail(on, true), on)

  const off = setIssueRail(on, false)
  assert.equal(off.issueRail, false)
  // The rail is a separate overview; switching it off must not drop the B pin.
  assert.equal(off.issuePinned, 2)
})
