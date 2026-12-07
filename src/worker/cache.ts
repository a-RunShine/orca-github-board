import type { OrcaWorkerApi } from 'orca/worker'
import type { BoardModel, RepoRef } from './model.ts'

/** Which board query a cache entry belongs to: open items only, or everything. */
export type CacheMode = 'open' | 'all'

export type CacheEntry = { model: BoardModel; fetchedAt: string }

const DEFAULT_TTL_MINUTES = 5
const MIN_TTL_MINUTES = 1

export function cacheMode(includeClosed: boolean): CacheMode {
  return includeClosed ? 'all' : 'open'
}

/** One entry per repository and query mode, so switching views never mixes them. */
export function cacheKey(repo: RepoRef, mode: CacheMode): string {
  return `board.cache.${repo.owner}.${repo.name}.${mode}`
}

/** `refreshIntervalMinutes`, clamped to at least one minute; five when unreadable. */
export async function cacheTtlMs(orca: OrcaWorkerApi): Promise<number> {
  let minutes = DEFAULT_TTL_MINUTES
  try {
    const value = await orca.settings.get('refreshIntervalMinutes')
    if (typeof value === 'number' && Number.isFinite(value)) minutes = value
  } catch {
    minutes = DEFAULT_TTL_MINUTES
  }
  return Math.max(MIN_TTL_MINUTES, minutes) * 60 * 1000
}

/** A missing or unreadable entry is simply a cache miss. */
export async function readCache(
  orca: OrcaWorkerApi,
  repo: RepoRef,
  mode: CacheMode
): Promise<CacheEntry | null> {
  try {
    return toEntry(await orca.storage.get(cacheKey(repo, mode)))
  } catch {
    return null
  }
}

/** Caching is best effort; a storage failure must not fail the fetch. */
export async function writeCache(
  orca: OrcaWorkerApi,
  repo: RepoRef,
  mode: CacheMode,
  entry: CacheEntry
): Promise<void> {
  try {
    await orca.storage.set(cacheKey(repo, mode), entry)
  } catch {
    // The next board.get simply fetches again.
  }
}

export function isFresh(entry: CacheEntry, ttlMs: number, now = Date.now()): boolean {
  const fetchedAt = Date.parse(entry.fetchedAt)
  if (Number.isNaN(fetchedAt)) return false
  return now - fetchedAt < ttlMs
}

function toEntry(value: unknown): CacheEntry | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const record = value as Record<string, unknown>
  if (typeof record.fetchedAt !== 'string') return null
  const model = record.model
  if (!model || typeof model !== 'object' || Array.isArray(model)) return null
  return { model: model as BoardModel, fetchedAt: record.fetchedAt }
}
