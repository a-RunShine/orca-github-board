import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as main from '../src/worker/main.ts'
import type { BoardModel } from '../src/worker/model.ts'
import {
  createIssueFocusState,
  focusBack,
  focusIssue
} from '../src/ui/issue-focus.ts'

const REPO = 'acme/widgets'

const dirs: string[] = []
const restores: (() => void)[] = []

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'ghboard-t4-'))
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
function stubFetch(data: { issues?: unknown[]; prs?: unknown[] }): void {
  const original = globalThis.fetch
  globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as { operationName?: string }
    const repository =
      body.operationName === 'BoardPullRequests'
        ? { pullRequests: connection(data.prs ?? []) }
        : { issues: connection(data.issues ?? []) }
    return new Response(JSON.stringify({ data: { repository } }), {
      status: 200,
      headers: { 'content-type': 'application/json' }
    })
  }) as typeof fetch
  restores.push(() => {
    globalThis.fetch = original
  })
}

function ref(
  number: number,
  repo = REPO
): { number: number; repository: { nameWithOwner: string } } {
  return { number, repository: { nameWithOwner: repo } }
}

function prRef(number: number, state = 'OPEN'): Record<string, unknown> {
  return { number, state, repository: { nameWithOwner: REPO } }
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

async function board(data: {
  issues?: unknown[]
  prs?: unknown[]
}): Promise<BoardModel> {
  stubFetch(data)
  const worker = await mountWorker(main, { host: hostFor(workspace()) })
  const result = await worker.request('board.get', {})
  assert.equal(result.ok, true)
  if (!result.ok) throw new Error(result.error.message)
  return result.model
}

afterEach(() => {
  for (const restore of restores.splice(0)) restore()
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

test('an issue with no relations still has an empty focus record', async () => {
  const model = await board({
    issues: [issueNode(7, 'Lonely', 'OPEN')]
  })

  assert.deepEqual(model.issueFocus['7'], {
    focus: 7,
    upstream: [],
    downstream: [],
    tail: []
  })
})

test('focus keeps issue numbers in upstream and downstream and PR numbers only in the tail', async () => {
  const model = await board({
    issues: [
      issueNode(100, 'Epic', 'OPEN', { subIssues: { nodes: [ref(101)] } }),
      issueNode(101, 'Focus', 'OPEN', {
        parent: ref(100),
        closedByPullRequestsReferences: { nodes: [prRef(20)] }
      })
    ],
    prs: [prNode(20, 'Closing PR', 'OPEN', { closingIssuesReferences: { nodes: [ref(101)] } })]
  })

  const neighbourhood = model.issueFocus['101']
  const issueNumbers = new Set(model.issues.map((issue) => issue.number))
  const prNumbers = new Set(model.prs.map((pr) => pr.number))

  assert.equal(neighbourhood.upstream.every((number) => issueNumbers.has(number)), true)
  assert.equal(neighbourhood.downstream.every((number) => issueNumbers.has(number)), true)
  assert.equal(neighbourhood.tail.every((number) => prNumbers.has(number)), true)
  assert.deepEqual(neighbourhood.tail, [20])
  assert.equal(neighbourhood.upstream.includes(20), false)
  assert.equal(neighbourhood.downstream.includes(20), false)
})

test('the tail keeps a closing reference even when that PR is filtered out', async () => {
  const model = await board({
    issues: [
      issueNode(1, 'Done', 'OPEN', {
        closedByPullRequestsReferences: { nodes: [prRef(20, 'MERGED')] }
      })
    ],
    prs: [prNode(20, 'Merged PR', 'MERGED', { closingIssuesReferences: { nodes: [ref(1)] } })]
  })

  assert.deepEqual(model.prs, [])
  assert.deepEqual(model.issueFocus['1'].tail, [20])
})

test('a fresh focus starts on the most recently updated open issue', async () => {
  const model = await board({
    issues: [
      issueNode(1, 'Older', 'OPEN', { updatedAt: '2026-11-01T00:00:00Z' }),
      issueNode(2, 'Newest', 'OPEN', { updatedAt: '2026-12-05T00:00:00Z' }),
      issueNode(3, 'Closed but even newer', 'CLOSED', { updatedAt: '2026-12-06T00:00:00Z' })
    ]
  })

  assert.equal(createIssueFocusState(model).focus, 2)
  assert.equal(createIssueFocusState(model, 1).focus, 1)
  assert.equal(model.issues.some((issue) => issue.number === 3), false)

  const empty = await board({ issues: [] })
  assert.equal(createIssueFocusState(empty).focus, null)
})

test('focusing another issue pushes history and going back returns to the previous focus', async () => {
  const model = await board({
    issues: [issueNode(101, 'Start', 'OPEN'), issueNode(102, 'Next', 'OPEN')]
  })

  let state = createIssueFocusState(model, 101)
  state = focusIssue(state, model, 102)
  assert.equal(state.focus, 102)
  assert.deepEqual(state.history, [101, 102])

  state = focusBack(state)
  assert.equal(state.focus, 101)
  assert.deepEqual(state.history, [101])

  // Already at the start: going back again changes nothing.
  assert.equal(focusBack(state).focus, 101)

  // Hidden or unknown numbers never become the focus.
  assert.equal(focusIssue(createIssueFocusState(model, 101), model, 999).focus, 101)
})

test('issue focus groups parent and blockers upstream, children and blocked issues downstream, and closing PRs in the tail', async () => {
  const model = await board({
    issues: [
      issueNode(100, 'Epic', 'OPEN', { subIssues: { nodes: [ref(101), ref(102)] } }),
      issueNode(101, 'Focus', 'OPEN', {
        parent: ref(100),
        blockedBy: { nodes: [ref(104), ref(100)] },
        blocking: { nodes: [ref(105)] },
        closedByPullRequestsReferences: { nodes: [prRef(21), prRef(20)] }
      }),
      issueNode(102, 'Child', 'OPEN', { parent: ref(100) }),
      issueNode(104, 'Blocker', 'OPEN'),
      issueNode(105, 'Blocked by focus', 'OPEN', { blockedBy: { nodes: [ref(101)] } })
    ],
    prs: [
      prNode(20, 'First PR', 'OPEN', { closingIssuesReferences: { nodes: [ref(101)] } }),
      prNode(21, 'Second PR', 'OPEN', { closingIssuesReferences: { nodes: [ref(101)] } })
    ]
  })

  assert.deepEqual(model.issueFocus['101'], {
    focus: 101,
    upstream: [100, 104],
    downstream: [105],
    tail: [20, 21]
  })
  assert.deepEqual(model.issueFocus['100'], {
    focus: 100,
    upstream: [],
    downstream: [101, 102],
    tail: []
  })
  assert.deepEqual(model.issueFocus['105'], {
    focus: 105,
    upstream: [101],
    downstream: [],
    tail: []
  })
})
