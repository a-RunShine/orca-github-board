import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as main from '../src/worker/main.ts'
import type { BoardModel, IssueNode, IssueWaveGroup } from '../src/worker/model.ts'

const REPO = 'acme/widgets'

const dirs: string[] = []
const restores: (() => void)[] = []

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'ghboard-t14-'))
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

function connection(nodes: unknown[]) {
  return { pageInfo: { hasNextPage: false, endCursor: null }, nodes }
}

/** Answers both board operations from one fixture; each call gets the full repository. */
function stubFetch(data: { issues?: unknown[]; prs?: unknown[] }): void {
  const original = globalThis.fetch
  globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    const body = {
      data: {
        repository: {
          issues: connection(data.issues ?? []),
          pullRequests: connection(data.prs ?? [])
        }
      }
    }
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'content-type': 'application/json' }
    })
  }) as typeof fetch
  restores.push(() => {
    globalThis.fetch = original
  })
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

function groupsOf(model: BoardModel): IssueWaveGroup[] {
  assert.ok(model.issueWaveGroups, 'issueWaveGroups is missing')
  return model.issueWaveGroups as IssueWaveGroup[]
}

afterEach(() => {
  for (const restore of restores.splice(0)) restore()
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

test('board.get layers visible issues into global waves grouped by epic', async () => {
  const model = await board({
    issues: [
      issueNode(100, 'Epic A', 'OPEN', {
        subIssues: { nodes: [ref(101), ref(102), ref(103)] }
      }),
      issueNode(101, 'A first', 'OPEN', { parent: ref(100) }),
      issueNode(102, 'A second', 'OPEN', {
        parent: ref(100),
        blockedBy: { nodes: [ref(101)] }
      }),
      issueNode(103, 'A third', 'OPEN', {
        parent: ref(100),
        blockedBy: { nodes: [ref(102)] }
      }),
      issueNode(200, 'Epic B', 'OPEN', { subIssues: { nodes: [ref(201)] } }),
      // Cross-epic: a child of B waits on a child of A.
      issueNode(201, 'B first', 'OPEN', {
        parent: ref(200),
        blockedBy: { nodes: [ref(102)] }
      }),
      issueNode(300, 'Loose root', 'OPEN'),
      issueNode(301, 'Loose child', 'OPEN', { blockedBy: { nodes: [ref(300)] } })
    ]
  })

  assert.deepEqual(
    groupsOf(model).map((group) => ({ key: group.key, title: group.title, kind: group.kind })),
    [
      { key: 'epic:100', title: 'Epic A', kind: 'epic' },
      { key: 'epic:200', title: 'Epic B', kind: 'epic' },
      { key: 'orphan', title: '未归入 epic', kind: 'orphan' }
    ]
  )
  // The epic roots #100 and #200 head their blocks; they take no wave slot.
  assert.deepEqual(groupsOf(model)[0].waves, [
    { index: 1, issueNumbers: [101] },
    { index: 2, issueNumbers: [102] },
    { index: 3, issueNumbers: [103] }
  ])
  // #201 waits on #102, which is itself in the global second wave; the empty
  // first and second waves for this epic are simply absent, so the index is 3.
  assert.deepEqual(groupsOf(model)[1].waves, [{ index: 3, issueNumbers: [201] }])
  assert.deepEqual(groupsOf(model)[2].waves, [
    { index: 1, issueNumbers: [300] },
    { index: 2, issueNumbers: [301] }
  ])
  // The wave groups and the tree groups share their keys and roots.
  assert.deepEqual(
    groupsOf(model).map((group) => group.key),
    model.issueGroups.map((group) => group.key)
  )
  // Epic roots are block titles, not wave rows.
  const allWaveNumbers = groupsOf(model).flatMap((group) =>
    group.waves.flatMap((wave) => wave.issueNumbers)
  )
  assert.equal(allWaveNumbers.includes(100), false)
  assert.equal(allWaveNumbers.includes(200), false)
})

test('cross-repository blockers become chips but never change the waves', async () => {
  const model = await board({
    issues: [
      issueNode(2, 'Waits on another repo', 'OPEN', {
        blockedBy: { nodes: [ref(9, 'other/core')] }
      })
    ]
  })

  assert.deepEqual(issueOf(model, 2).crossRepoBlockedBy, ['other/core#9'])
  assert.deepEqual(issueOf(model, 2).blockedBy, [])
  assert.deepEqual(groupsOf(model), [
    { key: 'orphan', title: '未归入 epic', kind: 'orphan', waves: [{ index: 1, issueNumbers: [2] }] }
  ])
})

test('a closed blocker hidden by the default filter is already satisfied', async () => {
  const data = {
    issues: [
      issueNode(1, 'Closed blocker', 'CLOSED'),
      issueNode(2, 'Open blocked', 'OPEN', { blockedBy: { nodes: [ref(1)] } })
    ]
  }

  const hidden = await board(data)
  assert.deepEqual(hidden.issues.map((issue) => issue.number), [2])
  assert.deepEqual(groupsOf(hidden)[0].waves, [{ index: 1, issueNumbers: [2] }])
})

test('includeClosed shows closed issues in the first wave without letting them block', async () => {
  const model = await board(
    {
      issues: [
        issueNode(1, 'Closed blocker', 'CLOSED'),
        issueNode(2, 'Open blocked', 'OPEN', { blockedBy: { nodes: [ref(1)] } })
      ]
    },
    { includeClosed: true }
  )

  assert.deepEqual(model.issues.map((issue) => issue.number), [1, 2])
  assert.equal(issueOf(model, 1).state, 'closed')
  assert.deepEqual(groupsOf(model)[0].waves, [{ index: 1, issueNumbers: [1, 2] }])
})

test('a blocking cycle is reported as one flagged wave, after the clean waves', async () => {
  const model = await board({
    issues: [
      issueNode(1, 'Cycle one', 'OPEN', { blockedBy: { nodes: [ref(2)] } }),
      issueNode(2, 'Cycle two', 'OPEN', { blockedBy: { nodes: [ref(1)] } }),
      issueNode(3, 'Downstream of cycle', 'OPEN', { blockedBy: { nodes: [ref(2)] } }),
      issueNode(4, 'Independent', 'OPEN')
    ]
  })

  assert.deepEqual(groupsOf(model)[0].waves, [
    { index: 1, issueNumbers: [4] },
    { index: 2, issueNumbers: [1, 2, 3], cycle: true }
  ])
})
