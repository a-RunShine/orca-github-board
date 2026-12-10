import { watch } from 'node:fs'
import { stat } from 'node:fs/promises'
import { join, posix } from 'node:path'

export type LocalWatchTarget =
  | { source: 'local'; workspacePath: string }
  | { source: 'github' }
  | null

export type DirectoryWatchHandle = {
  close: () => void
}

export type LocalWatcherDeps = {
  isDirectory?: (dirPath: string) => Promise<boolean>
  watchDir?: (
    dirPath: string,
    onEvent: (eventType: string, filename: string | null) => void,
    onError?: (error: unknown) => void
  ) => DirectoryWatchHandle
  setTimeout?: (fn: () => void, delayMs: number) => ReturnType<typeof setTimeout>
  clearTimeout?: (handle: ReturnType<typeof setTimeout>) => void
}

export type LocalWatcherOptions = {
  onRefresh: () => void
  debounceMs?: number
}

export type LocalWatcher = {
  sync: (target: LocalWatchTarget, scope?: string) => Promise<void>
  dispose: () => void
}

const DEFAULT_DEBOUNCE_MS = 300

async function defaultIsDirectory(dirPath: string): Promise<boolean> {
  try {
    const info = await stat(dirPath)
    return info.isDirectory()
  } catch {
    return false
  }
}

function defaultWatchDir(
  dirPath: string,
  onEvent: (eventType: string, filename: string | null) => void,
  onError?: (error: unknown) => void
): DirectoryWatchHandle {
  const watcher = watch(dirPath, { recursive: true }, (eventType, filename) => {
    onEvent(eventType, typeof filename === 'string' ? filename : null)
  })
  watcher.unref?.()
  watcher.on('error', (error) => {
    onError?.(error)
  })
  return watcher
}

function isRelevantChange(eventType: string, filename: string | null): boolean {
  if (filename === null || filename === '') return true
  const base = posix.basename(filename.replaceAll('\\', '/'))
  if (!base) return true
  if (base.toLowerCase().endsWith('.md')) return true
  // Directory additions/removals often arrive as extensionless rename events.
  if (eventType === 'rename' && !base.includes('.') && !base.endsWith('~')) return true
  return false
}

/**
 * Watches the active workspace's `.scratch/` directory in local mode, coalescing
 * rapid markdown edits into a single `onRefresh` callback and tearing down
 * immediately when switching away or losing `.scratch/`.
 */
export function createLocalWatcher(
  options: LocalWatcherOptions,
  deps: LocalWatcherDeps = {}
): LocalWatcher {
  const isDirectory = deps.isDirectory ?? defaultIsDirectory
  const watchDir = deps.watchDir ?? defaultWatchDir
  const scheduleTimeout = deps.setTimeout ?? ((fn, ms) => globalThis.setTimeout(fn, ms))
  const cancelTimeout = deps.clearTimeout ?? ((handle) => globalThis.clearTimeout(handle))
  const debounceMs = options.debounceMs ?? DEFAULT_DEBOUNCE_MS

  type ActiveWatch = {
    handle: DirectoryWatchHandle
    pendingTimer: ReturnType<typeof setTimeout> | null
  }

  const scopeTargets = new Map<string, string | null>()
  const scopeSeqs = new Map<string, number>()
  const activeWatches = new Map<string, ActiveWatch>()
  let disposed = false

  function clearPendingTimer(watchEntry: ActiveWatch): void {
    if (watchEntry.pendingTimer !== null) {
      cancelTimeout(watchEntry.pendingTimer)
      watchEntry.pendingTimer = null
    }
  }

  function stopWatch(scratchPath: string): void {
    const entry = activeWatches.get(scratchPath)
    if (!entry) return
    activeWatches.delete(scratchPath)
    clearPendingTimer(entry)
    try {
      entry.handle.close()
    } catch {
      // Ignore close errors if the underlying directory is already gone.
    }
  }

  function stopAll(): void {
    for (const scratchPath of [...activeWatches.keys()]) {
      stopWatch(scratchPath)
    }
  }

  function handleEvent(
    scratchPath: string,
    eventType: string,
    filename: string | null
  ): void {
    const entry = activeWatches.get(scratchPath)
    if (disposed || !entry) return
    if (!isRelevantChange(eventType, filename)) return

    clearPendingTimer(entry)
    entry.pendingTimer = scheduleTimeout(() => {
      entry.pendingTimer = null
      if (!disposed && activeWatches.get(scratchPath) === entry) {
        options.onRefresh()
      }
    }, debounceMs)
  }

  function reconcileWatchers(): void {
    const desired = new Set<string>()
    for (const target of scopeTargets.values()) {
      if (target) desired.add(target)
    }

    for (const scratchPath of [...activeWatches.keys()]) {
      if (!desired.has(scratchPath)) stopWatch(scratchPath)
    }

    for (const scratchPath of desired) {
      if (activeWatches.has(scratchPath)) continue
      try {
        const entry: ActiveWatch = {
          handle: null as unknown as DirectoryWatchHandle,
          pendingTimer: null
        }
        const handle = watchDir(
          scratchPath,
          (eventType, filename) => handleEvent(scratchPath, eventType, filename),
          () => {
            if (activeWatches.get(scratchPath) === entry) stopWatch(scratchPath)
          }
        )
        entry.handle = handle
        activeWatches.set(scratchPath, entry)
      } catch {
        stopWatch(scratchPath)
      }
    }
  }

  async function sync(target: LocalWatchTarget, scope = 'default'): Promise<void> {
    const seq = (scopeSeqs.get(scope) ?? 0) + 1
    scopeSeqs.set(scope, seq)
    if (disposed || target?.source !== 'local') {
      scopeTargets.set(scope, null)
      reconcileWatchers()
      return
    }

    const scratchPath = join(target.workspacePath, '.scratch')
    const exists = await isDirectory(scratchPath)
    if (seq !== scopeSeqs.get(scope) || disposed) return

    scopeTargets.set(scope, exists ? scratchPath : null)
    reconcileWatchers()
  }

  function dispose(): void {
    disposed = true
    scopeTargets.clear()
    scopeSeqs.clear()
    stopAll()
  }

  return { sync, dispose }
}
