import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { BoardModel } from '../src/worker/model.ts'
import { initialPrFocus } from '../src/ui/pr-focus.ts'
import * as main from '../src/worker/main.ts'

const dirs: string[] = []
const restores: (() => void)[] = []

type FetchCall = {
  operationName: string
  query: string
  variables: Record<string, unknown>
}

type FetchAnswer = { status?: number; headers?: Record<string, string>; body?: unknown }

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'ghboard-t6-'))
  dirs.push(dir)
  return dir
}

function git(cwd: string, ...args: string[]): void {
  execFileSync('git', args, { cwd, stdio: 'pipe' })
}

function workspaceWithRemote(remote: string): { id: string; path: string } {
  const path = tempDir()
  git(path, 'init', '-q')
  git(path, 'remote', 'add', 'origin', remote)
  return { id: 'w1', path }
}

function hostFor(workspace: { id: string; path: string }, branch: string) {
  const host = mockHost({ settings: { githubToken: 'test-token' } })
  host.respond('workspace.readContext', {
    workspaceId: workspace.id,
    branch,
    displayName: 'demo',
    terminals: []
  })
  host.respond('workspace.list', {
    workspaces: [
      {
        id: workspace.id,
        kind: 'worktree',
        name: 'demo',
        path: workspace.path,
        branch,
        hostId: 'local'
      }
    ],
    truncated: false
  })
  return host
}

function stubFetch(answer: (call: FetchCall) => FetchAnswer | Promise<FetchAnswer>): FetchCall[] {
  const original = globalThis.fetch
  const calls: FetchCall[] = []
  globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as {
      operationName?: string
      query?: string
      variables?: Record<string, unknown>
    }
    const call: FetchCall = {
      operationName: String(body.operationName ?? ''),
      query: String(body.query ?? ''),
      variables: body.variables ?? {}
    }
    calls.push(call)
    const result = await answer(call)
    return new Response(JSON.stringify(result.body ?? {}), {
      status: result.status ?? 200,
      headers: { 'content-type': 'application/json', ...(result.headers ?? {}) }
    })
  }) as typeof fetch
  restores.push(() => {
    globalThis.fetch = original
  })
  return calls
}

function connection(nodes: unknown[]) {
  return { pageInfo: { hasNextPage: false, endCursor: null }, nodes }
}

function repositoryAnswer(nodes: { issues?: unknown[]; prs?: unknown[] }): FetchAnswer {
  return {
    body: {
      data: {
        repository: {
          issues: connection(nodes.issues ?? []),
          pullRequests: connection(nodes.prs ?? [])
        }
      }
    }
  }
}

type StackEntry = { position: number; number: number }

function nativeStack(entries: StackEntry[], baseRefName = 'main') {
  return {
    number: 900,
    size: entries.length,
    baseRefName,
    entries: {
      nodes: entries.map((entry) => ({
        position: entry.position,
        pullRequest: { number: entry.number }
      }))
    }
  }
}

function prNode(
  number: number,
  title: string,
  extra: Record<string, unknown> = {}
): Record<string, unknown> {
  return {
    number,
    title,
    url: `https://github.com/acme/widgets/pull/${number}`,
    state: 'OPEN',
    isDraft: false,
    reviewDecision: null,
    updatedAt: '2026-12-02T09:30:00Z',
    author: { login: 'bob', name: 'Bob' },
    baseRefName: 'main',
    headRefName: `feature-${number}`,
    closingIssuesReferences: { nodes: [] },
    stack: null,
    ...extra
  }
}

async function board(
  prs: unknown[],
  options: {
    issues?: unknown[]
    includeClosed?: boolean
    branch?: string
    answer?: (call: FetchCall) => FetchAnswer
  } = {}
): Promise<
  { ok: true; model: BoardModel & { currentBranch?: string } } | { ok: false; error: { code: string } }
> {
  const workspace = workspaceWithRemote('https://github.com/acme/widgets.git')
  stubFetch(
    options.answer ??
      ((call) =>
        call.operationName === 'BoardIssues'
          ? repositoryAnswer({ issues: options.issues ?? [] })
          : repositoryAnswer({ prs }))
  )
  const worker = await mountWorker(main, { host: hostFor(workspace, options.branch ?? 'main') })
  return worker.request(
    'board.get',
    options.includeClosed ? { includeClosed: true } : {}
  ) as Promise<
    | { ok: true; model: BoardModel & { currentBranch?: string } }
    | { ok: false; error: { code: string } }
  >
}

function closing(...numbers: number[]) {
  return {
    nodes: numbers.map((number) => ({
      number,
      repository: { nameWithOwner: 'acme/widgets' }
    }))
  }
}

afterEach(() => {
  for (const restore of restores.splice(0)) restore()
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

// --- focus neighbourhood ---

test('prFocus puts the base PR upstream and stacked PRs downstream', async () => {
  const entries = [
    { position: 1, number: 101 },
    { position: 2, number: 102 },
    { position: 3, number: 103 }
  ]
  const result = await board([
    prNode(101, 'Base', {
      baseRefName: 'main',
      headRefName: 'feat/a',
      stack: nativeStack(entries)
    }),
    prNode(102, 'Middle', {
      baseRefName: 'feat/a',
      headRefName: 'feat/b',
      stack: nativeStack(entries)
    }),
    prNode(103, 'Top', {
      baseRefName: 'feat/b',
      headRefName: 'feat/c',
      stack: nativeStack(entries)
    })
  ])

  assert.equal(result.ok, true)
  if (!result.ok) return
  const model = result.model

  assert.deepEqual(model.prFocus['101'], {
    focus: 101,
    upstream: [],
    downstream: [102, 103],
    tail: []
  })
  assert.deepEqual(model.prFocus['102'], {
    focus: 102,
    upstream: [101],
    downstream: [103],
    tail: []
  })
  assert.deepEqual(model.prFocus['103'], {
    focus: 103,
    upstream: [102],
    downstream: [],
    tail: []
  })
})

test('prFocus accepts every visible PR, and empty neighbourhoods still have a record', async () => {
  const result = await board([prNode(201, 'Loose')])

  assert.equal(result.ok, true)
  if (!result.ok) return
  assert.deepEqual(result.model.prFocus['201'], {
    focus: 201,
    upstream: [],
    downstream: [],
    tail: []
  })
  assert.deepEqual(Object.keys(result.model.prFocus), ['201'])
})

test('prFocus infers the upstream base from the base/head chain without a native stack', async () => {
  const result = await board([
    prNode(301, 'Base', { baseRefName: 'main', headRefName: 'feat/x' }),
    prNode(302, 'Middle', { baseRefName: 'feat/x', headRefName: 'feat/y' }),
    prNode(303, 'Top', { baseRefName: 'feat/y', headRefName: 'feat/z' }),
    prNode(304, 'Unrelated', { baseRefName: 'main', headRefName: 'feat/other' })
  ])

  assert.equal(result.ok, true)
  if (!result.ok) return
  const model = result.model

  assert.deepEqual(model.prFocus['301'].upstream, [])
  assert.deepEqual(model.prFocus['301'].downstream, [302, 303])
  assert.deepEqual(model.prFocus['302'].upstream, [301])
  assert.deepEqual(model.prFocus['302'].downstream, [303])
  assert.deepEqual(model.prFocus['303'].upstream, [302])
  assert.deepEqual(model.prFocus['303'].downstream, [])
  assert.deepEqual(model.prFocus['304'].upstream, [])
  assert.deepEqual(model.prFocus['304'].downstream, [])
})

test('same-issue PRs join downstream once, and issues never leak into upstream or downstream', async () => {
  const result = await board(
    [
      prNode(401, 'Older fix', {
        updatedAt: '2026-12-01T09:00:00Z',
        closingIssuesReferences: closing(60)
      }),
      prNode(402, 'Newer fix', {
        updatedAt: '2026-12-03T09:00:00Z',
        closingIssuesReferences: closing(60)
      }),
      prNode(403, 'Stack base', {
        baseRefName: 'main',
        headRefName: 'feat/s1',
        closingIssuesReferences: closing(61)
      }),
      prNode(404, 'Stack top and same issue', {
        baseRefName: 'feat/s1',
        headRefName: 'feat/s2',
        updatedAt: '2026-12-04T09:00:00Z',
        closingIssuesReferences: closing(61)
      })
    ],
    { issues: [issueNode(60, 'Same issue'), issueNode(61, 'Stack issue')] }
  )

  assert.equal(result.ok, true)
  if (!result.ok) return
  const model = result.model

  assert.deepEqual(model.prFocus['401'].downstream, [402])
  assert.deepEqual(model.prFocus['401'].upstream, [])
  assert.deepEqual(model.prFocus['401'].tail, [60])

  // 404 is both a stacked child and a same-issue sibling of 403: one entry only.
  assert.deepEqual(model.prFocus['403'].downstream, [404])
  // 403 is 404's upstream, so the same-issue link does not repeat it downstream.
  assert.deepEqual(model.prFocus['404'].upstream, [403])
  assert.deepEqual(model.prFocus['404'].downstream, [])
  assert.deepEqual(model.prFocus['403'].tail, [61])

  for (const neighbourhood of Object.values(model.prFocus)) {
    for (const number of [...neighbourhood.upstream, ...neighbourhood.downstream]) {
      assert.ok(
        model.prs.some((pr) => pr.number === number),
        `#${number} in PR #${neighbourhood.focus} neighbourhood is not a PR`
      )
    }
  }
})

function issueNode(number: number, title: string): Record<string, unknown> {
  return {
    number,
    title,
    url: `https://github.com/acme/widgets/issues/${number}`,
    state: 'OPEN',
    updatedAt: '2026-12-01T09:00:00Z',
    assignees: { nodes: [] },
    labels: { nodes: [] },
    parent: null,
    subIssues: { nodes: [] },
    blockedBy: { nodes: [] },
    blocking: { nodes: [] },
    duplicateOf: null,
    relatesTo: { nodes: [] },
    closedByPullRequestsReferences: { nodes: [] }
  }
}

// --- focus fallback ---

test('the current workspace branch picks its PR first, even when another PR is newer', async () => {
  const result = await board(
    [
      prNode(501, 'Other work', {
        headRefName: 'feat/other',
        updatedAt: '2026-12-06T09:00:00Z'
      }),
      prNode(502, 'This branch', {
        headRefName: 'feat/mine',
        updatedAt: '2026-12-01T09:00:00Z'
      })
    ],
    { branch: 'feat/mine' }
  )

  assert.equal(result.ok, true)
  if (!result.ok) return
  assert.equal(result.model.currentBranch, 'feat/mine')
  assert.deepEqual(initialPrFocus(result.model), {
    focus: 502,
    history: [502]
  })
})

test('without a branch match the newest open PR gets the focus', async () => {
  const result = await board(
    [
      prNode(601, 'Older', { updatedAt: '2026-12-04T09:00:00Z' }),
      prNode(602, 'Newest open', { updatedAt: '2026-12-06T09:00:00Z' }),
      prNode(603, 'Merged but newest', {
        state: 'MERGED',
        updatedAt: '2026-12-07T09:00:00Z'
      })
    ],
    { branch: 'feat/no-pr', includeClosed: true }
  )

  assert.equal(result.ok, true)
  if (!result.ok) return
  assert.equal(result.model.currentBranch, 'feat/no-pr')
  assert.deepEqual(initialPrFocus(result.model), {
    focus: 602,
    history: [602]
  })
})

test('no PRs at all leaves the focus empty and the view falls back to the empty state', async () => {
  const result = await board([], { branch: 'feat/mine' })

  assert.equal(result.ok, true)
  if (!result.ok) return
  assert.deepEqual(initialPrFocus(result.model), { focus: null, history: [] })
})

test('only closed or merged PRs leaves no open fallback, so the focus stays empty', async () => {
  const result = await board(
    [
      prNode(701, 'Merged', { state: 'MERGED' }),
      prNode(702, 'Closed', { state: 'CLOSED' })
    ],
    { branch: 'feat/mine', includeClosed: true }
  )

  assert.equal(result.ok, true)
  if (!result.ok) return
  assert.deepEqual(initialPrFocus(result.model), { focus: null, history: [] })
  assert.equal(result.model.prs.length, 2)
})
