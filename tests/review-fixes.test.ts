import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as main from '../src/worker/main.ts'
import { issueEmptyText, prEmptyText } from '../src/ui/labels.ts'
import { prRelationHint } from '../src/ui/prs.ts'
import { emptyViewState, jumpToIssue, jumpToPr } from '../src/ui/view-state.ts'
import type { BoardModel, PrGroup } from '../src/worker/model.ts'

const dirs: string[] = []
const restores: (() => void)[] = []

type FetchCall = {
  operationName: string
  query: string
  variables: Record<string, unknown>
}

type FetchAnswer = { status?: number; headers?: Record<string, string>; body?: unknown }

type Answers = Partial<Record<string, FetchAnswer>>

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'ghboard-fixes-'))
  dirs.push(dir)
  return dir
}

function workspaceWithRemote(remote = 'https://github.com/acme/widgets.git'): {
  id: string
  path: string
} {
  const path = tempDir()
  execFileSync('git', ['init', '-q'], { cwd: path })
  execFileSync('git', ['remote', 'add', 'origin', remote], { cwd: path })
  return { id: 'w1', path }
}

function hostFor(workspace: { id: string; path: string }) {
  const host = mockHost({ settings: { githubToken: 'test-token' } })
  host.respond('workspace.readContext', {
    workspaceId: workspace.id,
    branch: 'main',
    displayName: 'widgets',
    terminals: []
  })
  host.respond('workspace.list', {
    workspaces: [
      {
        id: workspace.id,
        kind: 'worktree',
        name: 'widgets',
        path: workspace.path,
        branch: 'main',
        hostId: 'local'
      }
    ],
    truncated: false
  })
  return host
}

function stubFetch(answers: (call: FetchCall) => FetchAnswer): FetchCall[] {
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
    const answer = answers(call)
    return new Response(JSON.stringify(answer.body ?? {}), {
      status: answer.status ?? 200,
      headers: { 'content-type': 'application/json', ...(answer.headers ?? {}) }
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

function ref(number: number, repo = 'acme/widgets'): Record<string, unknown> {
  return { number, state: 'OPEN', repository: { nameWithOwner: repo } }
}

function issueNode(
  number: number,
  title: string,
  extra: Record<string, unknown> = {}
): Record<string, unknown> {
  return {
    number,
    title,
    url: `https://github.com/acme/widgets/issues/${number}`,
    state: 'OPEN',
    updatedAt: '2026-12-01T10:00:00Z',
    assignees: { nodes: [{ login: 'alice' }] },
    labels: { nodes: [] },
    parent: null,
    subIssues: { nodes: [] },
    subIssuesSummary: null,
    blockedBy: { nodes: [] },
    blocking: { nodes: [] },
    duplicateOf: null,
    relatesTo: { nodes: [] },
    closedByPullRequestsReferences: { nodes: [] },
    ...extra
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
    author: { login: 'bob' },
    baseRefName: 'main',
    headRefName: `feature-${number}`,
    closingIssuesReferences: { nodes: [] },
    ...extra
  }
}

/** A normal four-group answer with the given data, totals and optional extra relations. */
function fullAnswer(options: {
  issues?: unknown[]
  relations?: unknown[]
  prs?: unknown[]
  stacks?: unknown[]
  totalIssues?: number
  totalPrs?: number
}): Answers {
  return {
    BoardIssues: {
      body: {
        data: {
          repository: {
            totalIssues: { totalCount: options.totalIssues ?? (options.issues?.length ?? 0) },
            issues: connection(options.issues ?? [])
          }
        }
      }
    },
    BoardIssueRelations: {
      body: {
        data: { repository: { issues: connection(options.relations ?? []) } }
      }
    },
    BoardPullRequests: {
      body: {
        data: {
          repository: {
            totalPullRequests: { totalCount: options.totalPrs ?? (options.prs?.length ?? 0) },
            pullRequests: connection(options.prs ?? [])
          }
        }
      }
    },
    BoardPullRequestStacks: {
      body: {
        data: { repository: { pullRequests: connection(options.stacks ?? []) } }
      }
    }
  }
}

async function boardWith(answers: Answers): Promise<ReturnType<typeof mountWorker>> {
  const worker = await mountWorker(main, { host: hostFor(workspaceWithRemote()) })
  stubFetch((call) => answers[call.operationName] ?? { body: {} })
  return worker
}

afterEach(() => {
  for (const restore of restores.splice(0)) restore()
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

// --- four query groups ---

test('the refresh uses four independent query groups and drops unused fields', async () => {
  const calls = stubFetch(
    (call) =>
      fullAnswer({
        issues: [issueNode(1, 'One')],
        prs: [prNode(10, 'Ten')]
      })[call.operationName] ?? { body: {} }
  )
  const worker = await mountWorker(main, { host: hostFor(workspaceWithRemote()) })

  const result = await worker.request('board.get', {})

  assert.equal(result.ok, true)
  assert.deepEqual(
    [...new Set(calls.map((call) => call.operationName))].sort(),
    ['BoardIssueRelations', 'BoardIssues', 'BoardPullRequestStacks', 'BoardPullRequests']
  )

  const issueCore = calls.find((call) => call.operationName === 'BoardIssues')
  assert.ok(issueCore)
  assert.equal(issueCore.query.includes('issueType'), false)
  assert.equal(issueCore.query.includes('stateReason'), false)

  const prCore = calls.find((call) => call.operationName === 'BoardPullRequests')
  assert.ok(prCore)
  assert.equal(prCore.query.includes('author { login }'), true)

  const stack = calls.find((call) => call.operationName === 'BoardPullRequestStacks')
  assert.ok(stack)
  assert.equal(stack.query.includes('entries'), true)
  assert.equal(stack.query.includes('size'), false)
  assert.equal(/\bstack\b[\s\S]*baseRefName/.test(stack.query), false)
})

test('a failed relation group leaves the core issues intact', async () => {
  const answers = fullAnswer({
    issues: [issueNode(1, 'One'), issueNode(2, 'Two')],
    relations: [issueNode(1, 'One', { blockedBy: { nodes: [ref(2)] } })]
  })
  answers.BoardIssueRelations = { status: 500 }
  const worker = await boardWith(answers)

  const result = await worker.request('board.get', {})

  assert.equal(result.ok, true)
  if (!result.ok) return
  assert.deepEqual(result.model.issues.map((issue) => issue.number), [1, 2])
  // The relation group failed, so the blockedBy edge is absent but nothing else is lost.
  assert.deepEqual(result.model.issues[0].blockedBy, [])
  assert.equal(worker.logs.some((line) => line.includes('关系查询失败')), true)
})

test('a failed core group fails the whole refresh', async () => {
  const answers = fullAnswer({ prs: [prNode(10, 'Ten')] })
  answers.BoardIssues = { status: 500 }
  const worker = await boardWith(answers)

  const result = await worker.request('board.get', {})

  assert.equal(result.ok, false)
  if (result.ok) return
  assert.equal(result.error.code, 'unknown')
})

test('a failed stack group falls back to the core PRs', async () => {
  const answers = fullAnswer({ prs: [prNode(10, 'Ten')] })
  answers.BoardPullRequestStacks = { status: 500 }
  const worker = await boardWith(answers)

  const result = await worker.request('board.get', {})

  assert.equal(result.ok, true)
  if (!result.ok) return
  assert.deepEqual(result.model.prs.map((pr) => pr.number), [10])
  assert.equal(worker.logs.some((line) => line.includes('PR 栈查询失败')), true)
})

// --- refresh command ---

test('githubBoard.refresh posts board.refresh to the open panels', async () => {
  const host = hostFor(workspaceWithRemote())
  stubFetch(() => ({ body: {} }))
  const worker = await mountWorker(main, { host })

  const result = await worker.command('githubBoard.refresh')

  assert.deepEqual(result, { ok: true })
  assert.deepEqual(
    worker.posts.map((post) => post.event),
    ['board.refresh']
  )
  assert.deepEqual(worker.posts[0].payload, {})
})

// --- hidden counts and empty state ---

test('hidden counts come from the unfiltered totals minus the open items', async () => {
  const answers = fullAnswer({
    issues: [issueNode(1, 'Open one'), issueNode(2, 'Open two')],
    prs: [prNode(10, 'Open PR')],
    totalIssues: 5,
    totalPrs: 4
  })
  const worker = await boardWith(answers)

  const result = await worker.request('board.get', {})

  assert.equal(result.ok, true)
  if (!result.ok) return
  assert.deepEqual(result.model.counts, {
    openIssues: 2,
    openPrs: 1,
    hiddenIssues: 3,
    hiddenPrs: 3
  })
  assert.equal(result.model.empty, false)
})

test('an all-closed repository keeps the open-based empty flag and says items are hidden', async () => {
  const answers = fullAnswer({
    issues: [issueNode(1, 'Closed', { state: 'CLOSED' })],
    prs: [prNode(10, 'Merged', { state: 'MERGED' })],
    totalIssues: 1,
    totalPrs: 1
  })
  const worker = await boardWith(answers)

  const result = await worker.request('board.get', {})

  assert.equal(result.ok, true)
  if (!result.ok) return
  const model = result.model
  assert.deepEqual(model.issues, [])
  assert.deepEqual(model.prs, [])
  assert.equal(model.empty, true)
  assert.equal(model.counts.hiddenIssues, 1)
  assert.equal(model.counts.hiddenPrs, 1)

  const issueCopy = issueEmptyText(model, false)
  assert.equal(issueCopy.title, '没有打开的 issue')
  assert.equal(issueCopy.text.includes('已关闭的 issue 被隐藏'), true)
  assert.equal(prEmptyText(model).title, '没有打开的 PR')
})

// --- rate limiting ---

test('a GraphQL RATE_LIMITED error carries retryAfterMs from the response headers', async () => {
  const resetSeconds = Math.floor(Date.now() / 1000) + 120
  const answers = fullAnswer({})
  answers.BoardIssues = {
    headers: { 'x-ratelimit-reset': String(resetSeconds), 'x-ratelimit-remaining': '0' },
    body: {
      errors: [{ type: 'RATE_LIMITED', message: 'API rate limit exceeded' }]
    }
  }
  const worker = await boardWith(answers)

  const result = await worker.request('board.get', {})

  assert.equal(result.ok, false)
  if (result.ok) return
  assert.equal(result.error.code, 'rate_limited')
  assert.ok((result.error.retryAfterMs ?? 0) > 0)
  assert.ok((result.error.retryAfterMs ?? 0) <= 120_000)
})

// --- narrow PR tree cue ---

test('the PR relation cue keeps stacks and same-issue groups visible in narrow layouts', () => {
  const stack: PrGroup = {
    key: 'stack:1,2',
    title: 'PR 栈 #1 → #2',
    kind: 'stack',
    prNumbers: [1, 2]
  }
  const issue: PrGroup = {
    key: 'issue:9',
    title: '关联 issue #9',
    kind: 'issue',
    prNumbers: [3, 4]
  }
  const standalone: PrGroup = {
    key: 'standalone',
    title: '独立 PR',
    kind: 'standalone',
    prNumbers: [5]
  }

  assert.equal(prRelationHint(stack, 0), '栈 1/2')
  assert.equal(prRelationHint(stack, 1), '栈 2/2')
  assert.equal(prRelationHint(issue, 1), '同 issue 2/2')
  assert.equal(prRelationHint(standalone, 0), null)
})

// --- cross-view chip targets ---

test('cross-view chips jump to the other view and focus the item', () => {
  const model: BoardModel = {
    repo: { owner: 'acme', name: 'widgets', url: 'https://github.com/acme/widgets' },
    fetchedAt: '2026-12-07T00:00:00Z',
    stale: false,
    issues: [
      {
        kind: 'issue',
        number: 7,
        title: 'Issue',
        url: 'https://github.com/acme/widgets/issues/7',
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
        closedByPrs: [8],
        crossRepoRefs: [],
        updatedAt: '2026-12-01T00:00:00Z'
      }
    ],
    prs: [
      {
        kind: 'pr',
        number: 8,
        title: 'PR',
        url: 'https://github.com/acme/widgets/pull/8',
        state: 'open',
        status: 'open',
        reviewState: 'none',
        author: null,
        baseRef: 'main',
        headRef: 'feature',
        stack: null,
        closesIssues: [7],
        sameIssuePrs: [],
        crossRepoRefs: [],
        updatedAt: '2026-12-02T00:00:00Z'
      }
    ],
    issueGroups: [],
    prGroups: [],
    edges: [],
    issueFocus: {},
    prFocus: {},
    counts: { openIssues: 1, openPrs: 1, hiddenIssues: 0, hiddenPrs: 0 },
    empty: false,
    demo: false
  }

  const fromIssueView = emptyViewState()
  const toPr = jumpToPr(fromIssueView, model, 8)
  assert.equal(toPr.found, true)
  assert.equal(toPr.state.view, 'pr')
  assert.equal(toPr.state.layouts.pr, 'focus')
  assert.deepEqual(toPr.state.prFocus, { focus: 8, history: [8] })

  const fromPrView = { ...emptyViewState(), view: 'pr' as const }
  const toIssue = jumpToIssue(fromPrView, model, 7)
  assert.equal(toIssue.found, true)
  assert.equal(toIssue.state.view, 'issue')
  assert.equal(toIssue.state.layouts.issue, 'focus')
  assert.deepEqual(toIssue.state.issueFocus, { focus: 7, history: [7] })
})
