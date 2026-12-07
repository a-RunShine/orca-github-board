import type { BoardError } from './model.ts'

type GraphQLErrorLike = { type?: string; message?: string }

/** Maps an HTTP failure from api.github.com onto the board's error contract. */
export function errorFromHttp(status: number, headers: Headers, now = Date.now()): BoardError {
  if (status === 401) {
    return { code: 'no_token', message: 'GitHub token 无效或已过期。' }
  }
  if (status === 403) {
    if (headers.get('x-ratelimit-remaining') === '0') {
      return rateLimited(headers, now)
    }
    return { code: 'token_forbidden', message: 'GitHub token 没有读取这个仓库的权限。' }
  }
  if (status === 404) {
    return { code: 'repo_not_found', message: '找不到这个 GitHub 仓库。' }
  }
  return { code: 'unknown', message: `GitHub 返回了 HTTP ${status}。` }
}

/**
 * Maps a 200 response carrying GraphQL errors; null when there are none. GitHub puts
 * the rate-limit reset on the same response, so a `RATE_LIMITED` error still gets a
 * concrete wait time.
 */
export function errorFromGraphql(
  payload: unknown,
  headers?: Headers,
  now = Date.now()
): BoardError | null {
  const errors = (payload as { errors?: GraphQLErrorLike[] } | null)?.errors
  if (!Array.isArray(errors) || errors.length === 0) return null

  const first = errors[0]
  const message = typeof first?.message === 'string' ? first.message : 'GitHub GraphQL 请求失败。'
  const types = errors.map((error) => error?.type).filter(Boolean)

  if (types.includes('NOT_FOUND') || /Could not resolve to a Repository/i.test(message)) {
    return { code: 'repo_not_found', message: '找不到这个 GitHub 仓库。' }
  }
  if (types.includes('RATE_LIMITED') || /rate limit/i.test(message)) {
    return rateLimited(headers, now)
  }
  if (types.includes('FORBIDDEN')) {
    return { code: 'token_forbidden', message: 'GitHub token 没有读取这个仓库的权限。' }
  }
  return { code: 'unknown', message }
}

/** `retryAfterMs` from `x-ratelimit-reset` (seconds since epoch), when present and future. */
function rateLimited(headers: Headers | undefined, now: number): BoardError {
  const reset = Number(headers?.get('x-ratelimit-reset'))
  const retryAfterMs =
    Number.isFinite(reset) && reset > 0 ? Math.max(0, reset * 1000 - now) : undefined
  return {
    code: 'rate_limited',
    message: 'GitHub 请求被限流。',
    ...(retryAfterMs === undefined ? {} : { retryAfterMs })
  }
}

/** A request that never reached a response: DNS, TLS, offline, aborted. */
export function networkError(error: unknown): BoardError {
  if (isAbort(error)) {
    return { code: 'network', message: '请求已取消。' }
  }
  return { code: 'network', message: '连不上 GitHub，请检查网络后重试。' }
}

function isAbort(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError'
}

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
