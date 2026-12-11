import { assert, test } from 'orca/testing'
import { placeholderModel, type BoardModel, type IssueNode } from '../src/worker/model.ts'
import {
  ALL_FEATURES_KEY,
  extractFeatureOptions,
  filterBoardByFeature,
  resolveFeatureFilter
} from '../src/ui/feature-filter.ts'
import { normalizeIssueFocus } from '../src/ui/issue-focus.ts'

function makeIssue(number: number, overrides: Partial<IssueNode> = {}): IssueNode {
  return {
    kind: 'issue',
    number,
    displayId: `#0${number}`,
    localPath: `.scratch/feat/issues/0${number}-task.md`,
    title: `Task ${number}`,
    url: '',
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
    updatedAt: `2026-12-10T00:0${number}:00Z`,
    ...overrides
  }
}

function makeLocalMultiFeatureModel(): BoardModel {
  const base = placeholderModel({ owner: 'local', name: 'my-app', url: '' }, false, 'local')
  return {
    ...base,
    issues: [
      makeIssue(1, { displayId: '#01', localPath: '.scratch/auth/issues/01-login.md', title: 'Login', blocking: [2] }),
      makeIssue(2, { displayId: '#02', localPath: '.scratch/auth/issues/02-session.md', title: 'Session', blockedBy: [1] }),
      makeIssue(3, { displayId: '#01', localPath: '.scratch/billing/issues/01-invoice.md', title: 'Invoice', state: 'closed', workState: 'closed' })
    ],
    issueGroups: [
      { key: 'feature:auth', title: 'auth', kind: 'epic', issueNumbers: [1, 2], docPath: '.scratch/auth/spec.md', docLabel: 'spec.md' },
      { key: 'feature:billing', title: 'billing', kind: 'epic', issueNumbers: [3] }
    ],
    issueWaveGroups: [
      {
        key: 'feature:auth',
        title: 'auth',
        kind: 'epic',
        docPath: '.scratch/auth/spec.md',
        docLabel: 'spec.md',
        waves: [
          { index: 1, issueNumbers: [1] },
          { index: 2, issueNumbers: [2] }
        ]
      },
      {
        key: 'feature:billing',
        title: 'billing',
        kind: 'epic',
        waves: [{ index: 1, issueNumbers: [3] }]
      }
    ],
    edges: [{ from: 1, to: 2, kind: 'blocks', strength: 'hard' }],
    issueFocus: {
      '1': { focus: 1, upstream: [], downstream: [2], tail: [] },
      '2': { focus: 2, upstream: [1], downstream: [], tail: [] },
      '3': { focus: 3, upstream: [], downstream: [], tail: [] }
    },
    counts: { openIssues: 2, openPrs: 0, hiddenIssues: 1, hiddenPrs: 0 },
    empty: false
  }
}

test('extractFeatureOptions returns empty for github models and prepends 全部目录 for local models', () => {
  const ghModel = placeholderModel({ owner: 'acme', name: 'widgets', url: 'https://github.com/acme/widgets' }, false, 'github')
  ghModel.issueGroups = [{ key: 'epic:1', title: 'Epic 1', kind: 'epic', issueNumbers: [1] }]
  assert.deepEqual(extractFeatureOptions(ghModel), [])

  const emptyLocal = placeholderModel({ owner: 'local', name: 'my-app', url: '' }, false, 'local')
  assert.deepEqual(extractFeatureOptions(emptyLocal), [])

  const localModel = makeLocalMultiFeatureModel()
  assert.deepEqual(extractFeatureOptions(localModel), [
    { key: ALL_FEATURES_KEY, title: '全部目录' },
    { key: 'feature:auth', title: 'auth' },
    { key: 'feature:billing', title: 'billing' }
  ])
})

test('resolveFeatureFilter keeps valid selection and resets on github switch or missing feature', () => {
  const localModel = makeLocalMultiFeatureModel()
  assert.equal(resolveFeatureFilter(localModel, 'feature:auth'), 'feature:auth')
  assert.equal(resolveFeatureFilter(localModel, ALL_FEATURES_KEY), ALL_FEATURES_KEY)
  assert.equal(resolveFeatureFilter(localModel, ''), ALL_FEATURES_KEY)
  assert.equal(resolveFeatureFilter(localModel, 'feature:removed'), ALL_FEATURES_KEY)
  assert.equal(resolveFeatureFilter(null, 'feature:auth'), ALL_FEATURES_KEY)

  const ghModel = placeholderModel({ owner: 'acme', name: 'widgets', url: 'https://github.com/acme/widgets' }, false, 'github')
  ghModel.issueGroups = [{ key: 'feature:auth', title: 'auth', kind: 'epic', issueNumbers: [1] }]
  assert.equal(resolveFeatureFilter(ghModel, 'feature:auth'), ALL_FEATURES_KEY)
})

test('filterBoardByFeature returns model unchanged for github mode, all, or unknown key', () => {
  const localModel = makeLocalMultiFeatureModel()
  assert.equal(filterBoardByFeature(localModel, ALL_FEATURES_KEY), localModel)
  assert.equal(filterBoardByFeature(localModel, ''), localModel)
  assert.equal(filterBoardByFeature(localModel, 'feature:missing'), localModel)

  const ghModel = placeholderModel({ owner: 'acme', name: 'widgets', url: 'https://github.com/acme/widgets' }, false, 'github')
  assert.equal(filterBoardByFeature(ghModel, 'feature:auth'), ghModel)
})

test('filterBoardByFeature narrows issues, groups, waves, edges, focus, and counts to one feature', () => {
  const localModel = makeLocalMultiFeatureModel()

  const authBoard = filterBoardByFeature(localModel, 'feature:auth')
  assert.deepEqual(authBoard.issues.map((i) => i.number), [1, 2])
  assert.deepEqual(authBoard.issueGroups.map((g) => g.key), ['feature:auth'])
  assert.deepEqual(authBoard.issueWaveGroups?.map((g) => g.key), ['feature:auth'])
  assert.deepEqual(authBoard.edges, [{ from: 1, to: 2, kind: 'blocks', strength: 'hard' }])
  assert.deepEqual(Object.keys(authBoard.issueFocus), ['1', '2'])
  assert.deepEqual(authBoard.counts, { openIssues: 2, openPrs: 0, hiddenIssues: 0, hiddenPrs: 0 })
  assert.equal(authBoard.empty, false)

  // Focus fallback when previously focused issue (#3 in billing) is outside the selected feature
  const fallbackFocus = normalizeIssueFocus(authBoard, { focus: 3, history: [3] })
  assert.equal(fallbackFocus.focus, 2)
  assert.deepEqual(fallbackFocus.history, [2])

  const billingBoard = filterBoardByFeature(localModel, 'feature:billing')
  assert.deepEqual(billingBoard.issues.map((i) => i.number), [3])
  assert.deepEqual(billingBoard.issueGroups.map((g) => g.key), ['feature:billing'])
  assert.deepEqual(billingBoard.issueWaveGroups?.map((g) => g.key), ['feature:billing'])
  assert.deepEqual(billingBoard.edges, [])
  assert.deepEqual(Object.keys(billingBoard.issueFocus), ['3'])
  assert.deepEqual(billingBoard.counts, { openIssues: 0, openPrs: 0, hiddenIssues: 0, hiddenPrs: 0 })
  assert.equal(billingBoard.empty, false)
})

test('filterBoardByFeature preserves doc-only feature group with empty=false', () => {
  const localModel = makeLocalMultiFeatureModel()
  localModel.issueGroups.push({
    key: 'feature:wayfinder',
    title: 'wayfinder',
    kind: 'epic',
    issueNumbers: [],
    docPath: '.scratch/wayfinder/map.md',
    docLabel: 'map.md'
  })
  localModel.issueWaveGroups?.push({
    key: 'feature:wayfinder',
    title: 'wayfinder',
    kind: 'epic',
    waves: [],
    docPath: '.scratch/wayfinder/map.md',
    docLabel: 'map.md'
  })

  const filtered = filterBoardByFeature(localModel, 'feature:wayfinder')
  assert.equal(filtered.issues.length, 0)
  assert.equal(filtered.issueGroups.length, 1)
  assert.equal(filtered.issueGroups[0]?.docLabel, 'map.md')
  assert.equal(filtered.empty, false)
})
