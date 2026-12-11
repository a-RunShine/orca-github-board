import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from '../src/worker/main.ts'
import { fetchIssueDetail, fetchPrDetail, postIssueComment, submitPrReview } from '../src/worker/detail.ts'
import type { BoardModel, PrNode } from '../src/worker/model.ts'
import { renderPrView } from '../src/ui/prs.ts'
import { createDetailDrawer } from '../src/ui/drawer.ts'
import { applyPrReviewBadge } from '../src/ui/board.ts'
import { reviewBlockReason } from '../src/ui/drawer-mutations.ts'

// --- Minimal DOM & Orca UI test harness (mirrors tests/issue-drawer.test.ts) ---

type FakeListener = (event: FakeEvent) => void

class FakeEvent {
  type: string
  key: string
  target: unknown = null
  defaultPrevented = false
  propagationStopped = false
  constructor(type: string, init: { key?: string } = {}) {
    this.type = type
    this.key = init.key ?? ''
  }
  preventDefault(): void {
    this.defaultPrevented = true
  }
  stopPropagation(): void {
    this.propagationStopped = true
  }
}

class FakeClassList {
  private set = new Set<string>()
  constructor(private el: FakeElement) {}
  add(...tokens: string[]): void {
    for (const t of tokens) if (t) this.set.add(t)
    this.sync()
  }
  remove(...tokens: string[]): void {
    for (const t of tokens) this.set.delete(t)
    this.sync()
  }
  contains(token: string): boolean {
    return this.set.has(token)
  }
  setFromString(value: string): void {
    this.set = new Set(value.split(/\s+/).filter(Boolean))
  }
  private sync(): void {
    this.el._className = [...this.set].join(' ')
  }
}

class FakeNode {
  parentNode: FakeElement | null = null
  _text = ''
  get textContent(): string {
    return this._text
  }
  set textContent(value: string) {
    this._text = String(value)
  }
}

class FakeElement extends FakeNode {
  tagName: string
  _className = ''
  classList: FakeClassList
  dataset: Record<string, string> = {}
  style: Record<string, string> & { setProperty: (k: string, v: string) => void }
  attributes = new Map<string, string>()
  children: FakeNode[] = []
  listeners = new Map<string, FakeListener[]>()
  title = ''
  type = ''
  value = ''
  checked = false
  disabled = false
  hidden = false
  isConnected = true
  clientWidth = 1000
  offsetHeight = 0

  constructor(tagName: string) {
    super()
    this.tagName = tagName.toLowerCase()
    this.classList = new FakeClassList(this)
    const styleObj: Record<string, unknown> = {
      setProperty: (k: string, v: string) => {
        styleObj[k] = v
      }
    }
    this.style = styleObj as FakeElement['style']
  }

  get className(): string {
    return this._className
  }
  set className(value: string) {
    this._className = value
    this.classList.setFromString(value)
  }

  get childElementCount(): number {
    return this.children.filter((c) => c instanceof FakeElement).length
  }

  get textContent(): string {
    if (this.children.length === 0) return this._text
    return this.children.map((c) => c.textContent).join('')
  }
  set textContent(value: string) {
    this.children = []
    this._text = String(value)
  }

  setAttribute(name: string, value: string): void {
    const str = String(value)
    this.attributes.set(name, str)
    if (name === 'class') this.className = str
    if (name === 'title') this.title = str
  }
  getAttribute(name: string): string | null {
    if (name === 'class') return this._className
    if (name === 'title') return this.title
    return this.attributes.get(name) ?? null
  }

  append(...nodes: (FakeNode | string)[]): void {
    for (const node of nodes) {
      const child = typeof node === 'string' ? Object.assign(new FakeNode(), { _text: node }) : node
      child.parentNode = this
      this.children.push(child)
    }
  }
  replaceChildren(...nodes: (FakeNode | string)[]): void {
    this.children = []
    this._text = ''
    this.append(...nodes)
  }

  addEventListener(type: string, listener: FakeListener): void {
    const list = this.listeners.get(type) ?? []
    list.push(listener)
    this.listeners.set(type, list)
  }
  removeEventListener(type: string, listener: FakeListener): void {
    const list = this.listeners.get(type) ?? []
    this.listeners.set(type, list.filter((l) => l !== listener))
  }
  dispatchEvent(event: FakeEvent): void {
    if (event.target === null) event.target = this
    let current: FakeElement | null = this
    while (current && !event.propagationStopped) {
      for (const listener of current.listeners.get(event.type) ?? []) {
        listener(event)
      }
      current = current.parentNode
    }
  }

  findAll(predicate: (el: FakeElement) => boolean): FakeElement[] {
    const out: FakeElement[] = []
    const walk = (node: FakeElement): void => {
      if (predicate(node)) out.push(node)
      for (const child of node.children) {
        if (child instanceof FakeElement) walk(child)
      }
    }
    walk(this)
    return out
  }
  findByClass(cls: string): FakeElement[] {
    return this.findAll((el) => el.classList.contains(cls))
  }
  querySelector(selector: string): FakeElement | null {
    return this.querySelectorAll(selector)[0] ?? null
  }
  querySelectorAll(selector: string): FakeElement[] {
    const classMatch = selector.match(/\.([a-zA-Z0-9_-]+)/)
    if (classMatch) return this.findByClass(classMatch[1])
    return []
  }
}

const restores: (() => void)[] = []

function installUiEnv(): { externalUrls: string[] } {
  const prevDoc = (globalThis as Record<string, unknown>).document
  const prevOrca = (globalThis as Record<string, unknown>).orca
  const body = new FakeElement('body')
  body.clientWidth = 1000
  const doc = {
    body,
    createElement: (tag: string) => new FakeElement(tag),
    createElementNS: (_ns: string, tag: string) => new FakeElement(tag),
    createTextNode: (text: string) => Object.assign(new FakeNode(), { _text: text }),
    addEventListener: () => {},
    removeEventListener: () => {}
  }
  const externalUrls: string[] = []
  const orcaStub = {
    panels: {
      request: async () => ({ ok: true })
    },
    shell: {
      openExternal: async (url: string) => {
        externalUrls.push(url)
      }
    }
  }
  ;(globalThis as Record<string, unknown>).document = doc
  ;(globalThis as Record<string, unknown>).orca = orcaStub
  restores.push(() => {
    ;(globalThis as Record<string, unknown>).document = prevDoc
    ;(globalThis as Record<string, unknown>).orca = prevOrca
  })
  return { externalUrls }
}

afterEach(() => {
  for (const restore of restores.splice(0)) restore()
})

const flush = async (): Promise<void> => {
  await new Promise((resolve) => setTimeout(resolve, 10))
}

// --- Worker seam: stub fetch routing GraphQL vs REST ---

type StubAnswer = { status?: number; body: unknown }

function stubApi(answer: (url: string, body: Record<string, unknown>) => StubAnswer): {
  calls: { url: string; method: string; payload: Record<string, unknown> }[]
} {
  const original = globalThis.fetch
  const calls: { url: string; method: string; payload: Record<string, unknown> }[] = []
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const href = String(url)
    let payload: Record<string, unknown> = {}
    try {
      payload = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>
    } catch {
      payload = {}
    }
    calls.push({ url: href, method: String(init?.method ?? 'GET'), payload })
    const result = answer(href, payload)
    return new Response(JSON.stringify(result.body), {
      status: result.status ?? 200,
      headers: { 'content-type': 'application/json' }
    })
  }) as typeof fetch
  restores.push(() => {
    globalThis.fetch = original
  })
  return { calls }
}

const REPO = { owner: 'acme', name: 'demo', url: 'https://github.com/acme/demo' }

function issueDetailPayload(number: number, viewer: string | null = 'bob') {
  return {
    data: {
      viewer: viewer ? { login: viewer } : null,
      repository: {
        issue: {
          number,
          title: 'Login fails on retry',
          url: `https://github.com/acme/demo/issues/${number}`,
          state: 'OPEN',
          body: '正文',
          updatedAt: '2026-12-10T10:00:00Z',
          author: { login: 'alice' },
          assignees: { nodes: [] },
          labels: { nodes: [] },
          comments: {
            nodes: [
              {
                author: { login: 'bob' },
                body: '收到',
                url: `https://github.com/acme/demo/issues/${number}#issuecomment-1`,
                createdAt: '2026-12-10T11:00:00Z'
              }
            ]
          }
        }
      }
    }
  }
}

function prDetailPayload(number: number, viewer: string | null = 'bob') {
  return {
    data: {
      viewer: viewer ? { login: viewer } : null,
      repository: {
        pullRequest: {
          number,
          title: 'Fix login',
          url: `https://github.com/acme/demo/pull/${number}`,
          state: 'OPEN',
          body: 'PR 正文',
          updatedAt: '2026-12-10T10:00:00Z',
          author: { login: 'alice' },
          assignees: { nodes: [] },
          labels: { nodes: [] },
          baseRefName: 'main',
          headRefName: 'fix-login',
          isDraft: false,
          merged: false,
          reviewDecision: 'REVIEW_REQUIRED',
          comments: { nodes: [] },
          reviews: { nodes: [] }
        }
      }
    }
  }
}

// --- Worker unit tests: comment & review mutations ---

test('postIssueComment posts to the issues comments endpoint and maps the result', async () => {
  const { calls } = stubApi((url) => {
    assert.ok(url.endsWith('/repos/acme/demo/issues/7/comments'))
    return {
      body: {
        id: 11,
        user: { login: 'bob' },
        body: '收到',
        html_url: 'https://github.com/acme/demo/issues/7#issuecomment-11',
        created_at: '2026-12-10T12:00:00Z'
      }
    }
  })
  const result = await postIssueComment({ repo: REPO, token: 'token', number: 7, body: '收到' }, {})
  assert.equal(calls.length, 1)
  assert.equal(calls[0].method, 'POST')
  assert.deepEqual(calls[0].payload, { body: '收到' })
  assert.equal(result.ok, true)
  if (!result.ok) return
  assert.equal(result.comment.author, 'bob')
  assert.equal(result.comment.url, 'https://github.com/acme/demo/issues/7#issuecomment-11')
})

test('postIssueComment maps 403 to a structured permission error', async () => {
  stubApi(() => ({ status: 403, body: { message: 'Resource not accessible by integration' } }))
  const result = await postIssueComment({ repo: REPO, token: 'token', number: 7, body: 'hi' }, {})
  assert.equal(result.ok, false)
  if (result.ok) return
  assert.equal(result.error.code, 'token_forbidden')
})

test('postIssueComment maps 401 to no_token and 422 surfaces the GitHub reason', async () => {
  stubApi(() => ({ status: 401, body: {} }))
  const denied = await postIssueComment({ repo: REPO, token: 'expired', number: 7, body: 'hi' }, {})
  assert.equal(denied.ok, false)
  if (denied.ok) return
  assert.equal(denied.error.code, 'no_token')

  stubApi(() => ({ status: 422, body: { message: 'Validation Failed: body is too short' } }))
  const invalid = await postIssueComment({ repo: REPO, token: 'token', number: 7, body: 'hi' }, {})
  assert.equal(invalid.ok, false)
  if (invalid.ok) return
  assert.ok(invalid.error.message.includes('body is too short'))
})

test('submitPrReview posts the verdict event and maps review states', async () => {
  const { calls } = stubApi((url) => {
    assert.ok(url.endsWith('/repos/acme/demo/pulls/21/reviews'))
    return {
      body: {
        id: 31,
        user: { login: 'bob' },
        body: '可以合入',
        html_url: 'https://github.com/acme/demo/pull/21#pullrequestreview-31',
        submitted_at: '2026-12-10T12:00:00Z',
        state: 'APPROVED'
      }
    }
  })
  const result = await submitPrReview(
    { repo: REPO, token: 'token', number: 21, event: 'APPROVE', body: '可以合入' },
    {}
  )
  assert.deepEqual(calls[0].payload, { event: 'APPROVE', body: '可以合入' })
  assert.equal(result.ok, true)
  if (!result.ok) return
  assert.equal(result.review.state, 'APPROVED')
  assert.equal(result.review.reviewState, 'approved')
})

test('submitPrReview maps CHANGES_REQUESTED and COMMENT verdicts', async () => {
  const states = ['CHANGES_REQUESTED', 'COMMENTED'] as const
  for (const state of states) {
    stubApi(() => ({
      body: {
        id: 32,
        user: { login: 'bob' },
        body: '再改改',
        html_url: 'https://github.com/acme/demo/pull/21#pullrequestreview-32',
        submitted_at: '2026-12-10T12:00:00Z',
        state
      }
    }))
    const result = await submitPrReview(
      { repo: REPO, token: 'token', number: 21, event: state === 'CHANGES_REQUESTED' ? 'REQUEST_CHANGES' : 'COMMENT', body: '再改改' },
      {}
    )
    assert.equal(result.ok, true)
    if (!result.ok) return
    assert.equal(
      result.review.reviewState,
      state === 'CHANGES_REQUESTED' ? 'changes_requested' : 'commented'
    )
  }
})

test('fetchIssueDetail and fetchPrDetail carry the viewer login', async () => {
  stubApi((url, payload) => {
    const operation = String((payload as { operationName?: unknown }).operationName ?? '')
    if (operation === 'BoardIssueDetail') return { body: issueDetailPayload(7, 'carol') }
    return { body: prDetailPayload(21, null) }
  })
  const issue = await fetchIssueDetail({ repo: REPO, token: 'token', number: 7 }, {})
  assert.equal(issue.ok, true)
  if (issue.ok) assert.equal(issue.detail.viewerLogin, 'carol')

  const pr = await fetchPrDetail({ repo: REPO, token: 'token', number: 21 }, {})
  assert.equal(pr.ok, true)
  if (pr.ok) assert.equal(pr.detail.viewerLogin, null)
})

// --- Worker request tests: board.addComment / board.submitPrReview ---

test('board.addComment rejects empty bodies and bad numbers without network', async () => {
  const host = mockHost({ settings: { githubToken: 'test-token' } })
  const worker = await mountWorker(main, { host })
  stubApi(() => ({ body: {} }))

  const empty = await worker.request('board.addComment', { number: 7, body: '   ' })
  assert.equal(empty.ok, false)

  const badNumber = await worker.request('board.addComment', { number: 0, body: 'hi' })
  assert.equal(badNumber.ok, false)
})

test('board.addComment succeeds and invalidates the cached issue detail', async () => {
  const host = mockHost({ settings: { githubToken: 'test-token' } })
  const worker = await mountWorker(main, { host })
  const { calls } = stubApi((url) => {
    if (url.includes('/issues/7/comments')) {
      return {
        body: {
          id: 11,
          user: { login: 'bob' },
          body: '收到',
          html_url: 'https://github.com/acme/demo/issues/7#issuecomment-11',
          created_at: '2026-12-10T12:00:00Z'
        }
      }
    }
    return { body: issueDetailPayload(7) }
  })

  const input = { owner: 'acme', name: 'demo-cache', number: 7, body: '收到' }
  const first = await worker.request('board.getIssueDetail', {
    owner: 'acme',
    name: 'demo-cache',
    number: 7
  })
  assert.equal(first.ok, true)

  const posted = await worker.request('board.addComment', input)
  assert.equal(posted.ok, true)

  // The mutation dropped the cache, so the next read refetches.
  const graphqlBefore = calls.filter((call) => !call.url.includes('/comments')).length
  const second = await worker.request('board.getIssueDetail', {
    owner: 'acme',
    name: 'demo-cache',
    number: 7
  })
  assert.equal(second.ok, true)
  const graphqlAfter = calls.filter((call) => !call.url.includes('/comments')).length
  assert.equal(graphqlAfter, graphqlBefore + 1)
})

test('board.submitPrReview validates the verdict and requires a summary except for Approve', async () => {
  const host = mockHost({ settings: { githubToken: 'test-token' } })
  const worker = await mountWorker(main, { host })
  stubApi(() => ({ body: {} }))

  const badEvent = await worker.request('board.submitPrReview', {
    number: 21,
    event: 'MERGE',
    body: 'x'
  })
  assert.equal(badEvent.ok, false)

  const missingSummary = await worker.request('board.submitPrReview', {
    number: 21,
    event: 'REQUEST_CHANGES',
    body: '   '
  })
  assert.equal(missingSummary.ok, false)
})

test('board.submitPrReview succeeds and invalidates the cached PR detail', async () => {
  const host = mockHost({ settings: { githubToken: 'test-token' } })
  const worker = await mountWorker(main, { host })
  const { calls } = stubApi((url) => {
    if (url.includes('/pulls/21/reviews')) {
      return {
        body: {
          id: 31,
          user: { login: 'bob' },
          body: '可以合入',
          html_url: 'https://github.com/acme/demo/pull/21#pullrequestreview-31',
          submitted_at: '2026-12-10T12:00:00Z',
          state: 'APPROVED'
        }
      }
    }
    return { body: prDetailPayload(21) }
  })

  const first = await worker.request('board.getPrDetail', { owner: 'acme', name: 'pr-cache', number: 21 })
  assert.equal(first.ok, true)

  const submitted = await worker.request('board.submitPrReview', {
    owner: 'acme',
    name: 'pr-cache',
    number: 21,
    event: 'APPROVE',
    body: '可以合入'
  })
  assert.equal(submitted.ok, true)
  if (!submitted.ok) return
  assert.equal(submitted.review.reviewState, 'approved')

  const graphqlBefore = calls.filter((call) => !call.url.includes('/reviews')).length
  const second = await worker.request('board.getPrDetail', {
    owner: 'acme',
    name: 'pr-cache',
    number: 21
  })
  assert.equal(second.ok, true)
  const graphqlAfter = calls.filter((call) => !call.url.includes('/reviews')).length
  assert.equal(graphqlAfter, graphqlBefore + 1)
})

// --- Drawer UI fixtures ---

function issueDetailFixture(viewerLogin: string | null = 'bob', comments = ['收到']) {
  return {
    kind: 'issue' as const,
    number: 7,
    title: 'Login fails on retry',
    url: 'https://github.com/acme/demo/issues/7',
    state: 'open' as const,
    body: '正文',
    author: 'alice',
    assignees: [],
    labels: [],
    comments: comments.map((body, index) => ({
      author: 'bob',
      body,
      url: `https://github.com/acme/demo/issues/7#issuecomment-${index + 1}`,
      createdAt: '2026-12-10T11:00:00Z'
    })),
    updatedAt: '2026-12-10T10:00:00Z',
    viewerLogin
  }
}

function prDetailFixture(
  extra: { viewerLogin?: string | null; state?: 'open' | 'closed' | 'merged'; author?: string } = {}
) {
  return {
    kind: 'pr' as const,
    number: 21,
    title: 'Fix login',
    url: 'https://github.com/acme/demo/pull/21',
    state: extra.state ?? ('open' as const),
    body: 'PR 正文',
    author: extra.author ?? 'alice',
    assignees: [],
    labels: [],
    headRef: 'fix-login',
    baseRef: 'main',
    draft: false,
    merged: (extra.state ?? 'open') === 'merged',
    reviewDecision: 'REVIEW_REQUIRED' as const,
    reviewState: 'pending' as const,
    comments: [],
    reviews: [],
    timeline: [],
    updatedAt: '2026-12-10T10:00:00Z',
    viewerLogin: extra.viewerLogin ?? 'bob'
  }
}

function openIssueDrawer(overrides: {
  fetchDetail?: (number: number, refresh: boolean) => Promise<{ ok: true; detail: ReturnType<typeof issueDetailFixture> }>
  addComment?: Parameters<typeof createDetailDrawer>[1]['addComment']
  openExternal?: (url: string) => void
}) {
  const calls: { number: number; refresh: boolean }[] = []
  const drawer = createDetailDrawer(
    () => 'acme/demo',
    {
      fetchDetail: overrides.fetchDetail ?? (async (number: number, refresh: boolean) => {
        calls.push({ number, refresh })
        await flush()
        return { ok: true, detail: issueDetailFixture() }
      }),
      addComment: overrides.addComment,
      openExternal: overrides.openExternal ?? (() => {})
    }
  )
  return { drawer, calls }
}

function openPrDrawer(overrides: {
  fetchPrDetail?: (number: number, refresh: boolean) => Promise<{ ok: true; detail: ReturnType<typeof prDetailFixture> }>
  addComment?: Parameters<typeof createDetailDrawer>[1]['addComment']
  submitReview?: Parameters<typeof createDetailDrawer>[1]['submitReview']
  onPrReviewSynced?: (number: number, reviewState: 'approved' | 'changes_requested' | 'commented') => void
  openExternal?: (url: string) => void
} = {}) {
  const calls: { number: number; refresh: boolean }[] = []
  const drawer = createDetailDrawer(
    () => 'acme/demo',
    {
      fetchPrDetail: overrides.fetchPrDetail ?? (async (number: number, refresh: boolean) => {
        calls.push({ number, refresh })
        await flush()
        return { ok: true, detail: prDetailFixture() }
      }),
      addComment: overrides.addComment,
      submitReview: overrides.submitReview,
      onPrReviewSynced: overrides.onPrReviewSynced,
      openExternal: overrides.openExternal ?? (() => {})
    }
  )
  return { drawer, calls }
}

// --- Drawer UI: comment composer ---

test('issue drawer comment succeeds, refetches, and shows the new timeline entry', async () => {
  installUiEnv()
  const posted: { kind: string; number: number; body: string }[] = []
  const { drawer, calls } = openIssueDrawer({
    fetchDetail: async (number: number, refresh: boolean) => {
      calls.push({ number, refresh })
      await flush()
      // After the mutation the refetch carries the new comment.
      return { ok: true, detail: issueDetailFixture('bob', refresh ? ['收到', '刚补充了一条'] : ['收到']) }
    },
    addComment: async (kind, number, body) => {
      posted.push({ kind, number, body })
      await flush()
      return { ok: true }
    }
  })

  drawer.openIssue({ number: 7, title: 't', url: 'https://github.com/acme/demo/issues/7' })
  await flush()
  await flush()
  const backdrop = drawer.element as unknown as FakeElement
  const input = backdrop.findByClass('ghb-comment-input')[0]
  assert.ok(input)
  input.value = '刚补充了一条'
  backdrop.findByClass('ghb-comment-submit')[0].dispatchEvent(new FakeEvent('click'))
  await flush()
  await flush()
  await flush()

  assert.deepEqual(posted, [{ kind: 'issue', number: 7, body: '刚补充了一条' }])
  // The drawer invalidated its cache and refetched the detail.
  assert.ok(calls.some((call) => call.refresh === true))
  assert.ok(backdrop.textContent.includes('刚补充了一条'))
  // The box clears on success.
  assert.equal(backdrop.findByClass('ghb-comment-input')[0].value, '')
})

test('issue drawer comment rejects an empty body without any request', async () => {
  installUiEnv()
  let posted = 0
  const { drawer } = openIssueDrawer({
    addComment: async () => {
      posted += 1
      return { ok: true }
    }
  })
  drawer.openIssue({ number: 7, title: 't', url: 'https://github.com/acme/demo/issues/7' })
  await flush()
  await flush()
  const backdrop = drawer.element as unknown as FakeElement
  backdrop.findByClass('ghb-comment-submit')[0].dispatchEvent(new FakeEvent('click'))
  await flush()
  assert.equal(posted, 0)
  const error = backdrop.findByClass('ghb-mutation-error')[0]
  assert.equal(error.hidden, false)
  assert.ok(error.textContent.includes('先写点内容'))
})

test('comment 401 keeps the draft and shows a permission hint with an open-in-GitHub shortcut', async () => {
  const { externalUrls } = installUiEnv()
  const openExternal = (url: string): void => {
    externalUrls.push(url)
  }
  const { drawer } = openIssueDrawer({
    addComment: async () => {
      await flush()
      return { ok: false, error: { code: 'no_token', message: 'GitHub token 无效或已过期，写入被拒绝。' } }
    },
    openExternal
  })
  drawer.openIssue({ number: 7, title: 't', url: 'https://github.com/acme/demo/issues/7' })
  await flush()
  await flush()
  const backdrop = drawer.element as unknown as FakeElement
  const input = backdrop.findByClass('ghb-comment-input')[0]
  input.value = '别丢了这条草稿'
  backdrop.findByClass('ghb-comment-submit')[0].dispatchEvent(new FakeEvent('click'))
  await flush()
  await flush()

  const error = backdrop.findByClass('ghb-mutation-error')[0]
  assert.equal(error.hidden, false)
  assert.ok(error.textContent.includes('写入凭证'))
  assert.ok(error.textContent.includes('排查'))
  // The draft survives the failure.
  assert.equal(backdrop.findByClass('ghb-comment-input')[0].value, '别丢了这条草稿')
  const openBtn = backdrop.findByClass('ghb-mutation-open')[0]
  assert.ok(openBtn)
  openBtn.dispatchEvent(new FakeEvent('click'))
  assert.deepEqual(externalUrls, ['https://github.com/acme/demo/issues/7'])
})

test('PR drawer comment posts with kind pr', async () => {
  installUiEnv()
  const posted: { kind: string; number: number; body: string }[] = []
  const { drawer } = openPrDrawer({
    addComment: async (kind, number, body) => {
      posted.push({ kind, number, body })
      return { ok: true }
    }
  })
  drawer.openPr({ number: 21, title: 't', url: 'https://github.com/acme/demo/pull/21' })
  await flush()
  await flush()
  const backdrop = drawer.element as unknown as FakeElement
  backdrop.findByClass('ghb-comment-input')[0].value = '看了，正文没问题。'
  backdrop.findByClass('ghb-comment-submit')[0].dispatchEvent(new FakeEvent('click'))
  await flush()
  await flush()
  assert.deepEqual(posted, [{ kind: 'pr', number: 21, body: '看了，正文没问题。' }])
})

// --- Drawer UI: PR review panel ---

test('PR review submit sends the verdict and syncs the board badge', async () => {
  installUiEnv()
  const submitted: { number: number; event: string; body: string }[] = []
  const synced: { number: number; reviewState: string }[] = []
  const { drawer, calls } = openPrDrawer({
    submitReview: async (number, event, body) => {
      submitted.push({ number, event, body })
      await flush()
      return { ok: true, reviewState: 'approved' }
    },
    onPrReviewSynced: (number, reviewState) => {
      synced.push({ number, reviewState })
    }
  })
  drawer.openPr({ number: 21, title: 't', url: 'https://github.com/acme/demo/pull/21' })
  await flush()
  await flush()
  const backdrop = drawer.element as unknown as FakeElement

  const options = backdrop.findByClass('ghb-review-option')
  assert.equal(options.length, 3)
  assert.ok(options.every((option) => option.disabled === false))

  const approve = options.find((option) => option.value === 'APPROVE') ?? options[0]
  approve.checked = true
  approve.dispatchEvent(new FakeEvent('change'))
  backdrop.findByClass('ghb-review-body')[0].value = '可以合入'
  backdrop.findByClass('ghb-review-submit')[0].dispatchEvent(new FakeEvent('click'))
  await flush()
  await flush()
  await flush()

  assert.deepEqual(submitted, [{ number: 21, event: 'APPROVE', body: '可以合入' }])
  assert.deepEqual(synced, [{ number: 21, reviewState: 'approved' }])
  assert.ok(calls.some((call) => call.refresh === true))
})

test('review submit requires a summary for Request Changes and Comment', async () => {
  installUiEnv()
  let submitted = 0
  const { drawer } = openPrDrawer({
    submitReview: async () => {
      submitted += 1
      return { ok: true, reviewState: 'commented' }
    }
  })
  drawer.openPr({ number: 21, title: 't', url: 'https://github.com/acme/demo/pull/21' })
  await flush()
  await flush()
  const backdrop = drawer.element as unknown as FakeElement
  // The default verdict is Comment with an empty summary.
  backdrop.findByClass('ghb-review-submit')[0].dispatchEvent(new FakeEvent('click'))
  await flush()
  assert.equal(submitted, 0)
  assert.ok(backdrop.findByClass('ghb-mutation-error')[0].textContent.includes('评审总评'))
})

test('viewing your own PR disables Approve and Request Changes but keeps Comment', async () => {
  installUiEnv()
  const { drawer } = openPrDrawer({
    fetchPrDetail: async () => {
      await flush()
      return { ok: true, detail: prDetailFixture({ viewerLogin: 'alice', author: 'alice' }) }
    }
  })
  drawer.openPr({ number: 21, title: 't', url: 'https://github.com/acme/demo/pull/21' })
  await flush()
  await flush()
  const backdrop = drawer.element as unknown as FakeElement
  const options = backdrop.findByClass('ghb-review-option')
  const byValue = (value: string): FakeElement =>
    options.find((option) => option.value === value) ?? options[0]
  assert.equal(byValue('APPROVE').disabled, true)
  assert.equal(byValue('REQUEST_CHANGES').disabled, true)
  assert.equal(byValue('COMMENT').disabled, false)
  assert.ok(backdrop.textContent.includes('自己的 PR'))
  assert.equal(reviewBlockReason('alice', 'alice', 'open') !== null, true)
  assert.equal(reviewBlockReason('alice', 'bob', 'open'), null)
})

test('merged and closed PRs disable Approve and Request Changes with a reason', async () => {
  installUiEnv()
  for (const state of ['merged', 'closed'] as const) {
    const { drawer } = openPrDrawer({
      fetchPrDetail: async () => {
        await flush()
        return { ok: true, detail: prDetailFixture({ state, viewerLogin: 'bob', author: 'alice' }) }
      }
    })
    drawer.openPr({ number: 21, title: 't', url: 'https://github.com/acme/demo/pull/21' })
    await flush()
    await flush()
    const backdrop = drawer.element as unknown as FakeElement
    const options = backdrop.findByClass('ghb-review-option')
    const byValue = (value: string): FakeElement =>
      options.find((option) => option.value === value) ?? options[0]
    assert.equal(byValue('APPROVE').disabled, true)
    assert.equal(byValue('REQUEST_CHANGES').disabled, true)
    assert.equal(byValue('COMMENT').disabled, false)
    assert.ok(backdrop.textContent.includes(state === 'merged' ? '已合并' : '已关闭'))
    drawer.close()
  }
  assert.equal(reviewBlockReason('alice', 'bob', 'merged') !== null, true)
  assert.equal(reviewBlockReason('alice', null, 'open'), null)
})

test('review 403 keeps the summary draft and shows the permission banner', async () => {
  installUiEnv()
  const { drawer } = openPrDrawer({
    submitReview: async () => {
      await flush()
      return { ok: false, error: { code: 'token_forbidden', message: 'GitHub 拒绝了写入。' } }
    }
  })
  drawer.openPr({ number: 21, title: 't', url: 'https://github.com/acme/demo/pull/21' })
  await flush()
  await flush()
  const backdrop = drawer.element as unknown as FakeElement
  backdrop.findByClass('ghb-review-body')[0].value = '先别合入，还有问题。'
  backdrop.findByClass('ghb-review-submit')[0].dispatchEvent(new FakeEvent('click'))
  await flush()
  await flush()

  const error = backdrop.findByClass('ghb-mutation-error')[0]
  assert.equal(error.hidden, false)
  assert.ok(error.textContent.includes('只读权限'))
  assert.equal(backdrop.findByClass('ghb-mutation-open').length, 1)
  assert.equal(backdrop.findByClass('ghb-review-body')[0].value, '先别合入，还有问题。')
})

// --- Board sync: review badge patch ---

function prNode(number: number, reviewState: PrNode['reviewState']): PrNode {
  return {
    kind: 'pr',
    number,
    title: 'Fix login',
    url: `https://github.com/acme/demo/pull/${number}`,
    state: 'open',
    status: 'open',
    reviewState,
    author: { login: 'alice', name: null },
    baseRef: 'main',
    headRef: 'fix-login',
    stack: null,
    closesIssues: [7],
    sameIssuePrs: [],
    crossRepoRefs: [],
    updatedAt: '2026-12-10T10:00:00Z'
  }
}

function boardWithPr(): BoardModel {
  return {
    source: 'github',
    repo: { owner: 'acme', name: 'demo', url: 'https://github.com/acme/demo' },
    fetchedAt: '2026-12-10T12:00:00Z',
    stale: false,
    issues: [],
    prs: [prNode(21, 'pending')],
    issueGroups: [],
    prGroups: [{ key: 'standalone', title: '独立 PR', kind: 'standalone', prNumbers: [21] }],
    edges: [],
    issueFocus: {},
    prFocus: {},
    counts: { openIssues: 0, openPrs: 1, hiddenIssues: 0, hiddenPrs: 0 },
    empty: false,
    demo: false
  }
}

test('applyPrReviewBadge flips the badge on Approve and keeps it on Comment', async () => {
  installUiEnv()
  const model = boardWithPr()
  assert.equal(applyPrReviewBadge(model, 21, 'approved'), true)
  assert.equal(model.prs[0].reviewState, 'approved')

  const root = renderPrView(model, {
    surface: 'panel',
    state: { layout: 'tree', focus: { focus: null, history: [] } }
  }) as unknown as FakeElement
  assert.ok(root.findByClass('ghb-pr-review')[0].textContent.includes('已通过'))

  assert.equal(applyPrReviewBadge(model, 21, 'commented'), true)
  assert.equal(model.prs[0].reviewState, 'approved')
  assert.equal(applyPrReviewBadge(model, 21, 'changes_requested'), true)
  assert.equal(model.prs[0].reviewState, 'changes_requested')
  assert.equal(applyPrReviewBadge(model, 999, 'approved'), false)
  assert.equal(applyPrReviewBadge(null, 21, 'approved'), false)
})
