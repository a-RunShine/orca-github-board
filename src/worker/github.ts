import type { BoardError, RepoRef } from './model.ts'
import { errorFromGraphql, errorFromHttp, networkError } from './errors.ts'

export type RawPerson = { login: string; name?: string | null }

export type RawIssue = {
  number: number
  title: string
  url: string
  state: 'OPEN' | 'CLOSED'
  stateReason?: string | null
  updatedAt: string
  assignees: { nodes: RawPerson[] }
  labels: { nodes: { name: string; color: string }[] }
  parent: RawIssueRef | null
  subIssues: { nodes: RawIssueRef[] }
  subIssuesSummary?: { total: number; completed: number } | null
  blockedBy?: { nodes: RawIssueRef[] }
  blocking?: { nodes: RawIssueRef[] }
  duplicateOf?: RawIssueRef | null
  relatesTo?: { nodes: RawIssueRef[] }
  closedByPullRequestsReferences?: { nodes: RawPullRequestRef[] }
  issueType?: { name: string } | null
}

export type RawIssueRef = {
  number: number
  /** Missing on older fixtures; treated as the current repository. */
  repository?: { nameWithOwner: string } | null
}

export type RawStackEntry = {
  position: number
  pullRequest: { number: number } | null
}

export type RawPullRequestStack = {
  number?: number | null
  size?: number | null
  baseRefName?: string | null
  entries?: { nodes?: RawStackEntry[] | null } | null
}

export type RawPullRequestRef = RawIssueRef & { state?: 'OPEN' | 'CLOSED' | 'MERGED' }

export type RawPullRequest = {
  number: number
  title: string
  url: string
  state: 'OPEN' | 'CLOSED' | 'MERGED'
  isDraft: boolean
  reviewDecision: 'APPROVED' | 'CHANGES_REQUESTED' | 'REVIEW_REQUIRED' | null
  updatedAt: string
  author: RawPerson | null
  baseRefName: string
  headRefName: string
  closingIssuesReferences: { nodes: RawIssueRef[] }
  /** Absent when the token or server does not expose stacked pull requests. */
  stack?: RawPullRequestStack | null
}

export type RawGitHubData = { issues: RawIssue[]; prs: RawPullRequest[] }

export type FetchInput = {
  repo: RepoRef
  token: string
  includeClosed: boolean
  signal?: AbortSignal
}

export type FetchDeps = { fetchImpl?: typeof fetch }

export type FetchResult =
  | { ok: true; data: RawGitHubData }
  | { ok: false; error: BoardError }

const ENDPOINT = 'https://api.github.com/graphql'
const PAGE_SIZE = 100
const MAX_PAGES = 100

const ISSUE_QUERY = `
query BoardIssues($owner: String!, $name: String!, $states: [IssueState!], $cursor: String) {
  repository(owner: $owner, name: $name) {
    issues(first: ${PAGE_SIZE}, after: $cursor, states: $states, orderBy: { field: UPDATED_AT, direction: DESC }) {
      pageInfo { hasNextPage endCursor }
      nodes {
        number
        title
        url
        state
        stateReason
        updatedAt
        assignees(first: 10) { nodes { login name } }
        labels(first: 20) { nodes { name color } }
        parent { number repository { nameWithOwner } }
        subIssues(first: 50) { nodes { number repository { nameWithOwner } } }
        subIssuesSummary { total completed }
        blockedBy(first: 50) { nodes { number repository { nameWithOwner } } }
        blocking(first: 50) { nodes { number repository { nameWithOwner } } }
        duplicateOf { number repository { nameWithOwner } }
        relatesTo(first: 50) { nodes { number repository { nameWithOwner } } }
        closedByPullRequestsReferences(first: 10) {
          nodes { number state repository { nameWithOwner } }
        }
        issueType { name }
      }
    }
  }
}`

const PULL_REQUEST_FIELDS = `
        number
        title
        url
        state
        isDraft
        reviewDecision
        updatedAt
        author { login name }
        baseRefName
        headRefName
        closingIssuesReferences(first: 10) {
          nodes { number repository { nameWithOwner } }
        }`

const PULL_REQUEST_STACK_FIELD = `
        stack {
          number
          size
          baseRefName
          entries { nodes { position pullRequest { number } } }
        }`

function pullRequestQuery(includeStack: boolean): string {
  return `
query BoardPullRequests($owner: String!, $name: String!, $states: [PullRequestState!], $cursor: String) {
  repository(owner: $owner, name: $name) {
    pullRequests(first: ${PAGE_SIZE}, after: $cursor, states: $states, orderBy: { field: UPDATED_AT, direction: DESC }) {
      pageInfo { hasNextPage endCursor }
      nodes {${PULL_REQUEST_FIELDS}${includeStack ? PULL_REQUEST_STACK_FIELD : ''}
      }
    }
  }
}`
}

const PULL_REQUEST_QUERY = pullRequestQuery(true)
const PULL_REQUEST_QUERY_WITHOUT_STACK = pullRequestQuery(false)

type PageInfo = { hasNextPage: boolean; endCursor: string | null }

type PageOutcome<T> =
  | { ok: true; nodes: T[]; pageInfo: PageInfo }
  | { ok: false; error: BoardError; stackFieldMissing?: boolean }

type RequestContext = {
  repo: RepoRef
  token: string
  signal?: AbortSignal
  fetchImpl: typeof fetch
}

/** Fetches open (or all) issues and pull requests with one paginated query each. */
export async function fetchGitHubData(
  input: FetchInput,
  deps: FetchDeps = {}
): Promise<FetchResult> {
  const context: RequestContext = {
    repo: input.repo,
    token: input.token,
    signal: input.signal,
    fetchImpl: deps.fetchImpl ?? globalThis.fetch
  }
  const states = input.includeClosed ? null : ['OPEN']

  const [issues, prs] = await Promise.all([
    collectPages<RawIssue>(context, ISSUE_QUERY, 'BoardIssues', 'issues', states),
    collectPullRequests(context, states)
  ])

  if (!issues.ok) return issues
  if (!prs.ok) return prs
  return { ok: true, data: { issues: issues.nodes, prs: prs.nodes } }
}

async function collectPages<T>(
  context: RequestContext,
  query: string,
  operationName: string,
  field: 'issues' | 'pullRequests',
  states: string[] | null
): Promise<{ ok: true; nodes: T[] } | { ok: false; error: BoardError }> {
  const nodes: T[] = []
  let cursor: string | null = null

  for (let page = 0; page < MAX_PAGES; page += 1) {
    const outcome = await requestPage<T>(context, query, operationName, field, states, cursor)
    if (!outcome.ok) return outcome
    nodes.push(...outcome.nodes)
    if (!outcome.pageInfo.hasNextPage) return { ok: true, nodes }
    if (!outcome.pageInfo.endCursor) return { ok: true, nodes }
    cursor = outcome.pageInfo.endCursor
  }

  return { ok: true, nodes }
}

/**
 * Pull requests carry the optional `stack` field; if the server rejects it (older
 * token, GHES, preview off), the page is retried once without it and stacks fall
 * back to the base/head chain in build.ts.
 */
async function collectPullRequests(
  context: RequestContext,
  states: string[] | null
): Promise<{ ok: true; nodes: RawPullRequest[] } | { ok: false; error: BoardError }> {
  const nodes: RawPullRequest[] = []
  let cursor: string | null = null
  let query = PULL_REQUEST_QUERY
  let stackAvailable = true

  for (let page = 0; page < MAX_PAGES; page += 1) {
    let outcome = await requestPage<RawPullRequest>(
      context,
      query,
      'BoardPullRequests',
      'pullRequests',
      states,
      cursor
    )

    if (!outcome.ok && stackAvailable && outcome.stackFieldMissing === true) {
      stackAvailable = false
      query = PULL_REQUEST_QUERY_WITHOUT_STACK
      for (const node of nodes) delete node.stack
      outcome = await requestPage<RawPullRequest>(
        context,
        query,
        'BoardPullRequests',
        'pullRequests',
        states,
        cursor
      )
    }

    if (!outcome.ok) return outcome
    nodes.push(...outcome.nodes)
    if (!outcome.pageInfo.hasNextPage) return { ok: true, nodes }
    if (!outcome.pageInfo.endCursor) return { ok: true, nodes }
    cursor = outcome.pageInfo.endCursor
  }

  return { ok: true, nodes }
}

async function requestPage<T>(
  context: RequestContext,
  query: string,
  operationName: string,
  field: 'issues' | 'pullRequests',
  states: string[] | null,
  cursor: string | null
): Promise<PageOutcome<T>> {
  let response: Response
  try {
    response = await context.fetchImpl(ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${context.token}`,
        'Content-Type': 'application/json',
        Accept: 'application/vnd.github+json'
      },
      body: JSON.stringify({
        query,
        operationName,
        variables: {
          owner: context.repo.owner,
          name: context.repo.name,
          states,
          cursor
        }
      }),
      signal: context.signal
    })
  } catch (error) {
    return { ok: false, error: networkError(error) }
  }

  if (!response.ok) {
    return { ok: false, error: errorFromHttp(response.status, response.headers) }
  }

  let payload: unknown
  try {
    payload = await response.json()
  } catch {
    return {
      ok: false,
      error: { code: 'unknown', message: 'GitHub 返回了无法解析的数据。' }
    }
  }

  const graphqlError = errorFromGraphql(payload)
  if (graphqlError) {
    return isStackFieldError(payload)
      ? { ok: false, error: graphqlError, stackFieldMissing: true }
      : { ok: false, error: graphqlError }
  }

  const repository = (payload as { data?: { repository?: unknown } } | null)?.data?.repository
  if (!repository || typeof repository !== 'object') {
    return { ok: false, error: { code: 'repo_not_found', message: '找不到这个 GitHub 仓库。' } }
  }

  const connection = (repository as Record<string, unknown>)[field] as
    | { pageInfo?: PageInfo; nodes?: T[] }
    | undefined
  if (!connection || !Array.isArray(connection.nodes)) {
    return {
      ok: false,
      error: { code: 'unknown', message: 'GitHub 响应里没有预期的列表数据。' }
    }
  }

  return {
    ok: true,
    nodes: connection.nodes,
    pageInfo: connection.pageInfo ?? { hasNextPage: false, endCursor: null }
  }
}

const MISSING_STACK_FIELD =
  /(field\s+['"]?stack['"]?\s+(?:doesn'?t|does not)\s+exist|cannot query field\s+['"]?stack['"]?|unknown field\s+['"]?stack['"]?)/i

/** True when every GraphQL error is about the optional `stack` field being unavailable. */
function isStackFieldError(payload: unknown): boolean {
  const errors = (payload as { errors?: { message?: unknown }[] } | null)?.errors
  if (!Array.isArray(errors) || errors.length === 0) return false
  return errors.every(
    (error) => typeof error?.message === 'string' && MISSING_STACK_FIELD.test(error.message)
  )
}
