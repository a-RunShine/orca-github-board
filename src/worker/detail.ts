import { errorFromGraphql, errorFromHttp, networkError } from './errors.ts'
import type { BoardError, Label, Person, RepoRef } from './model.ts'

export type IssueDetailComment = {
  author: string
  body: string
  url: string
  createdAt: string
}

export type IssueDetail = {
  kind: 'issue'
  number: number
  title: string
  url: string
  state: 'open' | 'closed'
  body: string
  author: string | null
  assignees: Person[]
  labels: Label[]
  comments: IssueDetailComment[]
  updatedAt: string
}

export type DetailResult = { ok: true; detail: IssueDetail } | { ok: false; error: BoardError }

export type PrDetailReview = {
  author: string
  body: string
  url: string
  /** Submitted/published time; empty when GitHub omits it. */
  createdAt: string
  state: 'APPROVED' | 'CHANGES_REQUESTED' | 'COMMENTED' | 'DISMISSED' | 'PENDING'
}

export type PrDetailTimelineEntry =
  | { kind: 'comment'; author: string; body: string; url: string; createdAt: string }
  | {
      kind: 'review'
      author: string
      body: string
      url: string
      createdAt: string
      state: PrDetailReview['state']
    }

export type PrDetail = {
  kind: 'pr'
  number: number
  title: string
  url: string
  state: 'open' | 'closed' | 'merged'
  body: string
  author: string | null
  assignees: Person[]
  labels: Label[]
  headRef: string
  baseRef: string
  draft: boolean
  merged: boolean
  reviewDecision: 'APPROVED' | 'CHANGES_REQUESTED' | 'REVIEW_REQUIRED' | null
  reviewState: 'none' | 'pending' | 'approved' | 'changes_requested'
  comments: IssueDetailComment[]
  reviews: PrDetailReview[]
  /** Comments and review summaries merged in time order; reviews carry their state. */
  timeline: PrDetailTimelineEntry[]
  updatedAt: string
}

export type PrDetailResult = { ok: true; detail: PrDetail } | { ok: false; error: BoardError }

export type DetailInput = {
  repo: RepoRef
  token: string
  number: number
  signal?: AbortSignal
}

export type DetailDeps = {
  fetchImpl?: typeof fetch
}

const ENDPOINT = 'https://api.github.com/graphql'
const ISSUE_DETAIL_QUERY = `
query BoardIssueDetail($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) {
    issue(number: $number) {
      number
      title
      url
      state
      body
      updatedAt
      author { login }
      assignees(first: 10) { nodes { login } }
      labels(first: 20) { nodes { name color } }
      comments(first: 100) {
        nodes {
          author { login }
          body
          url
          createdAt
        }
      }
    }
  }
}`

type RawDetailNode = {
  number: number
  title: string
  url: string
  state: 'OPEN' | 'CLOSED'
  body: string | null
  updatedAt: string
  author: { login?: string | null } | null
  assignees?: { nodes?: { login?: string | null }[] | null } | null
  labels?: { nodes?: { name?: string | null; color?: string | null }[] | null } | null
  comments?: {
    nodes?:
      | {
          author?: { login?: string | null } | null
          body?: string | null
          url?: string | null
          createdAt?: string | null
        }[]
      | null
  } | null
}

/** Fetches one issue's full body, labels and discussion comments on demand. */
export async function fetchIssueDetail(
  input: DetailInput,
  deps: DetailDeps = {}
): Promise<DetailResult> {
  const fetchImpl = deps.fetchImpl ?? globalThis.fetch
  let response: Response
  try {
    response = await fetchImpl(ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${input.token}`,
        'Content-Type': 'application/json',
        Accept: 'application/vnd.github+json'
      },
      body: JSON.stringify({
        query: ISSUE_DETAIL_QUERY,
        operationName: 'BoardIssueDetail',
        variables: {
          owner: input.repo.owner,
          name: input.repo.name,
          number: input.number
        }
      }),
      signal: input.signal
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

  const node = (payload as { data?: { repository?: { issue?: RawDetailNode | null } } | null })
    ?.data?.repository?.issue
  if (!node || typeof node.number !== 'number') {
    return { ok: false, error: { code: 'unknown', message: '找不到这个 issue 的详情。' } }
  }

  const personOf = (login: unknown): Person | null =>
    typeof login === 'string' && login ? { login, name: null } : null
  const assignees = (node.assignees?.nodes ?? [])
    .map((entry) => personOf(entry?.login))
    .filter((person): person is Person => person !== null)
  const labels: Label[] = (node.labels?.nodes ?? [])
    .filter((entry) => typeof entry?.name === 'string' && entry.name)
    .map((entry) => ({ name: entry.name as string, color: String(entry.color ?? '') }))
  const comments: IssueDetailComment[] = (node.comments?.nodes ?? []).map((entry) => ({
    author:
      entry?.author && typeof entry.author.login === 'string' && entry.author.login
        ? entry.author.login
        : '未知用户',
    body: typeof entry?.body === 'string' ? entry.body : '',
    url: typeof entry?.url === 'string' ? entry.url : '',
    createdAt: typeof entry?.createdAt === 'string' ? entry.createdAt : ''
  }))

  return {
    ok: true,
    detail: {
      kind: 'issue',
      number: node.number,
      title: typeof node.title === 'string' ? node.title : '',
      url: typeof node.url === 'string' ? node.url : '',
      state: node.state === 'CLOSED' ? 'closed' : 'open',
      body: typeof node.body === 'string' ? node.body : '',
      author:
        node.author && typeof node.author.login === 'string' ? (node.author.login ?? null) : null,
      assignees,
      labels,
      comments,
      updatedAt: typeof node.updatedAt === 'string' ? node.updatedAt : ''
    }
  }
}

const PR_DETAIL_QUERY = `
query BoardPrDetail($owner: String!, $name: String!, $number: Int!) {
  repository(owner: $owner, name: $name) {
    pullRequest(number: $number) {
      number
      title
      url
      state
      body
      updatedAt
      author { login }
      assignees(first: 10) { nodes { login } }
      labels(first: 20) { nodes { name color } }
      baseRefName
      headRefName
      isDraft
      merged
      reviewDecision
      comments(first: 100) {
        nodes {
          author { login }
          body
          url
          createdAt
        }
      }
      reviews(first: 100) {
        nodes {
          author { login }
          body
          url
          submittedAt
          state
        }
      }
    }
  }
}`

type RawPrDetailNode = {
  number: number
  title: string
  url: string
  state: 'OPEN' | 'CLOSED' | 'MERGED'
  body: string | null
  updatedAt: string
  author: { login?: string | null } | null
  assignees?: { nodes?: { login?: string | null }[] | null } | null
  labels?: { nodes?: { name?: string | null; color?: string | null }[] | null } | null
  baseRefName?: string | null
  headRefName?: string | null
  isDraft?: boolean | null
  merged?: boolean | null
  reviewDecision?: 'APPROVED' | 'CHANGES_REQUESTED' | 'REVIEW_REQUIRED' | null
  comments?: {
    nodes?:
      | {
          author?: { login?: string | null } | null
          body?: string | null
          url?: string | null
          createdAt?: string | null
        }[]
      | null
  } | null
  reviews?: {
    nodes?:
      | {
          author?: { login?: string | null } | null
          body?: string | null
          url?: string | null
          submittedAt?: string | null
          state?: string | null
        }[]
      | null
  } | null
}

function prReviewStateOf(
  decision: RawPrDetailNode['reviewDecision']
): PrDetail['reviewState'] {
  if (decision === 'APPROVED') return 'approved'
  if (decision === 'CHANGES_REQUESTED') return 'changes_requested'
  if (decision === 'REVIEW_REQUIRED') return 'pending'
  return 'none'
}

function normalizeReviewState(state: unknown): PrDetailReview['state'] {
  if (
    state === 'APPROVED' ||
    state === 'CHANGES_REQUESTED' ||
    state === 'COMMENTED' ||
    state === 'DISMISSED' ||
    state === 'PENDING'
  ) {
    return state
  }
  return 'COMMENTED'
}

/** Fetches one PR's full body, branch refs, labels, comments and review summaries on demand. */
export async function fetchPrDetail(
  input: DetailInput,
  deps: DetailDeps = {}
): Promise<PrDetailResult> {
  const fetchImpl = deps.fetchImpl ?? globalThis.fetch
  let response: Response
  try {
    response = await fetchImpl(ENDPOINT, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${input.token}`,
        'Content-Type': 'application/json',
        Accept: 'application/vnd.github+json'
      },
      body: JSON.stringify({
        query: PR_DETAIL_QUERY,
        operationName: 'BoardPrDetail',
        variables: {
          owner: input.repo.owner,
          name: input.repo.name,
          number: input.number
        }
      }),
      signal: input.signal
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

  const node = (
    payload as { data?: { repository?: { pullRequest?: RawPrDetailNode | null } } | null }
  )?.data?.repository?.pullRequest
  if (!node || typeof node.number !== 'number') {
    return { ok: false, error: { code: 'unknown', message: '找不到这个 PR 的详情。' } }
  }

  const personOf = (login: unknown): Person | null =>
    typeof login === 'string' && login ? { login, name: null } : null
  const assignees = (node.assignees?.nodes ?? [])
    .map((entry) => personOf(entry?.login))
    .filter((person): person is Person => person !== null)
  const labels: Label[] = (node.labels?.nodes ?? [])
    .filter((entry) => typeof entry?.name === 'string' && entry.name)
    .map((entry) => ({ name: entry.name as string, color: String(entry.color ?? '') }))
  const comments: IssueDetailComment[] = (node.comments?.nodes ?? []).map((entry) => ({
    author:
      entry?.author && typeof entry.author.login === 'string' && entry.author.login
        ? entry.author.login
        : '未知用户',
    body: typeof entry?.body === 'string' ? entry.body : '',
    url: typeof entry?.url === 'string' ? entry.url : '',
    createdAt: typeof entry?.createdAt === 'string' ? entry.createdAt : ''
  }))
  const reviews: PrDetailReview[] = (node.reviews?.nodes ?? []).map((entry) => ({
    author:
      entry?.author && typeof entry.author.login === 'string' && entry.author.login
        ? entry.author.login
        : '未知用户',
    body: typeof entry?.body === 'string' ? entry.body : '',
    url: typeof entry?.url === 'string' ? entry.url : '',
    createdAt: typeof entry?.submittedAt === 'string' ? entry.submittedAt : '',
    state: normalizeReviewState(entry?.state)
  }))
  const timeline: PrDetailTimelineEntry[] = [
    ...comments.map(
      (entry): PrDetailTimelineEntry => ({
        kind: 'comment',
        author: entry.author,
        body: entry.body,
        url: entry.url,
        createdAt: entry.createdAt
      })
    ),
    ...reviews.map(
      (entry): PrDetailTimelineEntry => ({
        kind: 'review',
        author: entry.author,
        body: entry.body,
        url: entry.url,
        createdAt: entry.createdAt,
        state: entry.state
      })
    )
  ].sort((a, b) => a.createdAt.localeCompare(b.createdAt))

  return {
    ok: true,
    detail: {
      kind: 'pr',
      number: node.number,
      title: typeof node.title === 'string' ? node.title : '',
      url: typeof node.url === 'string' ? node.url : '',
      state: node.state === 'MERGED' ? 'merged' : node.state === 'CLOSED' ? 'closed' : 'open',
      body: typeof node.body === 'string' ? node.body : '',
      author:
        node.author && typeof node.author.login === 'string' ? (node.author.login ?? null) : null,
      assignees,
      labels,
      headRef: typeof node.headRefName === 'string' ? node.headRefName : '',
      baseRef: typeof node.baseRefName === 'string' ? node.baseRefName : '',
      draft: node.isDraft === true,
      merged: node.merged === true || node.state === 'MERGED',
      reviewDecision: node.reviewDecision ?? null,
      reviewState: prReviewStateOf(node.reviewDecision ?? null),
      comments,
      reviews,
      timeline,
      updatedAt: typeof node.updatedAt === 'string' ? node.updatedAt : ''
    }
  }
}
