import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { BoardModel, PrNode } from '../src/worker/model.ts'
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
  const dir = mkdtempSync(join(tmpdir(), 'ghboard-t5-'))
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

function hostFor(workspace: { id: string; path: string }) {
  const host = mockHost({ settings: { githubToken: 'test-token' } })
  host.respond('workspace.readContext', {
    workspaceId: workspace.id,
    branch: 'main',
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
        branch: 'main',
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

/** The native `PullRequest.stack` shape every PR in the stack shares. */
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
  options: { issues?: unknown[]; includeClosed?: boolean; answer?: (call: FetchCall) => FetchAnswer } = {}
): Promise<{ ok: true; model: BoardModel } | { ok: false; error: { code: string } }> {
  const workspace = workspaceWithRemote('https://github.com/acme/widgets.git')
  stubFetch(
    options.answer ??
      ((call) =>
        call.operationName === 'BoardIssues'
          ? repositoryAnswer({ issues: options.issues ?? [] })
          : repositoryAnswer({ prs }))
  )
  const worker = await mountWorker(main, { host: hostFor(workspace) })
  return worker.request('board.get', options.includeClosed ? { includeClosed: true } : {})
}

function pr(model: BoardModel, number: number): PrNode {
  const found = model.prs.find((node) => node.number === number)
  assert.ok(found, `expected PR #${number} in the model`)
  return found as PrNode
}

function stackEdges(model: BoardModel) {
  return model.edges.filter((edge) => edge.kind === 'stack')
}

function sameIssueEdges(model: BoardModel) {
  return model.edges.filter((edge) => edge.kind === 'same_issue')
}

afterEach(() => {
  for (const restore of restores.splice(0)) restore()
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

// --- stacks ---

test('a native stack is ordered by entry position from base to head', async () => {
  const entries = [
    { position: 2, number: 102 },
    { position: 1, number: 101 },
    { position: 3, number: 103 }
  ]
  const result = await board([
    prNode(103, 'Third layer', {
      baseRefName: 'feat/b',
      headRefName: 'feat/c',
      stack: nativeStack(entries)
    }),
    prNode(101, 'Base layer', { baseRefName: 'main', headRefName: 'feat/a', stack: nativeStack(entries) }),
    prNode(102, 'Middle layer', {
      baseRefName: 'feat/a',
      headRefName: 'feat/b',
      stack: nativeStack(entries)
    })
  ])

  assert.equal(result.ok, true)
  if (!result.ok) return
  const model = result.model

  for (const number of [101, 102, 103]) {
    assert.deepEqual(pr(model, number).stack, [101, 102, 103])
  }
  assert.deepEqual(
    model.prGroups.map((group) => [group.kind, group.prNumbers]),
    [['stack', [101, 102, 103]]]
  )
  assert.deepEqual(
    stackEdges(model).map((edge) => [edge.from, edge.to, edge.strength]),
    [
      [101, 102, 'hard'],
      [102, 103, 'hard']
    ]
  )
})

test('without a native stack the base/head chain is inferred in base to head order', async () => {
  const result = await board([
    prNode(202, 'Middle', { baseRefName: 'feat/x', headRefName: 'feat/y' }),
    prNode(204, 'Unrelated', { baseRefName: 'main', headRefName: 'feat/other' }),
    prNode(203, 'Head', { baseRefName: 'feat/y', headRefName: 'feat/z' }),
    prNode(201, 'Base', { baseRefName: 'main', headRefName: 'feat/x' })
  ])

  assert.equal(result.ok, true)
  if (!result.ok) return
  const model = result.model

  for (const number of [201, 202, 203]) {
    assert.deepEqual(pr(model, number).stack, [201, 202, 203])
  }
  assert.equal(pr(model, 204).stack, null)
  assert.deepEqual(
    model.prGroups.map((group) => [group.kind, group.prNumbers]),
    [
      ['stack', [201, 202, 203]],
      ['standalone', [204]]
    ]
  )
  assert.deepEqual(
    stackEdges(model).map((edge) => [edge.from, edge.to]),
    [
      [201, 202],
      [202, 203]
    ]
  )
})

test('a GraphQL error for the stack field falls back to base/head inference', async () => {
  const calls = stubFetch((call) => {
    if (call.operationName === 'BoardIssues') return repositoryAnswer({})
    if (call.query.includes('stack {') || call.query.includes('stack{')) {
      return {
        body: {
          errors: [
            {
              type: 'undefinedField',
              message: "Field 'stack' doesn't exist on type 'PullRequest'"
            }
          ]
        }
      }
    }
    return repositoryAnswer({
      prs: [
        prNode(201, 'Base', { baseRefName: 'main', headRefName: 'feat/x' }),
        prNode(202, 'Head', { baseRefName: 'feat/x', headRefName: 'feat/y' })
      ]
    })
  })
  const workspace = workspaceWithRemote('https://github.com/acme/widgets.git')
  const worker = await mountWorker(main, { host: hostFor(workspace) })

  const result = await worker.request('board.get', {})

  assert.equal(result.ok, true)
  if (!result.ok) return
  assert.deepEqual(
    result.model.prGroups.map((group) => group.prNumbers),
    [[201, 202]]
  )
  assert.deepEqual(pr(result.model, 202).stack, [201, 202])
  // The optional stack query failed once; the core query never carries the stack field.
  const stackCalls = calls.filter((call) => call.operationName === 'BoardPullRequestStacks')
  assert.equal(stackCalls.length, 1)
  assert.equal(stackCalls[0].query.includes('stack {'), true)
  const prCalls = calls.filter((call) => call.operationName === 'BoardPullRequests')
  assert.equal(prCalls.length, 1)
  assert.equal(prCalls[0].query.includes('stack {'), false)
})

// --- grouping ---

test('prGroups run stack, then related issue, then standalone', async () => {
  const result = await board([
    prNode(320, 'Loose newest', { updatedAt: '2026-12-05T09:00:00Z' }),
    prNode(310, 'Closes #50', {
      closingIssuesReferences: { nodes: [{ number: 50, repository: { nameWithOwner: 'acme/widgets' } }] }
    }),
    prNode(301, 'Base', { baseRefName: 'main', headRefName: 'feat/stack-a' }),
    prNode(302, 'Head', { baseRefName: 'feat/stack-a', headRefName: 'feat/stack-b' }),
    prNode(321, 'Loose oldest', { updatedAt: '2026-12-04T09:00:00Z' })
  ])

  assert.equal(result.ok, true)
  if (!result.ok) return
  const model = result.model

  assert.deepEqual(
    model.prGroups.map((group) => [group.kind, group.prNumbers]),
    [
      ['stack', [301, 302]],
      ['issue', [310]],
      ['standalone', [320, 321]]
    ]
  )
  assert.equal(model.prGroups[1].title.includes('50'), true)
})

test('PRs closing the same issue are grouped newest first with a soft relation', async () => {
  const closes = (...numbers: number[]) => ({
    nodes: numbers.map((number) => ({
      number,
      repository: { nameWithOwner: 'acme/widgets' }
    }))
  })
  const result = await board([
    prNode(401, 'Older fix', {
      updatedAt: '2026-12-01T09:00:00Z',
      closingIssuesReferences: closes(60, 62)
    }),
    prNode(403, 'Another issue', {
      updatedAt: '2026-12-02T09:00:00Z',
      closingIssuesReferences: closes(61)
    }),
    prNode(402, 'Newer fix', {
      updatedAt: '2026-12-03T09:00:00Z',
      closingIssuesReferences: closes(60, 62)
    })
  ])

  assert.equal(result.ok, true)
  if (!result.ok) return
  const model = result.model

  assert.deepEqual(
    model.prGroups.map((group) => [group.kind, group.prNumbers]),
    [
      ['issue', [402, 401]],
      ['issue', [403]]
    ]
  )
  assert.deepEqual(pr(model, 401).sameIssuePrs, [402])
  assert.deepEqual(pr(model, 402).sameIssuePrs, [401])
  assert.deepEqual(pr(model, 403).sameIssuePrs, [])
  assert.deepEqual(
    sameIssueEdges(model).map((edge) => [edge.from, edge.to, edge.strength]),
    [[402, 401, 'soft']]
  )
})

// --- statuses and tails ---

test('all five PR statuses and four review states map from GitHub values', async () => {
  const result = await board(
    [
      prNode(501, 'Draft', { isDraft: true }),
      prNode(502, 'Open'),
      prNode(503, 'Needs review', { reviewDecision: 'REVIEW_REQUIRED' }),
      prNode(504, 'Merged', { state: 'MERGED', reviewDecision: 'APPROVED' }),
      prNode(505, 'Closed', { state: 'CLOSED', reviewDecision: 'CHANGES_REQUESTED' })
    ],
    { includeClosed: true }
  )

  assert.equal(result.ok, true)
  if (!result.ok) return
  const model = result.model

  assert.deepEqual(
    model.prs.map((node) => [node.number, node.status, node.reviewState]),
    [
      [501, 'draft', 'none'],
      [502, 'open', 'none'],
      [503, 'review', 'pending'],
      [504, 'merged', 'approved'],
      [505, 'closed', 'changes_requested']
    ]
  )
})

test('closing references split same-repo issues from cross-repo chips', async () => {
  const result = await board([
    prNode(601, 'Closes several', {
      closingIssuesReferences: {
        nodes: [
          { number: 70, repository: { nameWithOwner: 'acme/widgets' } },
          { number: 5, repository: { nameWithOwner: 'other/lib' } },
          { number: 71 }
        ]
      }
    }),
    prNode(602, 'Only another repo', {
      closingIssuesReferences: {
        nodes: [{ number: 70, repository: { nameWithOwner: 'other/lib' } }]
      }
    })
  ])

  assert.equal(result.ok, true)
  if (!result.ok) return
  const model = result.model

  assert.deepEqual(pr(model, 601).closesIssues, [70, 71])
  assert.deepEqual(pr(model, 601).crossRepoRefs, ['other/lib#5'])
  assert.deepEqual(pr(model, 602).closesIssues, [])
  assert.deepEqual(pr(model, 602).crossRepoRefs, ['other/lib#70'])
  assert.deepEqual(
    model.prGroups.map((group) => [group.kind, group.prNumbers]),
    [
      ['issue', [601]],
      ['standalone', [602]]
    ]
  )
})

// --- closed filter ---

test('merged and closed PRs stay hidden until includeClosed is on', async () => {
  const hidden = await board([
    prNode(701, 'Open', { updatedAt: '2026-12-05T09:00:00Z' }),
    prNode(702, 'Merged', { state: 'MERGED', updatedAt: '2026-12-04T09:00:00Z' }),
    prNode(703, 'Closed', { state: 'CLOSED', updatedAt: '2026-12-03T09:00:00Z' }),
    prNode(704, 'Stack base', { baseRefName: 'main', headRefName: 'feat/s1' }),
    prNode(705, 'Stack head', { baseRefName: 'feat/s1', headRefName: 'feat/s2' })
  ])

  assert.equal(hidden.ok, true)
  if (!hidden.ok) return
  assert.deepEqual(hidden.model.prs.map((node) => node.number), [701, 704, 705])
  assert.equal(hidden.model.counts.hiddenPrs, 2)
  assert.deepEqual(
    hidden.model.prGroups.map((group) => [group.kind, group.prNumbers]),
    [
      ['stack', [704, 705]],
      ['standalone', [701]]
    ]
  )
  assert.deepEqual(
    stackEdges(hidden.model).map((edge) => [edge.from, edge.to]),
    [[704, 705]]
  )

  const shown = await board(
    [
      prNode(701, 'Open', { updatedAt: '2026-12-05T09:00:00Z' }),
      prNode(702, 'Merged', { state: 'MERGED', updatedAt: '2026-12-04T09:00:00Z' }),
      prNode(703, 'Closed', { state: 'CLOSED', updatedAt: '2026-12-03T09:00:00Z' }),
      prNode(704, 'Stack base', { baseRefName: 'main', headRefName: 'feat/s1' }),
      prNode(705, 'Stack head', { baseRefName: 'feat/s1', headRefName: 'feat/s2' })
    ],
    { includeClosed: true }
  )

  assert.equal(shown.ok, true)
  if (!shown.ok) return
  assert.deepEqual(shown.model.prs.map((node) => [node.number, node.status]), [
    [701, 'open'],
    [702, 'merged'],
    [703, 'closed'],
    [704, 'open'],
    [705, 'open']
  ])
  assert.equal(shown.model.counts.hiddenPrs, 0)
  assert.deepEqual(
    shown.model.prGroups.map((group) => [group.kind, group.prNumbers]),
    [
      ['stack', [704, 705]],
      ['standalone', [701, 702, 703]]
    ]
  )
})
