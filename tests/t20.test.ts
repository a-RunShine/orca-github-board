import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as main from '../src/worker/main.ts'
import type { BoardModel, IssueNode } from '../src/worker/model.ts'

const REPO = 'acme/widgets'

const dirs: string[] = []
const restores: (() => void)[] = []

type FetchCall = { operationName: string; variables: Record<string, unknown> }

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'ghboard-t20-'))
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
function stubFetch(data: { issues?: unknown[]; prs?: unknown[] }): FetchCall[] {
  const original = globalThis.fetch
  const calls: FetchCall[] = []
  globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as {
      operationName?: string
      variables?: Record<string, unknown>
    }
    calls.push({ operationName: String(body.operationName ?? ''), variables: body.variables ?? {} })
    const answer = {
      data: {
        repository: {
          issues: connection(data.issues ?? []),
          pullRequests: connection(data.prs ?? [])
        }
      }
    }
    return new Response(JSON.stringify(answer), {
      status: 200,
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

async function board(data: { issues?: unknown[]; prs?: unknown[] }): Promise<BoardModel> {
  stubFetch(data)
  const worker = await mountWorker(main, { host: hostFor(workspace()) })
  const result = await worker.request('board.get', {})
  assert.equal(result.ok, true)
  if (!result.ok) throw new Error(result.error.message)
  return result.model
}

function issueOf(model: BoardModel, number: number): IssueNode {
  const found = model.issues.find((issue) => issue.number === number)
  assert.ok(found, `issue #${number} not found`)
  return found as IssueNode
}

afterEach(() => {
  for (const restore of restores.splice(0)) restore()
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

// --- cross-repository blocking classification ---

test('blocking relations split into same-repo numbers and cross-repo chips', async () => {
  const model = await board({
    issues: [
      issueNode(101, 'Here', 'OPEN', {
        blockedBy: { nodes: [ref(2), ref(9, 'other/core')] },
        blocking: { nodes: [ref(3), ref(6, 'other/more')] }
      }),
      issueNode(2, 'Same block upstream'),
      issueNode(3, 'Same block downstream')
    ]
  })

  const issue = issueOf(model, 101)
  assert.deepEqual(issue.blockedBy, [2])
  assert.deepEqual(issue.blocking, [3])
  assert.deepEqual(issue.crossRepoBlockedBy, ['other/core#9'])
  assert.deepEqual(issue.crossRepoBlocking, ['other/more#6'])
  // The generic chip list still carries every cross-repository reference.
  assert.deepEqual(issue.crossRepoRefs, ['other/core#9', 'other/more#6'])
  // Cross-repository relations never become edges.
  assert.deepEqual(
    model.edges.filter((edge) => edge.kind === 'blocks').map((edge) => [edge.from, edge.to]),
    [
      [2, 101],
      [101, 3]
    ]
  )
})

test('duplicate and related stay same-repo numbers while cross-repo ones remain chips', async () => {
  const model = await board({
    issues: [
      issueNode(101, 'Here', 'OPEN', {
        duplicateOf: ref(4),
        relatesTo: { nodes: [ref(5), ref(12, 'other/core')] }
      }),
      issueNode(4, 'Same duplicate'),
      issueNode(5, 'Same related')
    ]
  })

  const issue = issueOf(model, 101)
  assert.equal(issue.duplicateOf, 4)
  assert.deepEqual(issue.relatesTo, [5])
  assert.equal(issue.crossRepoBlockedBy, undefined)
  assert.equal(issue.crossRepoBlocking, undefined)
  assert.deepEqual(issue.crossRepoRefs, ['other/core#12'])
})

test('an issue without relations carries no cross-repo classification fields', async () => {
  const model = await board({ issues: [issueNode(1, 'Alone')] })

  const issue = issueOf(model, 1)
  assert.equal(issue.crossRepoBlockedBy, undefined)
  assert.equal(issue.crossRepoBlocking, undefined)
  assert.deepEqual(issue.blockedBy, [])
  assert.deepEqual(issue.blocking, [])
  assert.deepEqual(issue.crossRepoRefs, [])
})

test('the demo fixture shows cross-repo blocking in both directions', async () => {
  const host = mockHost({})
  host.respond('workspace.readContext', null)
  host.respond('workspace.list', { workspaces: [], truncated: false })
  const worker = await mountWorker(main, { host })
  await worker.request('board.setDemo', { on: true })

  const result = await worker.request('board.get', {})
  assert.equal(result.ok, true)
  if (!result.ok) return
  const model = result.model

  assert.deepEqual(issueOf(model, 103).crossRepoBlockedBy, ['infra-org/gateway#21'])
  assert.deepEqual(issueOf(model, 108).crossRepoBlocking, ['design-org/handoff#44'])
})
