import { assert, test } from 'orca/testing'
import {
  buildIssueGraph,
  type IssueGroupMeta,
  type StandardIssueInput
} from '../src/worker/issue-graph.ts'
import { placeholderModel } from '../src/worker/model.ts'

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

test('buildIssueGraph groups by epic parent, flattens DFS through hidden parents, and builds waves/focus/edges', () => {
  const result = buildIssueGraph({
    issues: [
      issue(100, { title: 'Epic 100', state: 'closed', subIssues: [101, 102] }),
      issue(101, { parent: 100, blocking: [102] }),
      issue(102, { parent: 100, blockedBy: [101] }),
      issue(200, { title: 'Orphan 200', relatesTo: [101] })
    ],
    includeClosed: false
  })

  assert.deepEqual(result.counts, { openIssues: 3, hiddenIssues: 1 })
  assert.deepEqual(result.issues.map((i) => i.number), [101, 102, 200])
  assert.deepEqual(result.issueGroups, [
    { key: 'epic:100', title: 'Epic 100', kind: 'epic', issueNumbers: [101, 102] },
    { key: 'orphan', title: '未归入 epic', kind: 'orphan', issueNumbers: [200] }
  ])
  assert.deepEqual(result.issueWaveGroups, [
    {
      key: 'epic:100',
      title: 'Epic 100',
      kind: 'epic',
      waves: [
        { index: 1, issueNumbers: [101] },
        { index: 2, issueNumbers: [102] }
      ]
    },
    {
      key: 'orphan',
      title: '未归入 epic',
      kind: 'orphan',
      waves: [{ index: 1, issueNumbers: [200] }]
    }
  ])
  assert.deepEqual(result.issueFocus['101'], {
    focus: 101,
    upstream: [100],
    downstream: [102],
    tail: []
  })
  assert.deepEqual(result.edges, [
    { from: 101, to: 102, kind: 'blocks', strength: 'hard' },
    { from: 101, to: 200, kind: 'relates', strength: 'soft' }
  ])
})

test('buildIssueGraph supports explicit feature groups with docPath/docLabel and displayId/localPath passthrough', () => {
  const groups = new Map<string, IssueGroupMeta>([
    [
      'feature:auth',
      {
        key: 'feature:auth',
        title: 'auth',
        kind: 'epic',
        order: 1,
        docPath: '/repo/.scratch/auth/spec.md',
        docLabel: 'spec.md'
      }
    ],
    [
      'feature:board',
      {
        key: 'feature:board',
        title: 'board',
        kind: 'epic',
        order: 2,
        docPath: '/repo/.scratch/board/map.md',
        docLabel: 'map.md'
      }
    ]
  ])

  const result = buildIssueGraph({
    issues: [
      issue(1, {
        displayId: '#01',
        localPath: '/repo/.scratch/auth/issues/01-login.md',
        groupKey: 'feature:auth',
        blocking: [2]
      }),
      issue(2, {
        displayId: '#02',
        localPath: '/repo/.scratch/auth/issues/02-session.md',
        groupKey: 'feature:auth',
        blockedBy: [1]
      }),
      issue(3, {
        displayId: '#01',
        localPath: '/repo/.scratch/board/issues/01-layout.md',
        groupKey: 'feature:board',
        blockedBy: [2]
      })
    ],
    includeClosed: false,
    groups
  })

  // groupKey is internal to the seam and must not leak onto IssueNode.
  assert.equal('groupKey' in result.issues[0], false)
  assert.equal(result.issues[0].displayId, '#01')
  assert.equal(result.issues[0].localPath, '/repo/.scratch/auth/issues/01-login.md')

  assert.deepEqual(result.issueGroups, [
    {
      key: 'feature:auth',
      title: 'auth',
      kind: 'epic',
      issueNumbers: [1, 2],
      docPath: '/repo/.scratch/auth/spec.md',
      docLabel: 'spec.md'
    },
    {
      key: 'feature:board',
      title: 'board',
      kind: 'epic',
      issueNumbers: [3],
      docPath: '/repo/.scratch/board/map.md',
      docLabel: 'map.md'
    }
  ])

  // Every work item in an explicit feature group participates in waves (none dropped as epic heading).
  assert.deepEqual(result.issueWaveGroups, [
    {
      key: 'feature:auth',
      title: 'auth',
      kind: 'epic',
      docPath: '/repo/.scratch/auth/spec.md',
      docLabel: 'spec.md',
      waves: [
        { index: 1, issueNumbers: [1] },
        { index: 2, issueNumbers: [2] }
      ]
    },
    {
      key: 'feature:board',
      title: 'board',
      kind: 'epic',
      docPath: '/repo/.scratch/board/map.md',
      docLabel: 'map.md',
      waves: [{ index: 3, issueNumbers: [3] }]
    }
  ])
})

test('buildIssueGraph respects closedBlockerNumbers and totalIssues overrides', () => {
  const result = buildIssueGraph({
    issues: [issue(10, { blockedBy: [5] })],
    includeClosed: false,
    totalIssues: 4,
    closedBlockerNumbers: new Set([5])
  })

  assert.deepEqual(result.counts, { openIssues: 1, hiddenIssues: 3 })
  assert.deepEqual(result.issueWaveGroups[0]?.waves, [{ index: 1, issueNumbers: [10] }])
})

test('buildIssueGraph preserves empty explicit groups that have no visible issues', () => {
  const groups = new Map<string, IssueGroupMeta>([
    [
      'feature:empty-spec',
      {
        key: 'feature:empty-spec',
        title: 'empty-spec',
        kind: 'epic',
        order: 0,
        docPath: '.scratch/empty-spec/spec.md',
        docLabel: 'spec.md'
      }
    ]
  ])

  const result = buildIssueGraph({
    issues: [],
    includeClosed: false,
    groups
  })

  assert.deepEqual(result.issueGroups, [
    {
      key: 'feature:empty-spec',
      title: 'empty-spec',
      kind: 'epic',
      issueNumbers: [],
      docPath: '.scratch/empty-spec/spec.md',
      docLabel: 'spec.md'
    }
  ])
  assert.deepEqual(result.issueWaveGroups, [])
})

test('placeholderModel defaults source to github and accepts local', () => {
  const gh = placeholderModel({ owner: 'a', name: 'b', url: 'https://github.com/a/b' })
  assert.equal(gh.source, 'github')

  const local = placeholderModel({ owner: 'local', name: 'repo', url: '' }, false, 'local')
  assert.equal(local.source, 'local')
})
