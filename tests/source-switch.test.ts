import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { dataSourceStorageKey } from '../src/storage-keys.ts'
import * as main from '../src/worker/main.ts'

const dirs: string[] = []

function tempWorkspace(): string {
  const dir = mkdtempSync(join(tmpdir(), 'ghboard-source-'))
  dirs.push(dir)
  return dir
}

function writeDoc(path: string, content: string): void {
  mkdirSync(join(path, '..'), { recursive: true })
  writeFileSync(path, content, 'utf8')
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function hostWithWorkspaces(
  workspaces: { id: string; path: string; name?: string; branch?: string }[],
  activeId: string,
  settings: Record<string, unknown> = {}
) {
  const active = workspaces.find((w) => w.id === activeId) ?? workspaces[0]
  const host = mockHost({ settings })
  host.respond('workspace.readContext', {
    workspaceId: active?.id,
    branch: active?.branch ?? 'main',
    displayName: active?.name ?? 'ws',
    terminals: []
  })
  host.respond('workspace.list', {
    workspaces: workspaces.map((w) => ({
      id: w.id,
      kind: 'folder' as const,
      name: w.name ?? 'ws',
      path: w.path,
      branch: w.branch ?? null,
      hostId: 'local'
    })),
    truncated: false
  })
  return host
}

test('board.setDataSource persists per-workspace preference and isolates repoOverride in local mode', async () => {
  const ws = tempWorkspace()
  writeDoc(
    join(ws, '.scratch', 'auth', 'issues', '01-login.md'),
    '# 01: Local Login\n\nStatus: ready-for-agent\n'
  )

  const host = hostWithWorkspaces([{ id: 'w-1', path: ws, name: 'my-app' }], 'w-1', {
    repoOverride: 'acme/widgets'
  })
  const worker = await mountWorker(main, { host })

  const switched = await worker.request('board.setDataSource', { source: 'local' })
  assert.equal(switched.ok, true)
  assert.equal(switched.source, 'local')
  assert.equal(switched.workspaceId, 'w-1')
  assert.equal(host.data().storage[dataSourceStorageKey('w-1')], 'local')

  // Even with repoOverride set, explicit local mode reads .scratch/ from the active workspace.
  const localResult = await worker.request('board.get', {})
  assert.equal(localResult.ok, true)
  if (!localResult.ok) return
  assert.equal(localResult.model.source, 'local')
  assert.equal(localResult.model.workspaceId, 'w-1')
  assert.deepEqual(localResult.model.repo, { owner: 'local', name: 'my-app', url: '' })
  assert.equal(localResult.model.issues.length, 1)
  assert.equal(localResult.model.issues[0]?.title, 'Local Login')
})

test('switching back to github on a no-remote workspace returns no_remote even when .scratch/ exists', async () => {
  const ws = tempWorkspace()
  writeDoc(
    join(ws, '.scratch', 'auth', 'issues', '01-login.md'),
    '# 01: Local Login\n\nStatus: open\n'
  )

  const host = hostWithWorkspaces([{ id: 'w-1', path: ws, name: 'no-remote-app' }], 'w-1')
  const worker = await mountWorker(main, { host })

  // Auto mode enters local because there is no remote and .scratch/ exists.
  const initial = await worker.request('board.get', {})
  assert.equal(initial.ok, true)
  if (!initial.ok) return
  assert.equal(initial.model.source, 'local')

  // Explicitly switching to github must surface no_remote so the user can bind repoOverride.
  await worker.request('board.setDataSource', { source: 'github' })
  const ghResult = await worker.request('board.get', {})
  assert.equal(ghResult.ok, false)
  if (ghResult.ok) return
  assert.equal(ghResult.error.code, 'no_remote')
})

test('explicit local mode without .scratch/ returns a clean empty local BoardModel', async () => {
  const ws = tempWorkspace()
  const host = hostWithWorkspaces([{ id: 'w-empty', path: ws, name: 'empty-app' }], 'w-empty')
  const worker = await mountWorker(main, { host })

  await worker.request('board.setDataSource', { source: 'local' })
  const result = await worker.request('board.get', {})
  assert.equal(result.ok, true)
  if (!result.ok) return
  assert.equal(result.model.source, 'local')
  assert.equal(result.model.empty, true)
  assert.deepEqual(result.model.issues, [])
  assert.deepEqual(result.model.issueGroups, [])
  assert.equal(result.model.repo.name, 'empty-app')
})

test('workspaces keep independent preferences and board.get({ workspaceId }) reads the bound workspace', async () => {
  const wsA = tempWorkspace()
  const wsB = tempWorkspace()
  writeDoc(
    join(wsB, '.scratch', 'feat', 'issues', '01-b.md'),
    '# 01: B Issue\n\nStatus: open\n'
  )

  const host = hostWithWorkspaces(
    [
      { id: 'w-a', path: wsA, name: 'alpha' },
      { id: 'w-b', path: wsB, name: 'beta' }
    ],
    'w-a'
  )
  const worker = await mountWorker(main, { host })

  // Pin w-a to local (empty), while w-b is untouched (auto -> local with issue).
  await worker.request('board.setDataSource', { source: 'local', workspaceId: 'w-a' })

  // Focused is w-a, but requesting w-b (editor bound workspace) reads w-b.
  const boundB = await worker.request('board.get', { workspaceId: 'w-b' })
  assert.equal(boundB.ok, true)
  if (!boundB.ok) return
  assert.equal(boundB.model.workspaceId, 'w-b')
  assert.equal(boundB.model.repo.name, 'beta')
  assert.equal(boundB.model.issues[0]?.title, 'B Issue')

  // Switching w-b to github does not affect w-a's remembered local preference.
  await worker.request('board.setDataSource', { source: 'github', workspaceId: 'w-b' })
  const bAsGithub = await worker.request('board.get', { workspaceId: 'w-b' })
  assert.equal(bAsGithub.ok, false)
  if (!bAsGithub.ok) assert.equal(bAsGithub.error.code, 'no_remote')

  const aStillLocal = await worker.request('board.get', {})
  assert.equal(aStillLocal.ok, true)
  if (!aStillLocal.ok) return
  assert.equal(aStillLocal.model.workspaceId, 'w-a')
  assert.equal(aStillLocal.model.source, 'local')
})
