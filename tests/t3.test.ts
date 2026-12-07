import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as main from '../src/worker/main.ts'
import type { BoardModel, IssueNode, RelationEdge } from '../src/worker/model.ts'

const REPO = 'acme/widgets'

const dirs: string[] = []
const restores: (() => void)[] = []

type FetchCall = { operationName: string; variables: Record<string, unknown> }

type FetchAnswer = {
  status?: number
  headers?: Record<string, string>
  body?: unknown
}

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'ghboard-t3-'))
  dirs.push(dir)
  return dir
}

function git(cwd: string, ...args: string[]): void {
  execFileSync('git', args, { cwd, stdio: 'pipe' })
}

function workspace(): { id: string; path: string } {
  const path = tempDir()
  git(path, 'init', '-q')
  git(path, 'remote', 'add', 'origin', `https://github.com/${REPO}.git`)
  return { id: 'w1', path }
}

function hostFor(target: { id: string; path: string }) {
  const host = mockHost({ settings: { githubToken: 'test-token' } })
  host.respond('workspace.readContext', {
    workspaceId: target.id,
    branch: 'main',
    displayName: 'widgets',
    terminals: []
  })
  host.respond('workspace.list', {
    workspaces: [
      {
        id: target.id,
        kind: 'worktree',
        name: 'widgets',
        path: target.path,
        branch: 'main',
        hostId: 'local'
      }
    ],
    truncated: false
  })
  return host
}

function connection(
  nodes: unknown[],
  pageInfo: { hasNextPage: boolean; endCursor: string | null } = {
    hasNextPage: false,
    endCursor: null
  }
) {
  return { pageInfo, nodes }
}

/** Answers both board operations from one fixture; each call gets the full repository. */
function stubFetch(data: { issues?: unknown[]; prs?: unknown[] }): FetchCall[] {
  const original = globalThis.fetch
  const calls: FetchCall[] = []
  globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as {
      operationName?: string
      variables?: Record<string, unknown>
    }
    calls.push({ operationName: String(body.operationName ?? ''), variables: body.variables ?? {} })
    const answer: FetchAnswer = {
      body: {
        data: {
          repository: {
            issues: connection(data.issues ?? []),
            pullRequests: connection(data.prs ?? [])
          }
        }
      }
    }
    return new Response(JSON.stringify(answer.body), {
      status: answer.status ?? 200,
      headers: { 'content-type': 'application/json' }
    })
  }) as typeof fetch
  restores.push(() => {
    globalThis.fetch = original
  })
  return calls
}

function ref(number: number, repo = REPO): { number: number; repository: { nameWithOwner: string } } {
  return { number, repository: { nameWithOwner: repo } }
}

function issueNode(
  number: number,
  title: string,
  state: 'OPEN' | 'CLOSED' = 'OPEN',
  extra: Record<string, unknown> = {}
): Record<string, unknown> {
  return {
    number,
    title,
    url: `https://github.com/${REPO}/issues/${number}`,
    state,
    stateReason: null,
    updatedAt: '2026-12-01T10:00:00Z',
    assignees: { nodes: [{ login: 'alice', name: 'Alice' }] },
    labels: { nodes: [{ name: 'bug', color: 'd73a4a' }] },
    parent: null,
    subIssues: { nodes: [] },
    blockedBy: { nodes: [] },
    blocking: { nodes: [] },
    duplicateOf: null,
    relatesTo: { nodes: [] },
    closedByPullRequestsReferences: { nodes: [] },
    issueType: null,
    ...extra
  }
}

function prNode(
  number: number,
  title: string,
  state: 'OPEN' | 'CLOSED' | 'MERGED' = 'OPEN',
  extra: Record<string, unknown> = {}
): Record<string, unknown> {
  return {
    number,
    title,
    url: `https://github.com/${REPO}/pull/${number}`,
    state,
    isDraft: false,
    reviewDecision: null,
    updatedAt: '2026-12-02T09:30:00Z',
    author: { login: 'bob', name: 'Bob' },
    baseRefName: 'main',
    headRefName: `feature-${number}`,
    closingIssuesReferences: { nodes: [] },
    ...extra
  }
}

async function board(
  data: { issues?: unknown[]; prs?: unknown[] },
  input: { includeClosed?: boolean } = {}
): Promise<BoardModel> {
  stubFetch(data)
  const worker = await mountWorker(main, { host: hostFor(workspace()) })
  const result = await worker.request('board.get', input)
  assert.equal(result.ok, true)
  if (!result.ok) throw new Error(result.error.message)
  return result.model
}

function issueOf(model: BoardModel, number: number): IssueNode {
  const found = model.issues.find((issue) => issue.number === number)
  assert.ok(found, `issue #${number} not found`)
  return found as IssueNode
}

function edgeOf(model: BoardModel, edge: Partial<RelationEdge>): RelationEdge | undefined {
  return model.edges.find((candidate) =>
    (Object.keys(edge) as (keyof RelationEdge)[]).every((key) => candidate[key] === edge[key])
  )
}

afterEach(() => {
  for (const restore of restores.splice(0)) restore()
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

// --- grouping and ordering ---

test('multi-level issues group under the topmost parent, orphans go last', async () => {
  const model = await board({
    issues: [
      issueNode(100, 'Epic', 'OPEN', {
        subIssues: { nodes: [ref(102), ref(101)] }
      }),
      issueNode(101, 'Middle', 'OPEN', {
        parent: ref(100),
        subIssues: { nodes: [ref(103)] }
      }),
      issueNode(102, 'First child', 'OPEN', { parent: ref(100) }),
      issueNode(103, 'Grandchild', 'OPEN', { parent: ref(101) }),
      // Point at 100 but are missing from subIssues.nodes; appended in number order.
      issueNode(104, 'Unlisted child', 'OPEN', { parent: ref(100) }),
      issueNode(99, 'Earlier unlisted child', 'OPEN', { parent: ref(100) }),
      // Parent issues without a parent of their own form the orphan forest.
      issueNode(110, 'Loose root', 'OPEN'),
      issueNode(111, 'Another loose root', 'OPEN')
    ]
  })

  assert.deepEqual(
    model.issueGroups.map((group) => ({ key: group.key, kind: group.kind, order: group.issueNumbers })),
    [
      { key: 'epic:100', kind: 'epic', order: [100, 102, 101, 103, 99, 104] },
      { key: 'orphan', kind: 'orphan', order: [110, 111] }
    ]
  )
  assert.equal(model.issueGroups[0].title, 'Epic')
  assert.equal(issueOf(model, 101).parent, 100)
  assert.deepEqual(issueOf(model, 100).subIssues, [102, 101])
  assert.deepEqual(issueOf(model, 102).subIssues, [])
})

test('an epic that is filtered out still owns its visible children', async () => {
  const model = await board({
    issues: [
      issueNode(100, 'Closed epic', 'CLOSED', {
        subIssues: { nodes: [ref(101)] }
      }),
      issueNode(101, 'Open child', 'OPEN', { parent: ref(100) })
    ]
  })

  assert.deepEqual(model.issues.map((issue) => issue.number), [101])
  assert.deepEqual(model.issueGroups, [
    { key: 'epic:100', title: 'Closed epic', kind: 'epic', issueNumbers: [101] }
  ])
})

// --- relations ---

test('blocking edges point from the blocker to the blocked issue', async () => {
  const model = await board({
    issues: [
      issueNode(101, 'Blocker', 'OPEN', { blocking: { nodes: [ref(102)] } }),
      issueNode(102, 'Blocked', 'OPEN', {
        parent: ref(100),
        blockedBy: { nodes: [ref(101)] }
      }),
      issueNode(100, 'Epic', 'OPEN', { subIssues: { nodes: [ref(102)] } })
    ]
  })

  assert.deepEqual(issueOf(model, 101).blocking, [102])
  assert.deepEqual(issueOf(model, 102).blockedBy, [101])
  assert.deepEqual(edgeOf(model, { from: 101, to: 102, kind: 'blocks', strength: 'hard' }), {
    from: 101,
    to: 102,
    kind: 'blocks',
    strength: 'hard'
  })
  assert.equal(edgeOf(model, { from: 102, to: 101 }), undefined)
  // The same relation declared on both sides is still one edge.
  assert.equal(model.edges.filter((edge) => edge.kind === 'blocks').length, 1)
})

test('duplicate and related edges are soft', async () => {
  const model = await board({
    issues: [
      issueNode(100, 'Epic', 'OPEN'),
      issueNode(101, 'Duplicate', 'OPEN', { duplicateOf: ref(100) }),
      issueNode(102, 'Related one', 'OPEN', { relatesTo: { nodes: [ref(103)] } }),
      issueNode(103, 'Related two', 'OPEN', { relatesTo: { nodes: [ref(102)] } })
    ]
  })

  assert.deepEqual(edgeOf(model, { from: 101, to: 100, kind: 'duplicate', strength: 'soft' }), {
    from: 101,
    to: 100,
    kind: 'duplicate',
    strength: 'soft'
  })
  assert.deepEqual(edgeOf(model, { from: 102, to: 103, kind: 'relates', strength: 'soft' }), {
    from: 102,
    to: 103,
    kind: 'relates',
    strength: 'soft'
  })
  assert.equal(edgeOf(model, { from: 103, to: 102 }), undefined)
  assert.equal(model.edges.filter((edge) => edge.kind === 'relates').length, 1)
  assert.equal(model.edges.every((edge) => edge.strength === 'soft'), true)
  assert.deepEqual(issueOf(model, 101).duplicateOf, 100)
  assert.deepEqual(issueOf(model, 102).relatesTo, [103])
})

test('parent edges run from parent to child and only for visible rows', async () => {
  const model = await board({
    issues: [
      issueNode(100, 'Parent', 'OPEN', { subIssues: { nodes: [ref(101)] } }),
      issueNode(101, 'Child', 'OPEN', { parent: ref(100) }),
      issueNode(102, 'Hidden parent', 'CLOSED', { subIssues: { nodes: [ref(103)] } }),
      issueNode(103, 'Visible child of hidden', 'OPEN', { parent: ref(102) })
    ]
  })

  assert.deepEqual(edgeOf(model, { from: 100, to: 101, kind: 'parent', strength: 'hard' }), {
    from: 100,
    to: 101,
    kind: 'parent',
    strength: 'hard'
  })
  assert.equal(edgeOf(model, { from: 102, to: 103 }), undefined)
})

test('cross-repository references become chips and never edges', async () => {
  const model = await board({
    issues: [
      issueNode(101, 'Here', 'OPEN', {
        parent: ref(9, 'other/core'),
        blockedBy: { nodes: [ref(5, 'other/core')] },
        blocking: { nodes: [ref(6, 'other/more')] },
        relatesTo: { nodes: [ref(7, 'other/core')] },
        duplicateOf: ref(8, 'other/core'),
        closedByPullRequestsReferences: { nodes: [{ number: 30, state: 'OPEN', repository: { nameWithOwner: 'other/core' } }] }
      })
    ]
  })

  const issue = issueOf(model, 101)
  assert.equal(issue.parent, null)
  assert.deepEqual(issue.blockedBy, [])
  assert.deepEqual(issue.blocking, [])
  assert.deepEqual(issue.relatesTo, [])
  assert.equal(issue.duplicateOf, null)
  assert.deepEqual(issue.closedByPrs, [])
  assert.deepEqual(issue.crossRepoRefs, [
    'other/core#9',
    'other/core#5',
    'other/more#6',
    'other/core#8',
    'other/core#7',
    'other/core#30'
  ])
  assert.deepEqual(model.edges, [])
  assert.deepEqual(model.issueGroups, [
    { key: 'orphan', title: '未归入 epic', kind: 'orphan', issueNumbers: [101] }
  ])
})

// --- work state ---

test('issue work state follows the linked open pull requests', async () => {
  const model = await board(
    {
      issues: [
        issueNode(1, 'Nothing linked'),
        issueNode(2, 'PR in progress'),
        issueNode(3, 'PR waiting for review'),
        issueNode(4, 'Already closed', 'CLOSED'),
        issueNode(5, 'Only finished PRs'),
        issueNode(6, 'Draft PR'),
        issueNode(7, 'Changes requested'),
        issueNode(8, 'Two PRs, one waiting')
      ],
      prs: [
        prNode(10, 'Plain open', 'OPEN', {
          closingIssuesReferences: { nodes: [ref(2)] }
        }),
        prNode(11, 'Waiting review', 'OPEN', {
          reviewDecision: 'REVIEW_REQUIRED',
          closingIssuesReferences: { nodes: [ref(3)] }
        }),
        prNode(12, 'Merged', 'MERGED', { closingIssuesReferences: { nodes: [ref(5)] } }),
        prNode(13, 'Closed', 'CLOSED', { closingIssuesReferences: { nodes: [ref(5)] } }),
        prNode(14, 'Draft', 'OPEN', {
          isDraft: true,
          closingIssuesReferences: { nodes: [ref(6)] }
        }),
        prNode(15, 'Changes requested', 'OPEN', {
          reviewDecision: 'CHANGES_REQUESTED',
          closingIssuesReferences: { nodes: [ref(7)] }
        }),
        prNode(16, 'One of two', 'OPEN', { closingIssuesReferences: { nodes: [ref(8)] } }),
        prNode(17, 'Two of two', 'OPEN', {
          reviewDecision: 'REVIEW_REQUIRED',
          closingIssuesReferences: { nodes: [ref(8)] }
        })
      ]
    },
    { includeClosed: true }
  )

  assert.equal(issueOf(model, 1).workState, 'todo')
  assert.equal(issueOf(model, 2).workState, 'in_progress')
  assert.equal(issueOf(model, 3).workState, 'in_review')
  assert.equal(issueOf(model, 4).workState, 'closed')
  assert.equal(issueOf(model, 5).workState, 'todo')
  assert.equal(issueOf(model, 6).workState, 'in_progress')
  assert.equal(issueOf(model, 7).workState, 'in_progress')
  assert.equal(issueOf(model, 8).workState, 'in_review')
})

test('closed pull requests do not push an open issue into progress', async () => {
  const model = await board({
    issues: [issueNode(1, 'Open')],
    prs: [
      prNode(10, 'Merged', 'MERGED', {
        closingIssuesReferences: { nodes: [ref(1)] }
      })
    ]
  })

  assert.equal(issueOf(model, 1).workState, 'todo')
})

// --- tail links ---

test('the tail PR chips come from closing references, including several PRs', async () => {
  const model = await board({
    issues: [
      issueNode(1, 'Two PRs', 'OPEN', {
        closedByPullRequestsReferences: {
          nodes: [
            { number: 20, state: 'OPEN', repository: { nameWithOwner: REPO } },
            { number: 21, state: 'OPEN', repository: { nameWithOwner: REPO } }
          ]
        }
      }),
      issueNode(2, 'Cross repo PR', 'OPEN', {
        closedByPullRequestsReferences: {
          nodes: [{ number: 30, state: 'OPEN', repository: { nameWithOwner: 'other/core' } }]
        }
      })
    ],
    prs: [
      prNode(20, 'First', 'OPEN', { closingIssuesReferences: { nodes: [ref(1)] } }),
      prNode(21, 'Second', 'OPEN', {
        reviewDecision: 'REVIEW_REQUIRED',
        closingIssuesReferences: { nodes: [ref(1)] }
      })
    ]
  })

  assert.deepEqual(issueOf(model, 1).closedByPrs, [20, 21])
  assert.equal(issueOf(model, 1).workState, 'in_review')
  assert.deepEqual(issueOf(model, 2).closedByPrs, [])
  assert.deepEqual(issueOf(model, 2).crossRepoRefs, ['other/core#30'])
})

// --- progress ---

test('sub-issue progress counts closed children even while they are hidden', async () => {
  const model = await board({
    issues: [
      issueNode(100, 'Epic', 'OPEN', {
        subIssues: { nodes: [ref(101), ref(102), ref(103)] },
        subIssuesSummary: { total: 3, completed: 1 }
      }),
      issueNode(101, 'Open child', 'OPEN', { parent: ref(100) }),
      issueNode(102, 'Open child two', 'OPEN', { parent: ref(100) }),
      issueNode(103, 'Closed child', 'CLOSED', { parent: ref(100) })
    ]
  })

  assert.deepEqual(issueOf(model, 100).subIssueProgress, { done: 1, total: 3 })
  assert.equal(issueOf(model, 101).subIssueProgress, undefined)
})

test('sub-issue progress falls back to the fetched descendants', async () => {
  const model = await board(
    {
      issues: [
        issueNode(100, 'Parent', 'OPEN', {
          subIssues: { nodes: [ref(101), ref(102)] }
        }),
        issueNode(101, 'Done child', 'CLOSED', { parent: ref(100) }),
        issueNode(102, 'Open child', 'OPEN', { parent: ref(100) })
      ]
    },
    { includeClosed: true }
  )

  assert.deepEqual(issueOf(model, 100).subIssueProgress, { done: 1, total: 2 })
})

// --- closed filtering ---

test('includeClosed adds closed children back in sub-issue order', async () => {
  const data = {
    issues: [
      issueNode(100, 'Epic', 'OPEN', {
        subIssues: { nodes: [ref(103), ref(101), ref(102)] },
        subIssuesSummary: { total: 3, completed: 1 }
      }),
      issueNode(101, 'Open one', 'OPEN', { parent: ref(100) }),
      issueNode(102, 'Open two', 'OPEN', { parent: ref(100) }),
      issueNode(103, 'Closed child', 'CLOSED', { parent: ref(100) })
    ]
  }

  const hidden = await board(data)
  assert.deepEqual(hidden.issues.map((issue) => issue.number), [100, 101, 102])
  assert.deepEqual(hidden.issueGroups[0].issueNumbers, [100, 101, 102])
  assert.deepEqual(hidden.counts, {
    openIssues: 3,
    openPrs: 0,
    hiddenIssues: 1,
    hiddenPrs: 0
  })

  const shown = await board(data, { includeClosed: true })
  assert.deepEqual(shown.issues.map((issue) => issue.number), [100, 101, 102, 103])
  assert.deepEqual(shown.issueGroups[0].issueNumbers, [100, 103, 101, 102])
  assert.equal(issueOf(shown, 103).workState, 'closed')
  assert.deepEqual(shown.counts, {
    openIssues: 3,
    openPrs: 0,
    hiddenIssues: 0,
    hiddenPrs: 0
  })
})

test('same-repository references fill the node arrays and dedupe repeated chips', async () => {
  const model = await board({
    issues: [
      issueNode(100, 'Epic', 'OPEN'),
      issueNode(101, 'Linked', 'OPEN', {
        parent: ref(100),
        blockedBy: { nodes: [ref(100), ref(100)] },
        relatesTo: { nodes: [ref(100)] },
        closedByPullRequestsReferences: {
          nodes: [
            { number: 20, state: 'OPEN', repository: { nameWithOwner: REPO } },
            { number: 20, state: 'OPEN', repository: { nameWithOwner: REPO } },
            { number: 21, state: 'MERGED', repository: { nameWithOwner: REPO } }
          ]
        }
      })
    ]
  })

  const issue = issueOf(model, 101)
  assert.deepEqual(issue.blockedBy, [100])
  assert.deepEqual(issue.relatesTo, [100])
  assert.deepEqual(issue.closedByPrs, [20, 21])
  assert.deepEqual(issue.crossRepoRefs, [])
})
