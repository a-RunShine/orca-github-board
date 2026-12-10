import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createLocalWatcher, type LocalWatcherDeps } from '../src/worker/local-watcher.ts'
import * as main from '../src/worker/main.ts'

type WatcherHandle = {
  dirPath: string
  closed: boolean
  emit: (eventType: string, filename: string | null) => void
  fail: (error: Error) => void
}

type FakeTimer = {
  id: number
  delayMs: number
  fn: () => void
  cancelled: boolean
}

function createHarness(options: { existingDirs?: string[]; debounceMs?: number } = {}) {
  const existingDirs = new Set(options.existingDirs ?? [])
  const watchers: WatcherHandle[] = []
  let timers: FakeTimer[] = []
  let nextTimerId = 1
  let refreshCount = 0

  const deps: LocalWatcherDeps = {
    isDirectory: async (dirPath) => existingDirs.has(dirPath),
    watchDir: (dirPath, onEvent, onError) => {
      const handle: WatcherHandle = {
        dirPath,
        closed: false,
        emit: (eventType, filename) => {
          if (!handle.closed) onEvent(eventType, filename)
        },
        fail: (error) => {
          if (!handle.closed) onError?.(error)
        }
      }
      watchers.push(handle)
      return {
        close: () => {
          handle.closed = true
        }
      }
    },
    setTimeout: (fn, delayMs) => {
      const timer: FakeTimer = { id: nextTimerId++, delayMs, fn, cancelled: false }
      timers.push(timer)
      return timer as unknown as ReturnType<typeof setTimeout>
    },
    clearTimeout: (handle) => {
      const timer = handle as unknown as FakeTimer
      timer.cancelled = true
    }
  }

  const watcher = createLocalWatcher(
    {
      onRefresh: () => {
        refreshCount += 1
      },
      debounceMs: options.debounceMs
    },
    deps
  )

  return {
    watcher,
    existingDirs,
    watchers,
    get refreshCount() {
      return refreshCount
    },
    activeTimers() {
      return timers.filter((t) => !t.cancelled)
    },
    flushTimers() {
      const due = timers.filter((t) => !t.cancelled)
      timers = []
      for (const t of due) t.fn()
    }
  }
}

test('does not attach watcher in github mode or when .scratch is missing', async () => {
  const h = createHarness({ existingDirs: [] })

  await h.watcher.sync({ source: 'github' })
  assert.equal(h.watchers.length, 0)

  await h.watcher.sync({ source: 'local', workspacePath: '/ws/one' })
  assert.equal(h.watchers.length, 0)

  await h.watcher.sync(null)
  assert.equal(h.watchers.length, 0)
})

test('attaches watcher when local mode has .scratch directory and reuses it on repeat sync', async () => {
  const scratchDir = join('/ws/one', '.scratch')
  const h = createHarness({ existingDirs: [scratchDir] })

  await h.watcher.sync({ source: 'local', workspacePath: '/ws/one' })
  assert.equal(h.watchers.length, 1)
  assert.equal(h.watchers[0]?.dirPath, scratchDir)
  assert.equal(h.watchers[0]?.closed, false)

  // Syncing the same local workspace again must not recreate the watcher.
  await h.watcher.sync({ source: 'local', workspacePath: '/ws/one' })
  assert.equal(h.watchers.length, 1)
  assert.equal(h.watchers[0]?.closed, false)
})

test('coalesces rapid markdown writes within 300ms into a single refresh', async () => {
  const scratchDir = join('/ws/one', '.scratch')
  const h = createHarness({ existingDirs: [scratchDir] })

  await h.watcher.sync({ source: 'local', workspacePath: '/ws/one' })
  const w = h.watchers[0]!

  w.emit('change', 'auth/issues/01-login.md')
  assert.equal(h.activeTimers().length, 1)
  assert.equal(h.activeTimers()[0]?.delayMs, 300)

  w.emit('change', 'auth/issues/02-session.md')
  w.emit('rename', 'auth/spec.md')
  assert.equal(h.activeTimers().length, 1)
  assert.equal(h.refreshCount, 0)

  h.flushTimers()
  assert.equal(h.refreshCount, 1)

  // A subsequent burst after flush triggers a second refresh.
  w.emit('change', 'auth/issues/01-login.md')
  h.flushTimers()
  assert.equal(h.refreshCount, 2)
})

test('filters out non-markdown noise while keeping null filenames and directory renames', async () => {
  const scratchDir = join('/ws/one', '.scratch')
  const h = createHarness({ existingDirs: [scratchDir] })

  await h.watcher.sync({ source: 'local', workspacePath: '/ws/one' })
  const w = h.watchers[0]!

  for (const noise of ['.DS_Store', 'auth/.DS_Store', 'auth/01.md.swp', 'auth/01.md~', 'notes.txt', 'tmp.lock']) {
    w.emit('change', noise)
    assert.equal(h.activeTimers().length, 0, `expected ${noise} to be ignored`)
  }

  w.emit('rename', 'new-feature')
  assert.equal(h.activeTimers().length, 1)
  h.flushTimers()
  assert.equal(h.refreshCount, 1)

  w.emit('change', null)
  assert.equal(h.activeTimers().length, 1)
  h.flushTimers()
  assert.equal(h.refreshCount, 2)
})

test('tears down old watcher and cancels pending timer on source switch, workspace switch, .scratch removal, or dispose', async () => {
  const scratch1 = join('/ws/one', '.scratch')
  const scratch2 = join('/ws/two', '.scratch')
  const h = createHarness({ existingDirs: [scratch1, scratch2] })

  await h.watcher.sync({ source: 'local', workspacePath: '/ws/one' })
  h.watchers[0]!.emit('change', 'auth/01.md')
  assert.equal(h.activeTimers().length, 1)

  // Switch to another workspace: old watcher closes and pending timer is cancelled.
  await h.watcher.sync({ source: 'local', workspacePath: '/ws/two' })
  assert.equal(h.watchers[0]?.closed, true)
  assert.equal(h.watchers.length, 2)
  assert.equal(h.watchers[1]?.dirPath, scratch2)
  assert.equal(h.activeTimers().length, 0)
  h.flushTimers()
  assert.equal(h.refreshCount, 0)

  // Switch to GitHub: closes watcher2 and cancels any pending timer.
  h.watchers[1]!.emit('change', 'billing/01.md')
  assert.equal(h.activeTimers().length, 1)
  await h.watcher.sync({ source: 'github' })
  assert.equal(h.watchers[1]?.closed, true)
  assert.equal(h.activeTimers().length, 0)
  h.flushTimers()
  assert.equal(h.refreshCount, 0)

  // Re-attach, then remove .scratch/ and sync: closes watcher3.
  await h.watcher.sync({ source: 'local', workspacePath: '/ws/one' })
  assert.equal(h.watchers.length, 3)
  h.watchers[2]!.emit('change', 'auth/01.md')
  h.existingDirs.delete(scratch1)
  await h.watcher.sync({ source: 'local', workspacePath: '/ws/one' })
  assert.equal(h.watchers[2]?.closed, true)
  assert.equal(h.activeTimers().length, 0)

  // Re-create .scratch/, attach, then dispose(): closes watcher4 and ignores further syncs.
  h.existingDirs.add(scratch1)
  await h.watcher.sync({ source: 'local', workspacePath: '/ws/one' })
  assert.equal(h.watchers.length, 4)
  h.watchers[3]!.emit('change', 'auth/01.md')
  h.watcher.dispose()
  assert.equal(h.watchers[3]?.closed, true)
  assert.equal(h.activeTimers().length, 0)
  await h.watcher.sync({ source: 'local', workspacePath: '/ws/one' })
  assert.equal(h.watchers.length, 4)
})

test('ignores stale async sync when superseded by sync(null)', async () => {
  let resolveCheck!: (exists: boolean) => void
  const watchers: WatcherHandle[] = []
  const watcher = createLocalWatcher(
    { onRefresh: () => {} },
    {
      isDirectory: () =>
        new Promise<boolean>((resolve) => {
          resolveCheck = resolve
        }),
      watchDir: (dirPath) => {
        const handle: WatcherHandle = {
          dirPath,
          closed: false,
          emit: () => {},
          fail: () => {}
        }
        watchers.push(handle)
        return { close: () => { handle.closed = true } }
      }
    }
  )

  const pendingSync = watcher.sync({ source: 'local', workspacePath: '/ws/one' })
  await watcher.sync(null)
  resolveCheck(true)
  await pendingSync

  assert.equal(watchers.length, 0)
})

const tempDirs: string[] = []
const activeWorkers: Array<{ request: (name: string, input?: Record<string, unknown>) => Promise<unknown> }> = []

function makeTempWorkspace(): string {
  const dir = mkdtempSync(join(tmpdir(), 'ghboard-watcher-'))
  tempDirs.push(dir)
  return dir
}

function writeDoc(path: string, content: string): void {
  mkdirSync(join(path, '..'), { recursive: true })
  writeFileSync(path, content, 'utf8')
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function hostWithWorkspaces(
  workspaces: { id: string; path: string; name?: string }[],
  activeId: string
) {
  let currentId = activeId
  const host = mockHost()
  host.respond('workspace.readContext', () => {
    const active = workspaces.find((w) => w.id === currentId) ?? workspaces[0]
    return {
      workspaceId: active?.id,
      branch: 'main',
      displayName: active?.name ?? 'ws',
      terminals: []
    }
  })
  host.respond('workspace.list', () => ({
    workspaces: workspaces.map((w) => ({
      id: w.id,
      kind: 'folder' as const,
      name: w.name ?? 'ws',
      path: w.path,
      branch: null,
      hostId: 'local'
    })),
    truncated: false
  }))
  return {
    host,
    setActive(id: string) {
      currentId = id
    }
  }
}

afterEach(async () => {
  for (const worker of activeWorkers.splice(0)) {
    await worker.request('board.get', { demo: true })
  }
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('worker posts debounced board.refresh on .scratch markdown edits and stops after switching to github', async () => {
  const ws = makeTempWorkspace()
  const issuePath = join(ws, '.scratch', 'auth', 'issues', '01-login.md')
  writeDoc(issuePath, '# 01: Login\n\nStatus: open\n')

  const { host } = hostWithWorkspaces([{ id: 'w-1', path: ws, name: 'local-app' }], 'w-1')
  const worker = await mountWorker(main, { host })
  activeWorkers.push(worker as unknown as (typeof activeWorkers)[number])

  const initial = await worker.request('board.get', {})
  assert.equal(initial.ok, true)
  assert.equal(worker.posts.length, 0)

  // Rapid burst of writes should coalesce into a single board.refresh post.
  writeDoc(issuePath, '# 01: Login\n\nStatus: claimed\n')
  writeDoc(join(ws, '.scratch', 'auth', 'issues', '02-token.md'), '# 02: Token\n\nStatus: open\n')
  await sleep(450)

  assert.equal(
    worker.posts.filter((p) => p.event === 'board.refresh').length,
    1
  )

  // Switching back to github must tear down the watcher immediately.
  await worker.request('board.setDataSource', { source: 'github' })
  writeDoc(issuePath, '# 01: Login\n\nStatus: done\n')
  await sleep(450)

  assert.equal(
    worker.posts.filter((p) => p.event === 'board.refresh').length,
    1
  )
})

test('worker switches watcher to new workspace and detaches when .scratch is removed', async () => {
  const ws1 = makeTempWorkspace()
  const ws2 = makeTempWorkspace()
  writeDoc(join(ws1, '.scratch', 'a', 'issues', '01-a.md'), '# 01: A\n\nStatus: open\n')
  writeDoc(join(ws2, '.scratch', 'b', 'issues', '01-b.md'), '# 01: B\n\nStatus: open\n')

  const { host, setActive } = hostWithWorkspaces(
    [
      { id: 'w-1', path: ws1, name: 'one' },
      { id: 'w-2', path: ws2, name: 'two' }
    ],
    'w-1'
  )
  const worker = await mountWorker(main, { host })
  activeWorkers.push(worker as unknown as (typeof activeWorkers)[number])

  const res1 = await worker.request('board.get', {})
  assert.equal(res1.ok, true)

  // Switch active workspace to w-2 and reload board.
  setActive('w-2')
  const res2 = await worker.request('board.get', {})
  assert.equal(res2.ok, true)

  // Edits in old workspace ws1 must not trigger refresh; edits in ws2 must.
  writeDoc(join(ws1, '.scratch', 'a', 'issues', '01-a.md'), '# 01: A\n\nStatus: done\n')
  await sleep(450)
  assert.equal(worker.posts.filter((p) => p.event === 'board.refresh').length, 0)

  writeDoc(join(ws2, '.scratch', 'b', 'issues', '01-b.md'), '# 01: B\n\nStatus: done\n')
  await sleep(450)
  assert.equal(worker.posts.filter((p) => p.event === 'board.refresh').length, 1)

  // Remove ws2/.scratch and refresh: watcher is detached and no_remote is returned.
  rmSync(join(ws2, '.scratch'), { recursive: true, force: true })
  const resAfterDelete = await worker.request('board.get', {})
  assert.equal(resAfterDelete.ok, false)
})
