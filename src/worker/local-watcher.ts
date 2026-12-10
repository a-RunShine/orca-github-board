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
  sync: (target: LocalWatchTarget) => Promise<void>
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

  let activeWatcher: DirectoryWatchHandle | null = null
  let watchedPath: string | null = null
  let pendingTimer: ReturnType<typeof setTimeout> | null = null
  let syncSeq = 0
  let disposed = false

  function clearPendingTimer(): void {
    if (pendingTimer !== null) {
      cancelTimeout(pendingTimer)
      pendingTimer = null
    }
  }

  function stopWatching(): void {
    clearPendingTimer()
    if (activeWatcher !== null) {
      try {
        activeWatcher.close()
      } catch {
        // Ignore close errors if the underlying directory is already gone.
      }
      activeWatcher = null
    }
    watchedPath = null
  }

  function handleEvent(eventType: string, filename: string | null): void {
    if (disposed || activeWatcher === null) return
    if (!isRelevantChange(eventType, filename)) return

    clearPendingTimer()
    pendingTimer = scheduleTimeout(() => {
      pendingTimer = null
      if (!disposed && activeWatcher !== null) {
        options.onRefresh()
      }
    }, debounceMs)
  }

  async function sync(target: LocalWatchTarget): Promise<void> {
    const seq = ++syncSeq
    if (disposed || target?.source !== 'local') {
      stopWatching()
      return
    }

    const scratchPath = join(target.workspacePath, '.scratch')
    const exists = await isDirectory(scratchPath)
    if (seq !== syncSeq || disposed) return

    if (!exists) {
      stopWatching()
      return
    }

    if (watchedPath === scratchPath && activeWatcher !== null) {
      return
    }

    stopWatching()
    try {
      const watcher = watchDir(scratchPath, handleEvent, () => {
        if (activeWatcher === watcher) stopWatching()
      })
      if (seq !== syncSeq || disposed) {
        watcher.close()
        return
      }
      activeWatcher = watcher
      watchedPath = scratchPath
    } catch {
      stopWatching()
    }
  }

  function dispose(): void {
    disposed = true
    syncSeq += 1
    stopWatching()
  }

  return { sync, dispose }
}
