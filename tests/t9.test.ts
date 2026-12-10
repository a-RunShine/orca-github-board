import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { BoardError, BoardErrorCode } from '../src/worker/model.ts'
import { describeError } from '../src/ui/errors.ts'
import * as main from '../src/worker/main.ts'

const dirs: string[] = []
const restores: (() => void)[] = []

type FetchCall = {
  operationName: string
  variables: Record<string, unknown>
  authorization: string
}

type FetchAnswer = { status?: number; headers?: Record<string, string>; body?: unknown }

type WorkspaceRow = {
  id: string
  kind: 'worktree' | 'folder'
  name: string
  path: string
  branch: string | null
  hostId: string | null
}

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'ghboard-t9-'))
  dirs.push(dir)
  return dir
}

function git(cwd: string, ...args: string[]): void {
  execFileSync('git', args, { cwd, stdio: 'pipe' })
}

function workspace(path: string, name: string): WorkspaceRow {
  return { id: `w-${name}`, kind: 'worktree', name, path, branch: 'main', hostId: 'local' }
}

function workspaceWithRemote(remote: string, name = 'demo'): WorkspaceRow {
  const path = tempDir()
  git(path, 'init', '-q')
  git(path, 'remote', 'add', 'origin', remote)
  return workspace(path, name)
}

function hostFor(
  workspaces: WorkspaceRow[],
  options: {
    settings?: Record<string, unknown>
    secrets?: Record<string, string>
    focused?: WorkspaceRow | null
  } = {}
) {
  const host = mockHost({ settings: options.settings, secrets: options.secrets })
  const focused = options.focused === undefined ? workspaces[0] : options.focused
  host.respond('workspace.readContext', focused
    ? {
        workspaceId: focused.id,
        branch: focused.branch ?? 'main',
        displayName: focused.name,
        terminals: []
      }
    : null)
  host.respond('workspace.list', { workspaces, truncated: false })
  return host
}

function stubFetch(answer: (call: FetchCall) => FetchAnswer): FetchCall[] {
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

function emptyRepositoryAnswer(): FetchAnswer {
  return {
    body: {
      data: {
        repository: {
          issues: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [] },
          pullRequests: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: [] }
        }
      }
    }
  }
}

afterEach(() => {
  for (const restore of restores.splice(0)) restore()
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

// --- repository override ---

test('board.setRepoOverride persists the setting and the next board.get uses it', async () => {
  const workspace = workspaceWithRemote('https://github.com/acme/widgets.git')
  const calls = stubFetch(emptyRepositoryAnswer)
  const host = hostFor([workspace], { settings: { githubToken: 'test-token' } })
  const worker = await mountWorker(main, { host })

  const set = await worker.request('board.setRepoOverride', { repo: ' octo/hello ' })
  const result = await worker.request('board.get', {})

  assert.deepEqual(set, { ok: true })
  assert.equal(host.data().settings.repoOverride, 'octo/hello')
  assert.equal(result.ok, true)
  if (!result.ok) return
  assert.deepEqual(result.model.repo, {
    owner: 'octo',
    name: 'hello',
    url: 'https://github.com/octo/hello'
  })
  for (const call of calls) {
    assert.equal(call.variables.owner, 'octo')
    assert.equal(call.variables.name, 'hello')
  }
})

test('the repo override wins over the workspace git remote', async () => {
  const workspace = workspaceWithRemote('https://github.com/workspace/own.git')
  const calls = stubFetch(emptyRepositoryAnswer)
  const host = hostFor([workspace], {
    settings: { githubToken: 'test-token', repoOverride: 'acme/widgets' }
  })
  const worker = await mountWorker(main, { host })

  const result = await worker.request('board.get', {})

  assert.equal(result.ok, true)
  if (!result.ok) return
  assert.equal(result.model.repo.owner, 'acme')
  assert.equal(result.model.repo.name, 'widgets')
  assert.equal(calls[0].variables.owner, 'acme')
})

test('the repo override works when no workspace is open', async () => {
  stubFetch(emptyRepositoryAnswer)
  const host = hostFor([], {
    settings: { githubToken: 'test-token', repoOverride: 'acme/widgets' },
    focused: null
  })
  const worker = await mountWorker(main, { host })

  const result = await worker.request('board.get', {})

  assert.equal(result.ok, true)
  if (!result.ok) return
  assert.deepEqual(result.model.repo, {
    owner: 'acme',
    name: 'widgets',
    url: 'https://github.com/acme/widgets'
  })
})

test('a malformed repo override reports unknown instead of guessing', async () => {
  const workspace = workspaceWithRemote('https://github.com/acme/widgets.git')
  const host = hostFor([workspace], {
    settings: { githubToken: 'test-token', repoOverride: 'not-a-repo' }
  })
  const worker = await mountWorker(main, { host })

  const result = await worker.request('board.get', {})

  assert.equal(result.ok, false)
  if (result.ok) return
  assert.equal(result.error.code, 'unknown')
})

// --- repository picker data ---

test('board.listRepos returns only workspaces whose remote is a GitHub repository', async () => {
  const github = workspaceWithRemote('https://github.com/acme/widgets.git', 'widgets-ws')
  const sshGithub = workspaceWithRemote('git@github.com:octo/hello.git', 'hello-ws')
  const gitlab = workspaceWithRemote('git@gitlab.com:acme/thing.git', 'thing-ws')
  const noRemote = workspace(tempDir(), 'plain-ws')
  const notGit = workspace(tempDir(), 'folder-ws')
  const host = hostFor([github, sshGithub, gitlab, noRemote], {
    settings: { githubToken: 'test-token' }
  })
  const worker = await mountWorker(main, { host })

  const result = await worker.request('board.listRepos')

  assert.deepEqual(result, {
    repos: [
      {
        owner: 'acme',
        name: 'widgets',
        path: github.path,
        displayName: 'widgets-ws'
      },
      {
        owner: 'octo',
        name: 'hello',
        path: sshGithub.path,
        displayName: 'hello-ws'
      }
    ]
  })
  assert.equal(result.repos.some((repo) => repo.path === gitlab.path), false)
  assert.equal(result.repos.some((repo) => repo.path === noRemote.path), false)
  assert.equal(result.repos.some((repo) => repo.path === notGit.path), false)
})

test('board.listRepos returns an empty list when the workspace list is unavailable', async () => {
  const host = mockHost({ settings: {} })
  host.respond('workspace.list', { workspaces: [], truncated: true })
  const worker = await mountWorker(main, { host })

  assert.deepEqual(await worker.request('board.listRepos'), { repos: [] })
})

// --- stable worker error codes ---

test('board.get reports no_workspace when the host has no focused workspace', async () => {
  const host = hostFor([], { settings: { githubToken: 'test-token' }, focused: null })
  const worker = await mountWorker(main, { host })

  const result = await worker.request('board.get', {})

  assert.equal(result.ok, false)
  if (result.ok) return
  assert.equal(result.error.code, 'no_workspace')
})

test('board.get reports no_remote when the workspace has no git remote', async () => {
  const host = hostFor([workspace(tempDir(), 'plain')], {
    settings: { githubToken: 'test-token' }
  })
  const worker = await mountWorker(main, { host })

  const result = await worker.request('board.get', {})

  assert.equal(result.ok, false)
  if (result.ok) return
  assert.equal(result.error.code, 'no_remote')
})

test('board.get reports not_github_remote for a non-GitHub remote', async () => {
  const host = hostFor([workspaceWithRemote('git@gitlab.com:acme/thing.git')], {
    settings: { githubToken: 'test-token' }
  })
  const worker = await mountWorker(main, { host })

  const result = await worker.request('board.get', {})

  assert.equal(result.ok, false)
  if (result.ok) return
  assert.equal(result.error.code, 'not_github_remote')
})

test('board.get reports repo_not_found when GitHub cannot resolve the repository', async () => {
  const host = hostFor([workspaceWithRemote('https://github.com/acme/widgets.git')], {
    settings: { githubToken: 'test-token' }
  })
  stubFetch(() => ({ status: 404 }))
  const worker = await mountWorker(main, { host })

  const result = await worker.request('board.get', {})

  assert.equal(result.ok, false)
  if (result.ok) return
  assert.equal(result.error.code, 'repo_not_found')
})

// --- actionable UI mapping ---

const ERROR_CODES: BoardErrorCode[] = [
  'no_workspace',
  'no_remote',
  'not_github_remote',
  'no_token',
  'token_forbidden',
  'rate_limited',
  'network',
  'repo_not_found',
  'empty_repo',
  'unknown'
]

function errorOf(code: BoardErrorCode, extra: Partial<BoardError> = {}): BoardError {
  return { code, message: `synthetic ${code}`, ...extra }
}

test('every error code maps to an actionable state with retry', () => {
  const expected: Record<BoardErrorCode, string[]> = {
    no_workspace: ['repo-picker', 'retry'],
    no_remote: ['repo-picker', 'retry'],
    not_github_remote: ['repo-picker', 'retry'],
    repo_not_found: ['repo-picker', 'retry'],
    no_token: ['token-input', 'allow-gh', 'retry'],
    token_forbidden: ['token-input', 'retry'],
    rate_limited: ['wait', 'retry'],
    network: ['retry'],
    empty_repo: ['retry'],
    unknown: ['retry']
  }

  for (const code of ERROR_CODES) {
    const described = describeError(errorOf(code))
    assert.deepEqual([...described.actions].sort(), [...expected[code]].sort(), code)
    assert.ok(described.actions.includes('retry'), `${code} keeps retry`)
  }
})

test('token_forbidden names the scopes the token needs', () => {
  const described = describeError(errorOf('token_forbidden'))

  assert.match(described.detail, /repo/)
  assert.match(described.detail, /read:org/)
})

test('rate_limited tells the person how long to wait', () => {
  const described = describeError(errorOf('rate_limited', { retryAfterMs: 90_000 }))

  assert.ok(described.waitText, 'has wait text')
  assert.match(described.waitText ?? '', /1 分 30 秒/)
})

test('rate_limited without a reset time still keeps a retry action', () => {
  const described = describeError(errorOf('rate_limited'))

  assert.ok(described.waitText)
  assert.deepEqual([...described.actions].sort(), ['retry', 'wait'])
})

test('empty_repo is presented as an empty state, not an error', () => {
  const described = describeError(errorOf('empty_repo'))

  assert.equal(described.empty, true)
  assert.equal(described.title.includes('错误'), false)
})

test('no_remote, not_github_remote, and no_workspace explain local .scratch/ mode', () => {
  for (const code of ['no_remote', 'not_github_remote', 'no_workspace'] as const) {
    const described = describeError(errorOf(code))
    assert.match(described.detail, /\.scratch\//, code)
  }
})
