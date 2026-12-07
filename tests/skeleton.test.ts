import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as main from '../src/worker/main.ts'

const dirs: string[] = []
const fetchRestores: (() => void)[] = []

/** Answers both board queries with an empty repository unless nodes are given. */
function stubGraphQL(data: { issues?: unknown[]; prs?: unknown[] } = {}): void {
  const original = globalThis.fetch
  globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as { operationName?: string }
    const connection = (nodes: unknown[]) => ({
      pageInfo: { hasNextPage: false, endCursor: null },
      nodes
    })
    const repository =
      body.operationName === 'BoardPullRequests'
        ? { pullRequests: connection(data.prs ?? []) }
        : { issues: connection(data.issues ?? []) }
    return new Response(JSON.stringify({ data: { repository } }), {
      status: 200,
      headers: { 'content-type': 'application/json' }
    })
  }) as typeof fetch
  fetchRestores.push(() => {
    globalThis.fetch = original
  })
}

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'ghboard-test-'))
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

function repoWithCommit(remote: string): string {
  const path = workspaceWithRemote(remote).path
  git(path, '-c', 'user.email=test@example.com', '-c', 'user.name=Test', 'commit', '--allow-empty', '-m', 'init')
  return path
}

function hostFor(workspace: { id: string; path: string }, settings: Record<string, unknown> = {}) {
  const host = mockHost({ settings })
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

afterEach(() => {
  for (const restore of fetchRestores.splice(0)) restore()
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

test('board.get returns a model bound to the workspace GitHub repo', async () => {
  const workspace = workspaceWithRemote('https://github.com/acme/widgets.git')
  stubGraphQL()
  const worker = await mountWorker(main, {
    host: hostFor(workspace, { githubToken: 'test-token' })
  })

  const result = await worker.request('board.get', {})

  assert.equal(result.ok, true)
  if (!result.ok) return
  assert.deepEqual(result.model.repo, {
    owner: 'acme',
    name: 'widgets',
    url: 'https://github.com/acme/widgets'
  })
  assert.equal(result.model.empty, true)
  assert.equal(result.model.stale, false)
  assert.equal(result.model.demo, false)
  assert.deepEqual(result.model.issues, [])
  assert.deepEqual(result.model.prs, [])
  assert.deepEqual(result.model.issueGroups, [])
  assert.deepEqual(result.model.prGroups, [])
  assert.deepEqual(result.model.edges, [])
  assert.deepEqual(result.model.issueFocus, {})
  assert.deepEqual(result.model.prFocus, {})
  assert.deepEqual(result.model.counts, {
    openIssues: 0,
    openPrs: 0,
    hiddenIssues: 0,
    hiddenPrs: 0
  })
})

test('githubBoard.open creates the pointer file and opens it in the editor', async () => {
  const workspace = workspaceWithRemote('git@github.com:acme/widgets.git')
  const host = hostFor(workspace)
  host.respond('editor.open', { opened: true })
  const worker = await mountWorker(main, { host })
  const pointer = join(workspace.path, '.orca', 'board.ghboard')

  const result = await worker.command('githubBoard.open')

  assert.deepEqual(result, { ok: true, path: join('.orca', 'board.ghboard') })
  assert.equal(readFileSync(pointer, 'utf8'), '{"orcaGithubBoard":1}\n')
  assert.deepEqual(host.callsOf('editor.open'), [
    { workspaceId: 'w1', path: join('.orca', 'board.ghboard') }
  ])
})

test('githubBoard.open reuses an existing pointer file instead of overwriting it', async () => {
  const workspace = workspaceWithRemote('https://github.com/acme/widgets.git')
  const pointer = join(workspace.path, '.orca', 'board.ghboard')
  mkdirSync(join(workspace.path, '.orca'), { recursive: true })
  writeFileSync(pointer, '{"orcaGithubBoard":1,"kept":true}\n')
  const host = hostFor(workspace)
  host.respond('editor.open', { opened: true })
  const worker = await mountWorker(main, { host })

  const result = await worker.command('githubBoard.open')

  assert.equal(result.ok, true)
  assert.equal(readFileSync(pointer, 'utf8'), '{"orcaGithubBoard":1,"kept":true}\n')
  assert.deepEqual(host.callsOf('editor.open'), [
    { workspaceId: 'w1', path: join('.orca', 'board.ghboard') }
  ])
})

test('board.get resolves a linked worktree through the main repository remote', async () => {
  const mainRepo = repoWithCommit('https://github.com/acme/widgets.git')
  const worktree = join(tempDir(), 'feature')
  git(mainRepo, 'worktree', 'add', '-q', worktree, '-b', 'feature')
  stubGraphQL()
  const host = hostFor({ id: 'w2', path: worktree }, { githubToken: 'test-token' })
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

test('board.get accepts ssh remotes', async () => {
  const workspace = workspaceWithRemote('ssh://git@github.com/acme/widgets.git')
  stubGraphQL()
  const worker = await mountWorker(main, {
    host: hostFor(workspace, { githubToken: 'test-token' })
  })

  const result = await worker.request('board.get', {})

  assert.equal(result.ok, true)
  if (!result.ok) return
  assert.equal(result.model.repo.name, 'widgets')
})

test('board.get reports no_remote when the workspace has no git remote', async () => {
  const path = tempDir()
  git(path, 'init', '-q')
  const worker = await mountWorker(main, { host: hostFor({ id: 'w1', path }) })

  const result = await worker.request('board.get', {})

  assert.equal(result.ok, false)
  if (result.ok) return
  assert.equal(result.error.code, 'no_remote')
})

test('board.get reports not_github_remote for another host', async () => {
  const workspace = workspaceWithRemote('https://gitlab.com/acme/widgets.git')
  const worker = await mountWorker(main, { host: hostFor(workspace) })

  const result = await worker.request('board.get', {})

  assert.equal(result.ok, false)
  if (result.ok) return
  assert.equal(result.error.code, 'not_github_remote')
})

test('repoOverride replaces the workspace remote', async () => {
  const workspace = workspaceWithRemote('https://gitlab.com/acme/widgets.git')
  stubGraphQL()
  const worker = await mountWorker(main, {
    host: hostFor(workspace, { repoOverride: 'octo/demo', githubToken: 'test-token' })
  })

  const result = await worker.request('board.get', {})

  assert.equal(result.ok, true)
  if (!result.ok) return
  assert.deepEqual(result.model.repo, {
    owner: 'octo',
    name: 'demo',
    url: 'https://github.com/octo/demo'
  })
})

test('board.get reports no_workspace when nothing is focused', async () => {
  const host = mockHost({ settings: {} })
  host.respond('workspace.readContext', null)
  const worker = await mountWorker(main, { host })

  const result = await worker.request('board.get', {})

  assert.equal(result.ok, false)
  if (result.ok) return
  assert.equal(result.error.code, 'no_workspace')
})

test('the open command and demo mode issue no network request', async () => {
  const workspace = workspaceWithRemote('https://github.com/acme/widgets.git')
  const host = hostFor(workspace)
  host.respond('editor.open', { opened: true })
  const worker = await mountWorker(main, { host })
  const originalFetch = globalThis.fetch
  let calls = 0
  globalThis.fetch = (async () => {
    calls += 1
    throw new Error('network disabled in this test')
  }) as typeof fetch

  try {
    const demo = await worker.request('board.get', { demo: true })
    const opened = await worker.command('githubBoard.open')
    assert.equal(demo.ok, true)
    if (demo.ok) assert.equal(demo.model.demo, true)
    assert.equal((opened as { ok: boolean }).ok, true)
  } finally {
    globalThis.fetch = originalFetch
  }
  assert.equal(calls, 0)
})

test('the manifest declares both entries, the command, settings and five capabilities', () => {
  const manifest = JSON.parse(
    readFileSync(new URL('../orca-plugin.json', import.meta.url), 'utf8')
  ) as {
    execution: string
    main: string
    contributes: {
      panels: { id: string; entry: string; ui: string }[]
      customEditors: { id: string; entry: string; extensions: string[] }[]
      commands: { id: string }[]
      newFiles: { id: string; title: string; extension: string }[]
      settings: { key: string }[]
    }
    capabilities: { kind: string }[]
  }

  assert.equal(manifest.execution, 'trusted-worker')
  assert.equal(manifest.main, 'src/worker/main.ts')
  assert.deepEqual(manifest.contributes.panels.map((panel) => panel.id), ['board'])
  assert.equal(manifest.contributes.panels[0].entry, 'src/panel.ts')
  assert.equal(manifest.contributes.panels[0].ui, 'html')
  assert.deepEqual(manifest.contributes.customEditors.map((editor) => editor.extensions), [['.ghboard']])
  assert.equal(manifest.contributes.customEditors[0].entry, 'src/editor.ts')
  assert.deepEqual(manifest.contributes.commands.map((command) => command.id), [
    'githubBoard.open',
    'githubBoard.refresh'
  ])
  assert.deepEqual(manifest.contributes.newFiles, [
    { id: 'board', title: '新建 GitHub 关系看板', extension: '.ghboard' }
  ])
  assert.deepEqual(manifest.contributes.settings.map((setting) => setting.key).sort(), [
    'allowGhToken',
    'githubToken',
    'refreshIntervalMinutes',
    'repoOverride',
    'showClosed'
  ])
  assert.deepEqual(manifest.capabilities.map((capability) => capability.kind).sort(), [
    'secrets:own',
    'settings:own',
    'storage:own',
    'workspace:read',
    'workspace:write'
  ])
})
