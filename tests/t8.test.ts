import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as main from '../src/worker/main.ts'

const dirs: string[] = []
const restores: (() => void)[] = []

type FetchCall = {
  operationName: string
  variables: Record<string, unknown>
}

type FetchAnswer = {
  status?: number
  headers?: Record<string, string>
  body?: unknown
}

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'ghboard-t8-'))
  dirs.push(dir)
  return dir
}

function git(cwd: string, ...args: string[]): void {
  execFileSync('git', args, { cwd, stdio: 'pipe' })
}

function workspaceWithRemote(remote: string, name = 'demo'): { id: string; path: string } {
  const path = tempDir()
  git(path, 'init', '-q')
  git(path, 'remote', 'add', 'origin', remote)
  return { id: 'w1', name, path }
}

type Workspace = { id: string; name?: string; path: string }

function pointAt(host: ReturnType<typeof mockHost>, workspace: Workspace): void {
  host.respond('workspace.readContext', {
    workspaceId: workspace.id,
    branch: 'main',
    displayName: workspace.name ?? 'demo',
    terminals: []
  })
  host.respond('workspace.list', {
    workspaces: [
      {
        id: workspace.id,
        kind: 'worktree',
        name: workspace.name ?? 'demo',
        path: workspace.path,
        branch: 'main',
        hostId: 'local'
      }
    ],
    truncated: false
  })
}

function hostFor(workspace: Workspace, settings: Record<string, unknown> = {}) {
  const host = mockHost({ settings: { githubToken: 'test-token', ...settings } })
  pointAt(host, workspace)
  return host
}

/** Stubs fetch and records each GraphQL call; restore happens in afterEach. */
function stubFetch(answer: (call: FetchCall) => FetchAnswer | Promise<FetchAnswer>): FetchCall[] {
  const original = globalThis.fetch
  const calls: FetchCall[] = []
  globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as {
      operationName?: string
      variables?: Record<string, unknown>
    }
    const call: FetchCall = {
      operationName: String(body.operationName ?? ''),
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

function issueNode(number: number, title: string): Record<string, unknown> {
  return {
    number,
    title,
    url: `https://github.com/acme/widgets/issues/${number}`,
    state: 'OPEN',
    stateReason: null,
    updatedAt: '2026-12-01T10:00:00Z',
    assignees: { nodes: [{ login: 'alice', name: 'Alice' }] },
    labels: { nodes: [] },
    parent: null,
    subIssues: { nodes: [] },
    issueType: null
  }
}

function cacheOf(host: ReturnType<typeof mockHost>, key: string): unknown {
  return host.data().storage[key]
}

afterEach(() => {
  for (const restore of restores.splice(0)) restore()
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

// --- cache hit / TTL / explicit refresh ---

test('a fresh cache answers the second board.get without calling GitHub', async () => {
  const workspace = workspaceWithRemote('https://github.com/acme/widgets.git')
  const calls = stubFetch(() => repositoryAnswer({ issues: [issueNode(1, 'Cached issue')] }))
  const host = hostFor(workspace)
  const worker = await mountWorker(main, { host })

  const first = await worker.request('board.get', {})
  assert.equal(first.ok, true)
  const callsAfterFirst = calls.length
  assert.equal(callsAfterFirst, 2)

  const second = await worker.request('board.get', {})

  assert.equal(second.ok, true)
  if (!second.ok) return
  assert.equal(calls.length, callsAfterFirst)
  assert.equal(second.model.stale, false)
  assert.deepEqual(second.model.issues.map((issue) => issue.number), [1])
  assert.ok(cacheOf(host, 'board.cache.acme.widgets.open'))
})

test('an expired cache is refetched', async () => {
  const workspace = workspaceWithRemote('https://github.com/acme/widgets.git')
  const calls = stubFetch(() => repositoryAnswer({ issues: [issueNode(1, 'Issue')] }))
  const host = hostFor(workspace, { refreshIntervalMinutes: 1 })
  const worker = await mountWorker(main, { host })

  await worker.request('board.get', {})
  const callsAfterFirst = calls.length

  const realNow = Date.now
  Date.now = () => realNow() + 2 * 60 * 1000
  restores.push(() => {
    Date.now = realNow
  })

  const second = await worker.request('board.get', {})

  assert.equal(second.ok, true)
  assert.ok(calls.length > callsAfterFirst)
})

test('refresh: true skips a fresh cache and requests again', async () => {
  const workspace = workspaceWithRemote('https://github.com/acme/widgets.git')
  const calls = stubFetch(() => repositoryAnswer({ issues: [issueNode(1, 'Issue')] }))
  const host = hostFor(workspace)
  const worker = await mountWorker(main, { host })

  await worker.request('board.get', {})
  const callsAfterFirst = calls.length

  const second = await worker.request('board.get', { refresh: true })

  assert.equal(second.ok, true)
  assert.equal(calls.length, callsAfterFirst + 2)
})

test('the open and all caches are kept apart', async () => {
  const workspace = workspaceWithRemote('https://github.com/acme/widgets.git')
  const calls = stubFetch(() => repositoryAnswer({ issues: [issueNode(1, 'Issue')] }))
  const host = hostFor(workspace)
  const worker = await mountWorker(main, { host })

  await worker.request('board.get', {})
  const callsAfterOpen = calls.length
  await worker.request('board.get', { includeClosed: true })
  const callsAfterAll = calls.length
  assert.ok(callsAfterAll > callsAfterOpen)

  await worker.request('board.get', { includeClosed: true })

  assert.equal(calls.length, callsAfterAll)
  assert.ok(cacheOf(host, 'board.cache.acme.widgets.open'))
  assert.ok(cacheOf(host, 'board.cache.acme.widgets.all'))
})

// --- stale fallback ---

test('a failed refresh keeps the old data, marks it stale and records the error', async () => {
  const workspace = workspaceWithRemote('https://github.com/acme/widgets.git')
  let fail = false
  stubFetch(() => {
    if (fail) throw new TypeError('fetch failed')
    return repositoryAnswer({ issues: [issueNode(7, 'Kept issue')] })
  })
  const host = hostFor(workspace)
  const worker = await mountWorker(main, { host })

  const first = await worker.request('board.get', {})
  assert.equal(first.ok, true)
  if (!first.ok) return

  fail = true
  const second = await worker.request('board.get', { refresh: true })

  assert.equal(second.ok, true)
  if (!second.ok) return
  assert.equal(second.model.stale, true)
  assert.equal(second.model.lastError?.code, 'network')
  assert.equal(second.model.lastError?.message, '连不上 GitHub，请检查网络后重试。')
  assert.deepEqual(second.model.issues.map((issue) => issue.number), [7])
  assert.equal(second.model.fetchedAt, first.model.fetchedAt)
  assert.ok(cacheOf(host, 'board.cache.acme.widgets.open'))
})

test('a failed refresh without a cache reports the error', async () => {
  const workspace = workspaceWithRemote('https://github.com/acme/widgets.git')
  stubFetch(() => {
    throw new TypeError('fetch failed')
  })
  const host = hostFor(workspace)
  const worker = await mountWorker(main, { host })

  const result = await worker.request('board.get', {})

  assert.equal(result.ok, false)
  if (result.ok) return
  assert.equal(result.error.code, 'network')
})

test('a rate limit without a cache carries retryAfterMs', async () => {
  const workspace = workspaceWithRemote('https://github.com/acme/widgets.git')
  const resetSeconds = Math.floor(Date.now() / 1000) + 90
  stubFetch(() => ({
    status: 403,
    headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(resetSeconds) }
  }))
  const host = hostFor(workspace)
  const worker = await mountWorker(main, { host })

  const result = await worker.request('board.get', {})

  assert.equal(result.ok, false)
  if (result.ok) return
  assert.equal(result.error.code, 'rate_limited')
  assert.ok((result.error.retryAfterMs ?? 0) > 0)
})

// --- repository isolation ---

test('caches do not leak between repositories', async () => {
  const alpha = workspaceWithRemote('https://github.com/acme/alpha.git', 'alpha')
  const beta = workspaceWithRemote('https://github.com/acme/beta.git', 'beta')
  const calls = stubFetch((call) => {
    const name = String(call.variables.name)
    return repositoryAnswer({
      issues: [issueNode(name === 'alpha' ? 1 : 2, name === 'alpha' ? 'Alpha' : 'Beta')]
    })
  })
  const host = hostFor(alpha)
  const worker = await mountWorker(main, { host })

  const firstAlpha = await worker.request('board.get', {})
  assert.equal(firstAlpha.ok, true)
  const callsAfterAlpha = calls.length

  pointAt(host, beta)
  const firstBeta = await worker.request('board.get', {})
  assert.equal(firstBeta.ok, true)
  if (!firstBeta.ok) return
  assert.equal(firstBeta.model.repo.name, 'beta')
  assert.deepEqual(firstBeta.model.issues.map((issue) => issue.number), [2])
  assert.equal(calls.length, callsAfterAlpha + 2)

  pointAt(host, alpha)
  const cachedAlpha = await worker.request('board.get', {})

  assert.equal(cachedAlpha.ok, true)
  if (!cachedAlpha.ok) return
  assert.equal(calls.length, callsAfterAlpha + 2)
  assert.equal(cachedAlpha.model.repo.name, 'alpha')
  assert.deepEqual(cachedAlpha.model.issues.map((issue) => issue.number), [1])
  assert.ok(cacheOf(host, 'board.cache.acme.alpha.open'))
  assert.ok(cacheOf(host, 'board.cache.acme.beta.open'))
})
