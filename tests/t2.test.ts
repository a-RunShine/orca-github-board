import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { resolveToken } from '../src/worker/auth.ts'
import * as main from '../src/worker/main.ts'

const dirs: string[] = []
const restores: (() => void)[] = []

type FetchCall = {
  operationName: string
  variables: Record<string, unknown>
  authorization: string
}

type FetchAnswer = {
  status?: number
  headers?: Record<string, string>
  body?: unknown
}

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'ghboard-t2-'))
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

function hostFor(
  workspace: { id: string; path: string },
  options: { settings?: Record<string, unknown>; secrets?: Record<string, string> } = {}
) {
  const host = mockHost({ settings: options.settings, secrets: options.secrets })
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

/** Stubs fetch and records each GraphQL call; restore happens in afterEach. */
function stubFetch(
  answer: (call: FetchCall) => FetchAnswer | Promise<FetchAnswer>
): FetchCall[] {
  const original = globalThis.fetch
  const calls: FetchCall[] = []
  globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as {
      operationName?: string
      variables?: Record<string, unknown>
    }
    const headers = new Headers(init?.headers)
    const call: FetchCall = {
      operationName: String(body.operationName ?? ''),
      variables: body.variables ?? {},
      authorization: headers.get('authorization') ?? ''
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

function connection(nodes: unknown[], pageInfo: { hasNextPage: boolean; endCursor: string | null } = {
  hasNextPage: false,
  endCursor: null
}) {
  return { pageInfo, nodes }
}

/** Answers both operations with the given nodes. */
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

function issueNode(
  number: number,
  title: string,
  state: 'OPEN' | 'CLOSED' = 'OPEN',
  extra: Record<string, unknown> = {}
): Record<string, unknown> {
  return {
    number,
    title,
    url: `https://github.com/acme/widgets/issues/${number}`,
    state,
    stateReason: null,
    updatedAt: '2026-12-01T10:00:00Z',
    assignees: { nodes: [{ login: 'alice', name: 'Alice' }] },
    labels: { nodes: [{ name: 'bug', color: 'd73a4a' }] },
    parent: null,
    subIssues: { nodes: [] },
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
    url: `https://github.com/acme/widgets/pull/${number}`,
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

function fakeOrca(settings: Record<string, unknown>, secrets: Record<string, string> = {}) {
  return {
    settings: { get: async (key: string) => settings[key] },
    secrets: { get: async (key: string) => secrets[key] ?? null }
  } as unknown as Parameters<typeof resolveToken>[0]
}

afterEach(() => {
  for (const restore of restores.splice(0)) restore()
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

// --- repository resolution ---

test('board.get accepts scp-style ssh remotes', async () => {
  const workspace = workspaceWithRemote('git@github.com:acme/widgets.git')
  stubFetch(() => ({ body: { data: { repository: { issues: connection([]), pullRequests: connection([]) } } } }))
  const worker = await mountWorker(main, {
    host: hostFor(workspace, { settings: { githubToken: 'test-token' } })
  })

  const result = await worker.request('board.get', {})

  assert.equal(result.ok, true)
  if (!result.ok) return
  assert.deepEqual(result.model.repo, {
    owner: 'acme',
    name: 'widgets',
    url: 'https://github.com/acme/widgets'
  })
})

test('board.get reports not_github_remote for a gitlab ssh remote', async () => {
  const workspace = workspaceWithRemote('git@gitlab.com:acme/widgets.git')
  const worker = await mountWorker(main, { host: hostFor(workspace) })

  const result = await worker.request('board.get', {})

  assert.equal(result.ok, false)
  if (result.ok) return
  assert.equal(result.error.code, 'not_github_remote')
})

test('board.get reports no_remote for a directory that is not a git repository', async () => {
  const workspace = { id: 'w1', path: tempDir() }
  const worker = await mountWorker(main, { host: hostFor(workspace) })

  const result = await worker.request('board.get', {})

  assert.equal(result.ok, false)
  if (result.ok) return
  assert.equal(result.error.code, 'no_remote')
})

// --- token priority ---

test('the settings token wins over the stored secret', async () => {
  const workspace = workspaceWithRemote('https://github.com/acme/widgets.git')
  const calls = stubFetch(() => ({
    body: { data: { repository: { issues: connection([]), pullRequests: connection([]) } } }
  }))
  const host = hostFor(workspace, {
    settings: { githubToken: 'settings-token' },
    secrets: { githubToken: 'secret-token' }
  })
  const worker = await mountWorker(main, { host })

  const result = await worker.request('board.get', {})

  assert.equal(result.ok, true)
  assert.equal(calls.length, 4)
  for (const call of calls) assert.equal(call.authorization, 'Bearer settings-token')
})

test('the stored secret is used when no settings token exists', async () => {
  const workspace = workspaceWithRemote('https://github.com/acme/widgets.git')
  const calls = stubFetch(() => ({
    body: { data: { repository: { issues: connection([]), pullRequests: connection([]) } } }
  }))
  const worker = await mountWorker(main, {
    host: hostFor(workspace, { secrets: { githubToken: 'secret-token' } })
  })

  const result = await worker.request('board.get', {})

  assert.equal(result.ok, true)
  assert.equal(calls.length, 4)
  for (const call of calls) assert.equal(call.authorization, 'Bearer secret-token')
})

test('board.get returns no_token without a token and does not call GitHub', async () => {
  const workspace = workspaceWithRemote('https://github.com/acme/widgets.git')
  const calls = stubFetch(() => ({ body: {} }))
  const host = hostFor(workspace)
  const worker = await mountWorker(main, { host })

  const result = await worker.request('board.get', {})

  assert.equal(result.ok, false)
  if (result.ok) return
  assert.equal(result.error.code, 'no_token')
  assert.equal(calls.length, 0)
  assert.deepEqual(host.data().storage, {})
})

test('the gh token is read only after allowGhToken is enabled', async () => {
  let ran = false
  const denied = await resolveToken(fakeOrca({ allowGhToken: false }), {
    execGhToken: async () => {
      ran = true
      return 'gh-token'
    }
  })
  assert.equal(denied.ok, false)
  if (!denied.ok) assert.equal(denied.error.code, 'no_token')
  assert.equal(ran, false)

  const allowed = await resolveToken(fakeOrca({ allowGhToken: true }), {
    execGhToken: async () => 'gh-token'
  })
  assert.equal(allowed.ok, true)
  if (allowed.ok) assert.equal(allowed.token, 'gh-token')
})

test('a settings token is used before the gh CLI is ever consulted', async () => {
  let ran = false
  const resolved = await resolveToken(fakeOrca({ githubToken: 'settings-token', allowGhToken: true }), {
    execGhToken: async () => {
      ran = true
      return 'gh-token'
    }
  })

  assert.equal(resolved.ok, true)
  if (resolved.ok) assert.equal(resolved.token, 'settings-token')
  assert.equal(ran, false)
})

test('the token never reaches logs, storage or the pointer file', async () => {
  const workspace = workspaceWithRemote('https://github.com/acme/widgets.git')
  stubFetch(() => ({
    body: { data: { repository: { issues: connection([]), pullRequests: connection([]) } } }
  }))
  const host = hostFor(workspace, { settings: { githubToken: 'super-secret-token' } })
  host.respond('editor.open', { opened: true })
  const worker = await mountWorker(main, { host })

  const result = await worker.request('board.get', {})
  await worker.command('githubBoard.open')

  assert.equal(result.ok, true)
  assert.equal(worker.logs.some((line) => line.includes('super-secret-token')), false)
  assert.equal(JSON.stringify(host.data().storage).includes('super-secret-token'), false)
  assert.equal(
    readFileSync(join(workspace.path, '.orca', 'board.ghboard'), 'utf8').includes(
      'super-secret-token'
    ),
    false
  )
})

test('board.setDemo persists the flag and board.get honours it without a token', async () => {
  const workspace = workspaceWithRemote('https://github.com/acme/widgets.git')
  const calls = stubFetch(() => ({ body: {} }))
  const host = hostFor(workspace)
  const worker = await mountWorker(main, { host })

  const set = await worker.request('board.setDemo', { on: true })
  const result = await worker.request('board.get', {})

  assert.deepEqual(set, { ok: true })
  assert.equal(host.data().storage.demo, true)
  assert.equal(result.ok, true)
  if (!result.ok) return
  assert.equal(result.model.demo, true)
  assert.equal(calls.length, 0)
})

// --- flat model ---

test('board.get returns open issues and pull requests as a flat model', async () => {
  const workspace = workspaceWithRemote('https://github.com/acme/widgets.git')
  stubFetch((call) =>
    call.operationName === 'BoardIssues'
      ? {
          body: {
            data: {
              repository: {
                issues: connection([
                  issueNode(12, 'Fix login', 'OPEN', {
                    assignees: { nodes: [{ login: 'alice', name: 'Alice' }] },
                    labels: { nodes: [{ name: 'bug', color: 'd73a4a' }] },
                    parent: { number: 10 },
                    subIssues: { nodes: [{ number: 14 }] }
                  }),
                  issueNode(13, 'Write docs')
                ])
              }
            }
          }
        }
      : {
          body: {
            data: {
              repository: {
                pullRequests: connection([
                  prNode(20, 'Login fix', 'OPEN', {
                    reviewDecision: 'REVIEW_REQUIRED',
                    author: { login: 'bob', name: 'Bob' },
                    baseRefName: 'main',
                    headRefName: 'fix-login',
                    closingIssuesReferences: { nodes: [{ number: 12 }] }
                  })
                ])
              }
            }
          }
        }
  )
  const worker = await mountWorker(main, {
    host: hostFor(workspace, { settings: { githubToken: 'test-token' } })
  })

  const result = await worker.request('board.get', {})

  assert.equal(result.ok, true)
  if (!result.ok) return
  const model = result.model
  assert.equal(model.repo.name, 'widgets')
  assert.equal(model.empty, false)
  assert.equal(model.demo, false)
  assert.equal(model.stale, false)
  assert.equal(Number.isNaN(Date.parse(model.fetchedAt)), false)
  assert.deepEqual(model.counts, {
    openIssues: 2,
    openPrs: 1,
    hiddenIssues: 0,
    hiddenPrs: 0
  })

  assert.equal(model.issues.length, 2)
  const first = model.issues[0]
  assert.equal(first.kind, 'issue')
  assert.equal(first.number, 12)
  assert.equal(first.title, 'Fix login')
  assert.equal(first.state, 'open')
  // PR 20 closes this issue and is waiting for review, so the issue is in review.
  assert.equal(first.workState, 'in_review')
  assert.deepEqual(first.assignees, [{ login: 'alice', name: 'Alice' }])
  assert.deepEqual(first.labels, [{ name: 'bug', color: 'd73a4a' }])
  assert.equal(first.parent, 10)
  assert.deepEqual(first.subIssues, [14])

  assert.equal(model.prs.length, 1)
  const pr = model.prs[0]
  assert.equal(pr.kind, 'pr')
  assert.equal(pr.number, 20)
  assert.equal(pr.state, 'open')
  assert.equal(pr.status, 'review')
  assert.equal(pr.reviewState, 'pending')
  assert.deepEqual(pr.author, { login: 'bob', name: 'Bob' })
  assert.equal(pr.baseRef, 'main')
  assert.equal(pr.headRef, 'fix-login')
  assert.deepEqual(pr.closesIssues, [12])
  assert.equal(pr.stack, null)
})

test('closed issues and merged or closed pull requests are hidden by default', async () => {
  const workspace = workspaceWithRemote('https://github.com/acme/widgets.git')
  stubFetch(() =>
    repositoryAnswer({
      issues: [issueNode(1, 'Open work', 'OPEN'), issueNode(2, 'Done work', 'CLOSED')],
      prs: [
        prNode(10, 'Open PR', 'OPEN'),
        prNode(11, 'Merged PR', 'MERGED'),
        prNode(12, 'Closed PR', 'CLOSED')
      ]
    })
  )
  const worker = await mountWorker(main, {
    host: hostFor(workspace, { settings: { githubToken: 'test-token' } })
  })

  const hidden = await worker.request('board.get', {})
  assert.equal(hidden.ok, true)
  if (!hidden.ok) return
  assert.deepEqual(hidden.model.issues.map((issue) => issue.number), [1])
  assert.deepEqual(hidden.model.prs.map((pr) => pr.number), [10])
  assert.deepEqual(hidden.model.counts, {
    openIssues: 1,
    openPrs: 1,
    hiddenIssues: 1,
    hiddenPrs: 2
  })

  const shown = await worker.request('board.get', { includeClosed: true })
  assert.equal(shown.ok, true)
  if (!shown.ok) return
  assert.deepEqual(shown.model.issues.map((issue) => issue.number), [1, 2])
  assert.equal(shown.model.issues[1].state, 'closed')
  assert.equal(shown.model.issues[1].workState, 'closed')
  assert.deepEqual(shown.model.prs.map((pr) => pr.number), [10, 11, 12])
  assert.deepEqual(shown.model.prs.map((pr) => pr.status), ['open', 'merged', 'closed'])
  assert.deepEqual(shown.model.counts, {
    openIssues: 1,
    openPrs: 1,
    hiddenIssues: 0,
    hiddenPrs: 0
  })
})

test('board.get paginates issues and pull requests through endCursor', async () => {
  const workspace = workspaceWithRemote('https://github.com/acme/widgets.git')
  const calls = stubFetch((call) => {
    const secondPage = call.variables.cursor === 'cursor-1'
    if (call.operationName === 'BoardIssues') {
      return {
        body: {
          data: {
            repository: {
              issues: secondPage
                ? connection([issueNode(2, 'Second page')])
                : connection([issueNode(1, 'First page')], {
                    hasNextPage: true,
                    endCursor: 'cursor-1'
                  })
            }
          }
        }
      }
    }
    return {
      body: {
        data: {
          repository: {
            pullRequests: secondPage
              ? connection([prNode(11, 'Second PR page')])
              : connection([prNode(10, 'First PR page')], {
                  hasNextPage: true,
                  endCursor: 'cursor-1'
                })
          }
        }
      }
    }
  })
  const worker = await mountWorker(main, {
    host: hostFor(workspace, { settings: { githubToken: 'test-token' } })
  })

  const result = await worker.request('board.get', {})

  assert.equal(result.ok, true)
  if (!result.ok) return
  assert.deepEqual(result.model.issues.map((issue) => issue.number), [1, 2])
  assert.deepEqual(result.model.prs.map((pr) => pr.number), [10, 11])
  assert.equal(calls.filter((call) => call.operationName === 'BoardIssues').length, 2)
  assert.equal(calls.filter((call) => call.operationName === 'BoardPullRequests').length, 2)
  // Core issue, core PR and stack pages all follow the cursor; the relation query degraded.
  assert.equal(calls.filter((call) => call.variables.cursor === 'cursor-1').length, 3)
})

// --- error mapping ---

test('a 401 maps to no_token', async () => {
  const workspace = workspaceWithRemote('https://github.com/acme/widgets.git')
  stubFetch(() => ({ status: 401 }))
  const worker = await mountWorker(main, {
    host: hostFor(workspace, { settings: { githubToken: 'expired' } })
  })

  const result = await worker.request('board.get', {})

  assert.equal(result.ok, false)
  if (result.ok) return
  assert.equal(result.error.code, 'no_token')
})

test('a 403 with an exhausted rate limit maps to rate_limited with retryAfterMs', async () => {
  const workspace = workspaceWithRemote('https://github.com/acme/widgets.git')
  const resetSeconds = Math.floor(Date.now() / 1000) + 60
  stubFetch(() => ({
    status: 403,
    headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(resetSeconds) }
  }))
  const worker = await mountWorker(main, {
    host: hostFor(workspace, { settings: { githubToken: 'test-token' } })
  })

  const result = await worker.request('board.get', {})

  assert.equal(result.ok, false)
  if (result.ok) return
  assert.equal(result.error.code, 'rate_limited')
  assert.ok((result.error.retryAfterMs ?? 0) > 0)
})

test('a plain 403 maps to token_forbidden', async () => {
  const workspace = workspaceWithRemote('https://github.com/acme/widgets.git')
  stubFetch(() => ({ status: 403, headers: { 'x-ratelimit-remaining': '42' } }))
  const worker = await mountWorker(main, {
    host: hostFor(workspace, { settings: { githubToken: 'test-token' } })
  })

  const result = await worker.request('board.get', {})

  assert.equal(result.ok, false)
  if (result.ok) return
  assert.equal(result.error.code, 'token_forbidden')
})

test('a 404 maps to repo_not_found', async () => {
  const workspace = workspaceWithRemote('https://github.com/acme/widgets.git')
  stubFetch(() => ({ status: 404 }))
  const worker = await mountWorker(main, {
    host: hostFor(workspace, { settings: { githubToken: 'test-token' } })
  })

  const result = await worker.request('board.get', {})

  assert.equal(result.ok, false)
  if (result.ok) return
  assert.equal(result.error.code, 'repo_not_found')
})

test('a GraphQL NOT_FOUND error maps to repo_not_found', async () => {
  const workspace = workspaceWithRemote('https://github.com/acme/widgets.git')
  stubFetch(() => ({
    body: {
      errors: [
        { type: 'NOT_FOUND', message: 'Could not resolve to a Repository with the name acme/widgets.' }
      ]
    }
  }))
  const worker = await mountWorker(main, {
    host: hostFor(workspace, { settings: { githubToken: 'test-token' } })
  })

  const result = await worker.request('board.get', {})

  assert.equal(result.ok, false)
  if (result.ok) return
  assert.equal(result.error.code, 'repo_not_found')
})

test('a network failure maps to network instead of throwing', async () => {
  const workspace = workspaceWithRemote('https://github.com/acme/widgets.git')
  const original = globalThis.fetch
  globalThis.fetch = (async () => {
    throw new TypeError('fetch failed')
  }) as typeof fetch
  restores.push(() => {
    globalThis.fetch = original
  })
  const worker = await mountWorker(main, {
    host: hostFor(workspace, { settings: { githubToken: 'test-token' } })
  })

  const result = await worker.request('board.get', {})

  assert.equal(result.ok, false)
  if (result.ok) return
  assert.equal(result.error.code, 'network')
})
