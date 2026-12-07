import type { BoardError, RepoRef } from './model.ts'
import { errorFromGraphql, errorFromHttp, networkError } from './errors.ts'

export type RawPerson = { login: string; name?: string | null }

/** A same-or-other repository reference. `state` and `repository` come from the relation query. */
export type RawIssueRef = {
  number: number
  state?: 'OPEN' | 'CLOSED'
  /** Missing on older fixtures; treated as the current repository. */
  repository?: { nameWithOwner: string } | null
}

export type RawPullRequestRef = RawIssueRef

export type RawIssue = {
  number: number
  title: string
  url: string
  state: 'OPEN' | 'CLOSED'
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
}

/** The optional relation group, fetched separately so a failure cannot hide the core list. */
export type RawIssueRelations = {
  number: number
  blockedBy?: { nodes: RawIssueRef[] }
  blocking?: { nodes: RawIssueRef[] }
  duplicateOf?: RawIssueRef | null
  relatesTo?: { nodes: RawIssueRef[] }
  closedByPullRequestsReferences?: { nodes: RawPullRequestRef[] }
}

export type RawStackEntry = {
  position: number
  pullRequest: { number: number } | null
}

export type RawPullRequestStack = {
  number?: number | null
  entries?: { nodes?: RawStackEntry[] | null } | null
}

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
  /** Filled by the separate stack query; null when GitHub or the token does not expose it. */
  stack?: RawPullRequestStack | null
}

/** The optional stack group node: only the PR number and its stack. */
export type RawPullRequestStackNode = {
  number: number
  stack?: RawPullRequestStack | null
}

export type RawGitHubData = { issues: RawIssue[]; prs: RawPullRequest[] }

/** Counts fetched without the state filter, so hidden items can be counted while filtering. */
export type RawTotals = { issues: number | null; prs: number | null }

export type FetchInput = {
  repo: RepoRef
  token: string
  includeClosed: boolean
  signal?: AbortSignal
}

export type FetchDeps = {
  fetchImpl?: typeof fetch
  /** Optional sink for degraded optional groups; never receives the token. */
  log?: (message: string) => void
}

export type FetchResult =
  | { ok: true; data: RawGitHubData; totals: RawTotals }
  | { ok: false; error: BoardError }

const ENDPOINT = 'https://api.github.com/graphql'
const PAGE_SIZE = 100
const MAX_PAGES = 100

const ISSUE_CORE_QUERY = `
query BoardIssues($owner: String!, $name: String!, $states: [IssueState!], $cursor: String) {
  repository(owner: $owner, name: $name) {
    totalIssues: issues { totalCount }
    issues(first: ${PAGE_SIZE}, after: $cursor, states: $states, orderBy: { field: UPDATED_AT, direction: DESC }) {
      pageInfo { hasNextPage endCursor }
      nodes {
        number
        title
        url
        state
        updatedAt
        assignees(first: 10) { nodes { login } }
        labels(first: 20) { nodes { name color } }
        parent { number repository { nameWithOwner } }
        subIssues(first: 50) { nodes { number repository { nameWithOwner } } }
        subIssuesSummary { total completed }
      }
    }
  }
}`

const ISSUE_RELATIONS_QUERY = `
query BoardIssueRelations($owner: String!, $name: String!, $states: [IssueState!], $cursor: String) {
  repository(owner: $owner, name: $name) {
    issues(first: ${PAGE_SIZE}, after: $cursor, states: $states, orderBy: { field: UPDATED_AT, direction: DESC }) {
      pageInfo { hasNextPage endCursor }
      nodes {
        number
        state
        blockedBy(first: 50) { nodes { number state repository { nameWithOwner } } }
        blocking(first: 50) { nodes { number state repository { nameWithOwner } } }
        duplicateOf { number state repository { nameWithOwner } }
        relatesTo(first: 50) { nodes { number state repository { nameWithOwner } } }
        closedByPullRequestsReferences(first: 10) {
          nodes { number state repository { nameWithOwner } }
        }
      }
    }
  }
}`

const PULL_REQUEST_CORE_QUERY = `
query BoardPullRequests($owner: String!, $name: String!, $states: [PullRequestState!], $cursor: String) {
  repository(owner: $owner, name: $name) {
    totalPullRequests: pullRequests { totalCount }
    pullRequests(first: ${PAGE_SIZE}, after: $cursor, states: $states, orderBy: { field: UPDATED_AT, direction: DESC }) {
      pageInfo { hasNextPage endCursor }
      nodes {
        number
        title
        url
        state
        isDraft
        reviewDecision
        updatedAt
        author { login }
        baseRefName
        headRefName
        closingIssuesReferences(first: 10) {
          nodes { number repository { nameWithOwner } }
        }
      }
    }
  }
}`

const PULL_REQUEST_STACK_QUERY = `
query BoardPullRequestStacks($owner: String!, $name: String!, $states: [PullRequestState!], $cursor: String) {
  repository(owner: $owner, name: $name) {
    pullRequests(first: ${PAGE_SIZE}, after: $cursor, states: $states, orderBy: { field: UPDATED_AT, direction: DESC }) {
      pageInfo { hasNextPage endCursor }
      nodes {
        number
        stack {
          number
          entries { nodes { position pullRequest { number } } }
        }
      }
    }
  }
}`

type PageInfo = { hasNextPage: boolean; endCursor: string | null }

type PageOutcome<T> =
  | { ok: true; nodes: T[]; pageInfo: PageInfo; total: number | null }
  | { ok: false; error: BoardError }

type Collection<T> =
  | { ok: true; nodes: T[]; total: number | null }
  | { ok: false; error: BoardError }

type RequestContext = {
  repo: RepoRef
  token: string
  signal?: AbortSignal
  fetchImpl: typeof fetch
}

type PageField = 'issues' | 'pullRequests'

/**
 * Fetches the board in four independent query groups: issue core, issue relations,
 * PR core and PR stacks. A failed optional group is logged and left empty so the
 * core data still renders; only a core group failing fails the whole refresh.
 */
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

  const [issueCore, issueRelations, prCore, prStacks] = await Promise.all([
    collectPages<RawIssue>(
      context,
      ISSUE_CORE_QUERY,
      'BoardIssues',
      'issues',
      states,
      'totalIssues'
    ),
    collectPages<RawIssueRelations>(
      context,
      ISSUE_RELATIONS_QUERY,
      'BoardIssueRelations',
      'issues',
      states
    ),
    collectPages<RawPullRequest>(
      context,
      PULL_REQUEST_CORE_QUERY,
      'BoardPullRequests',
      'pullRequests',
      states,
      'totalPullRequests'
    ),
    collectPages<RawPullRequestStackNode>(
      context,
      PULL_REQUEST_STACK_QUERY,
      'BoardPullRequestStacks',
      'pullRequests',
      states
    )
  ])

  if (!issueCore.ok) return issueCore
  if (!prCore.ok) return prCore

  if (!issueRelations.ok) {
    deps.log?.(`Issue 关系查询失败，已降级：${issueRelations.error.message}`)
  }
  if (!prStacks.ok) {
    deps.log?.(`PR 栈查询失败，已降级：${prStacks.error.message}`)
  }

  return {
    ok: true,
    data: {
      issues: mergeIssueRelations(issueCore.nodes, issueRelations.ok ? issueRelations.nodes : []),
      prs: mergeStacks(prCore.nodes, prStacks.ok ? prStacks.nodes : [])
    },
    totals: {
      issues: issueCore.total,
      prs: prCore.total
    }
  }
}

async function collectPages<T>(
  context: RequestContext,
  query: string,
  operationName: string,
  field: PageField,
  states: string[] | null,
  totalField?: string
): Promise<Collection<T>> {
  const nodes: T[] = []
  let cursor: string | null = null
  let total: number | null = null

  for (let page = 0; page < MAX_PAGES; page += 1) {
    const outcome = await requestPage<T>(
      context,
      query,
      operationName,
      field,
      states,
      cursor,
      totalField
    )
    if (!outcome.ok) return outcome
    if (total === null) total = outcome.total
    nodes.push(...outcome.nodes)
    if (!outcome.pageInfo.hasNextPage) return { ok: true, nodes, total }
    if (!outcome.pageInfo.endCursor) return { ok: true, nodes, total }
    cursor = outcome.pageInfo.endCursor
  }

  return { ok: true, nodes, total }
}

async function requestPage<T>(
  context: RequestContext,
  query: string,
  operationName: string,
  field: PageField,
  states: string[] | null,
  cursor: string | null,
  totalField?: string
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

  const graphqlError = errorFromGraphql(payload, response.headers)
  if (graphqlError) return { ok: false, error: graphqlError }

  const repository = (payload as { data?: { repository?: unknown } } | null)?.data?.repository
  if (!repository || typeof repository !== 'object') {
    return { ok: false, error: { code: 'repo_not_found', message: '找不到这个 GitHub 仓库。' } }
  }

  const record = repository as Record<string, unknown>
  const connection = record[field] as { pageInfo?: PageInfo; nodes?: T[] } | undefined
  if (!connection || !Array.isArray(connection.nodes)) {
    return {
      ok: false,
      error: { code: 'unknown', message: 'GitHub 响应里没有预期的列表数据。' }
    }
  }

  return {
    ok: true,
    nodes: connection.nodes,
    pageInfo: connection.pageInfo ?? { hasNextPage: false, endCursor: null },
    total: totalFrom(record[totalField ?? ''], totalField)
  }
}

function totalFrom(value: unknown, field: string | undefined): number | null {
  if (!field || !value || typeof value !== 'object') return null
  const count = (value as { totalCount?: unknown }).totalCount
  return typeof count === 'number' && Number.isFinite(count) ? count : null
}

/** Copies the separately fetched relations onto the core issues, keyed by number. */
function mergeIssueRelations(
  core: RawIssue[],
  relations: RawIssueRelations[]
): RawIssue[] {
  if (relations.length === 0) return core
  const byNumber = new Map(relations.map((node) => [node.number, node]))
  return core.map((issue) => {
    const relation = byNumber.get(issue.number)
    if (!relation) return issue
    return {
      ...issue,
      blockedBy: relation.blockedBy,
      blocking: relation.blocking,
      duplicateOf: relation.duplicateOf,
      relatesTo: relation.relatesTo,
      closedByPullRequestsReferences: relation.closedByPullRequestsReferences
    }
  })
}

/** Copies the separately fetched stacks onto the core pull requests, keyed by number. */
function mergeStacks(
  core: RawPullRequest[],
  stacks: RawPullRequestStackNode[]
): RawPullRequest[] {
  if (stacks.length === 0) return core
  const byNumber = new Map(stacks.map((node) => [node.number, node]))
  return core.map((pr) => {
    const stack = byNumber.get(pr.number)
    return stack ? { ...pr, stack: stack.stack ?? null } : pr
  })
}
