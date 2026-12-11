import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from '../src/worker/main.ts'
import { fetchPrDetail } from '../src/worker/detail.ts'
import type { BoardModel, PrNode } from '../src/worker/model.ts'
import { renderIssueView } from '../src/ui/issues.ts'
import { renderPrFocus } from '../src/ui/pr-focus.ts'
import { renderPrView } from '../src/ui/prs.ts'
import { createDetailDrawer } from '../src/ui/drawer.ts'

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
  getBoundingClientRect(): { top: number; bottom: number; left: number; right: number; width: number; height: number } {
    return { top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0 }
  }
  scrollIntoView(): void {}
  focus(): void {}
}

const restores: (() => void)[] = []
const docListeners = new Map<string, FakeListener[]>()

function installUiEnv(): { panelRequests: { method: string; input: unknown }[]; externalUrls: string[] } {
  const prevDoc = (globalThis as Record<string, unknown>).document
  const prevOrca = (globalThis as Record<string, unknown>).orca
  docListeners.clear()
  const body = new FakeElement('body')
  body.clientWidth = 1000
  const doc = {
    body,
    createElement: (tag: string) => new FakeElement(tag),
    createElementNS: (_ns: string, tag: string) => new FakeElement(tag),
    createTextNode: (text: string) => Object.assign(new FakeNode(), { _text: text }),
    addEventListener: (type: string, fn: FakeListener) => {
      const list = docListeners.get(type) ?? []
      list.push(fn)
      docListeners.set(type, list)
    },
    removeEventListener: (type: string, fn: FakeListener) => {
      const list = docListeners.get(type) ?? []
      docListeners.set(type, list.filter((l) => l !== fn))
    }
  }
  const panelRequests: { method: string; input: unknown }[] = []
  const externalUrls: string[] = []
  const orcaStub = {
    panels: {
      request: async (method: string, input: unknown) => {
        panelRequests.push({ method, input })
        return { ok: true }
      }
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
  return { panelRequests, externalUrls }
}

afterEach(() => {
  for (const restore of restores.splice(0)) restore()
})

const flush = async (): Promise<void> => {
  await new Promise((resolve) => setTimeout(resolve, 10))
}

// --- Fixtures ---

function prNode(number: number, title: string, extra: Partial<PrNode> = {}): PrNode {
  return {
    kind: 'pr',
    number,
    title,
    url: `https://github.com/acme/demo/pull/${number}`,
    state: 'open',
    status: 'open',
    reviewState: 'pending',
    author: { login: 'alice', name: null },
    baseRef: 'main',
    headRef: 'fix-login',
    stack: null,
    closesIssues: [7],
    sameIssuePrs: [],
    crossRepoRefs: [],
    updatedAt: '2026-12-10T10:00:00Z',
    ...extra
  }
}

function boardModel(): BoardModel {
  const prs = [prNode(21, 'Fix login'), prNode(22, 'Second attempt')]
  return {
    source: 'github',
    repo: { owner: 'acme', name: 'demo', url: 'https://github.com/acme/demo' },
    fetchedAt: '2026-12-10T12:00:00Z',
    stale: false,
    issues: [
      {
        kind: 'issue',
        number: 7,
        title: 'Login fails on retry',
        url: 'https://github.com/acme/demo/issues/7',
        state: 'open',
        workState: 'todo',
        assignees: [],
        labels: [{ name: 'bug', color: 'd73a4a' }],
        parent: null,
        subIssues: [],
        blockedBy: [],
        blocking: [],
        duplicateOf: null,
        relatesTo: [],
        closedByPrs: [21],
        crossRepoRefs: [],
        updatedAt: '2026-12-10T10:00:00Z'
      }
    ],
    prs,
    issueGroups: [{ key: 'orphan', title: '其他 issue', kind: 'orphan', issueNumbers: [7] }],
    prGroups: [{ key: 'issue:7', title: 'Fix login', kind: 'issue', prNumbers: [21, 22] }],
    edges: [],
    issueFocus: {},
    prFocus: {},
    counts: { openIssues: 1, openPrs: 2, hiddenIssues: 0, hiddenPrs: 0 },
    empty: false,
    demo: false
  }
}

function prDetailFixture() {
  return {
    kind: 'pr' as const,
    number: 21,
    title: 'Fix login',
    url: 'https://github.com/acme/demo/pull/21',
    state: 'open' as const,
    body: '修复登录重试的正文',
    author: 'alice',
    assignees: [],
    labels: [{ name: 'bug', color: 'd73a4a' }],
    headRef: 'fix-login',
    baseRef: 'main',
    draft: false,
    merged: false,
    reviewDecision: 'APPROVED' as const,
    reviewState: 'approved' as const,
    comments: [
      {
        author: 'bob',
        body: '看了，正文没问题。',
        url: 'https://github.com/acme/demo/pull/21#issuecomment-1',
        createdAt: '2026-12-10T11:00:00Z'
      }
    ],
    reviews: [
      {
        author: 'carol',
        body: '可以合入',
        url: 'https://github.com/acme/demo/pull/21#pullrequestreview-1',
        createdAt: '2026-12-10T11:30:00Z',
        state: 'APPROVED' as const
      }
    ],
    timeline: [
      {
        kind: 'comment' as const,
        author: 'bob',
        body: '看了，正文没问题。',
        url: 'https://github.com/acme/demo/pull/21#issuecomment-1',
        createdAt: '2026-12-10T11:00:00Z'
      },
      {
        kind: 'review' as const,
        author: 'carol',
        body: '可以合入',
        url: 'https://github.com/acme/demo/pull/21#pullrequestreview-1',
        createdAt: '2026-12-10T11:30:00Z',
        state: 'APPROVED' as const
      }
    ],
    updatedAt: '2026-12-10T10:00:00Z'
  }
}

function drawerWithPrFetch(surface: 'panel' | 'editor' = 'editor') {
  const calls: { number: number; refresh: boolean }[] = []
  const drawer = createDetailDrawer(() => 'acme/demo', {
    fetchPrDetail: async (number: number, refresh: boolean) => {
      calls.push({ number, refresh })
      await flush()
      return { ok: true, detail: prDetailFixture() }
    },
    openExternal: () => {}
  }, { surface })
  return { drawer, calls }
}

// --- PR drawer: open, fetch, render ---

test('clicking a GitHub PR row opens the PR drawer and fetches detail on demand', async () => {
  installUiEnv()
  const { drawer, calls } = drawerWithPrFetch()
  const model = boardModel()
  const root = renderPrView(model, {
    surface: 'editor',
    state: { layout: 'tree', focus: { focus: null, history: [] } },
    onPrOpen: (pr) => drawer.openPr({ number: pr.number, title: pr.title, url: pr.url })
  }) as unknown as FakeElement

  const row = root.findByClass('ghb-pr-row')[0]
  row.dispatchEvent(new FakeEvent('click'))
  await flush()

  assert.equal(calls.length, 1)
  assert.deepEqual(calls[0], { number: 21, refresh: false })
  const backdrop = drawer.element as unknown as FakeElement
  assert.equal(backdrop.hidden, false)
  assert.ok(backdrop.findByClass('ghb-drawer-title')[0].textContent.includes('Fix login'))
  // Branch direction, labels and timeline render in place.
  assert.ok(backdrop.findByClass('ghb-drawer-branch')[0].textContent.includes('fix-login → main'))
  assert.ok(backdrop.findByClass('ghb-drawer-review')[0].textContent.includes('已通过'))
  assert.ok(backdrop.findByClass('ghb-drawer-labels')[0].textContent.includes('bug'))
  assert.ok(backdrop.textContent.includes('修复登录重试的正文'))
  assert.ok(backdrop.textContent.includes('可以合入'))
})

test('issue tail PR chips open the PR drawer', async () => {
  installUiEnv()
  const { drawer, calls } = drawerWithPrFetch()
  const model = boardModel()
  const root = renderIssueView(model, {
    surface: 'panel',
    showClosed: false,
    onPrChip: (number) => {
      const pr = model.prs.find((candidate) => candidate.number === number)
      drawer.openPr({ number, title: pr?.title ?? '', url: pr?.url ?? '' })
    }
  }) as unknown as FakeElement

  const chip = root.findAll(
    (el) => el.tagName === 'button' && el.classList.contains('ghb-pr-chip')
  )[0]
  chip.dispatchEvent(new FakeEvent('click'))
  await flush()
  assert.deepEqual(calls, [{ number: 21, refresh: false }])
  assert.equal(drawer.isOpen(), true)
})

test('reopening a PR hits the session cache; the refresh button refetches', async () => {
  installUiEnv()
  const { drawer, calls } = drawerWithPrFetch()
  drawer.openPr({ number: 21, title: 't', url: 'https://github.com/acme/demo/pull/21' })
  await flush()
  assert.equal(calls.length, 1)

  drawer.close()
  drawer.openPr({ number: 21, title: 't', url: 'https://github.com/acme/demo/pull/21' })
  await flush()
  assert.equal(calls.length, 1)

  const backdrop = drawer.element as unknown as FakeElement
  backdrop.findByClass('ghb-drawer-refresh')[0].dispatchEvent(new FakeEvent('click'))
  await flush()
  assert.equal(calls.length, 2)
  assert.deepEqual(calls[1], { number: 21, refresh: true })
})

test('PR focus button keeps switching focus without opening the drawer', async () => {
  installUiEnv()
  const { drawer, calls } = drawerWithPrFetch()
  const model = boardModel()
  let changed = 0
  const root = renderPrView(model, {
    surface: 'editor',
    state: { layout: 'tree', focus: { focus: null, history: [] } },
    onPrOpen: (pr) => drawer.openPr({ number: pr.number, title: pr.title, url: pr.url }),
    onChange: () => {
      changed += 1
    }
  }) as unknown as FakeElement

  root.findByClass('ghb-pr-focus-btn')[0].dispatchEvent(new FakeEvent('click'))
  await flush()
  assert.equal(calls.length, 0)
  assert.equal(drawer.isOpen(), false)
  // The button still flips the view into its focus layout.
  assert.ok(changed >= 1)
})

test('PR focus center card opens the drawer; neighbor cards only switch focus', async () => {
  installUiEnv()
  const { drawer, calls } = drawerWithPrFetch()
  const focusedModel: BoardModel = {
    ...boardModel(),
    prFocus: { '21': { focus: 21, upstream: [], downstream: [22], tail: [] } }
  }
  let opened = 0
  const root = renderPrFocus(focusedModel, { focus: 21, history: [21] }, {
    surface: 'editor',
    onPrOpen: (pr) => {
      opened += 1
      drawer.openPr({ number: pr.number, title: pr.title, url: pr.url })
    }
  }) as unknown as FakeElement

  root.findByClass('ghb-focus-center')[0].dispatchEvent(new FakeEvent('click'))
  await flush()
  assert.equal(opened, 1)
  assert.deepEqual(calls, [{ number: 21, refresh: false }])

  drawer.close()
  const neighbor = root.findByClass('ghb-focus-node')[0]
  neighbor.dispatchEvent(new FakeEvent('click'))
  await flush()
  // The neighbor only moves the focus; it never triggers a detail fetch.
  assert.equal(opened, 1)
})

test('wide editor surfaces render the two-column workbench; narrow panels collapse', async () => {
  installUiEnv()
  const wide = drawerWithPrFetch('editor')
  wide.drawer.openPr({ number: 21, title: 't', url: 'https://github.com/acme/demo/pull/21' })
  await flush()
  const wideDrawer = wide.drawer.element as unknown as FakeElement
  assert.equal(wideDrawer.findByClass('ghb-drawer')[0].dataset.layout, 'wide')
  assert.equal(wideDrawer.findByClass('ghb-drawer-main').length, 1)
  assert.equal(wideDrawer.findByClass('ghb-drawer-side').length, 1)
  // The side column keeps the timeline and the #45 review placeholder.
  assert.ok(wideDrawer.findByClass('ghb-drawer-side')[0].textContent.includes('讨论'))
  assert.ok(wideDrawer.textContent.includes('改动文件'))

  const narrow = drawerWithPrFetch('panel')
  narrow.drawer.openPr({ number: 21, title: 't', url: 'https://github.com/acme/demo/pull/21' })
  await flush()
  const narrowDrawer = narrow.drawer.element as unknown as FakeElement
  const narrowAside = narrowDrawer.findByClass('ghb-drawer')[0]
  assert.equal(narrowAside.dataset.layout, 'narrow')
  assert.equal(narrowAside.dataset.surface, 'panel')
  // Narrow mode offers 正文/讨论/改动文件 tabs so body and discussion stay readable.
  assert.ok(narrowDrawer.findByClass('ghb-drawer-tab').some((tab) => tab.textContent === '正文'))
  assert.ok(narrowDrawer.findByClass('ghb-drawer-tab').some((tab) => tab.textContent === '讨论'))
})

// --- Worker seam: on-demand PR detail fetch, cache, refresh ---

function stubPrFetch(
  answer: (variables: Record<string, unknown>) => { status?: number; body: unknown }
): { calls: { operationName: string; variables: Record<string, unknown> }[] } {
  const original = globalThis.fetch
  const calls: { operationName: string; variables: Record<string, unknown> }[] = []
  globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as {
      operationName?: string
      variables?: Record<string, unknown>
    }
    calls.push({ operationName: String(body.operationName ?? ''), variables: body.variables ?? {} })
    const result = answer(body.variables ?? {})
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

function prPayload(number: number, title: string) {
  return {
    data: {
      repository: {
        pullRequest: {
          number,
          title,
          url: `https://github.com/acme/detail/pull/${number}`,
          state: 'OPEN',
          body: 'PR 正文',
          updatedAt: '2026-12-10T10:00:00Z',
          author: { login: 'alice' },
          assignees: { nodes: [] },
          labels: { nodes: [{ name: 'bug', color: 'd73a4a' }] },
          baseRefName: 'main',
          headRefName: 'fix-login',
          isDraft: false,
          merged: false,
          reviewDecision: 'CHANGES_REQUESTED',
          comments: {
            nodes: [
              {
                author: { login: 'bob' },
                body: '补个测试',
                url: 'https://github.com/acme/detail/pull/7#issuecomment-1',
                createdAt: '2026-12-10T11:00:00Z'
              }
            ]
          },
          reviews: {
            nodes: [
              {
                author: { login: 'carol' },
                body: '需要改',
                url: 'https://github.com/acme/detail/pull/7#pullrequestreview-1',
                submittedAt: '2026-12-10T11:30:00Z',
                state: 'CHANGES_REQUESTED'
              }
            ]
          }
        }
      }
    }
  }
}

test('fetchPrDetail assembles branch refs, review state and timeline', async () => {
  const { calls } = stubPrFetch(() => ({ body: prPayload(21, 'Fix login') }))
  const result = await fetchPrDetail(
    {
      repo: { owner: 'acme', name: 'detail', url: 'https://github.com/acme/detail' },
      token: 'token',
      number: 21
    },
    {}
  )
  assert.equal(calls[0].operationName, 'BoardPrDetail')
  assert.equal(result.ok, true)
  if (!result.ok) return
  assert.equal(result.detail.headRef, 'fix-login')
  assert.equal(result.detail.baseRef, 'main')
  assert.equal(result.detail.reviewState, 'changes_requested')
  assert.deepEqual(result.detail.labels, [{ name: 'bug', color: 'd73a4a' }])
  assert.equal(result.detail.timeline.length, 2)
  assert.deepEqual(
    result.detail.timeline.map((entry) => entry.kind),
    ['comment', 'review']
  )
})

test('fetchPrDetail surfaces a 401 as a structured auth error', async () => {
  stubPrFetch(() => ({ status: 401, body: {} }))
  const result = await fetchPrDetail(
    {
      repo: { owner: 'acme', name: 'detail', url: 'https://github.com/acme/detail' },
      token: 'expired',
      number: 21
    },
    {}
  )
  assert.equal(result.ok, false)
  if (result.ok) return
  assert.equal(result.error.code, 'no_token')
})

test('board.getPrDetail caches per repo+kind+number until refresh', async () => {
  const host = mockHost({ settings: { githubToken: 'test-token' } })
  const worker = await mountWorker(main, { host })
  const { calls } = stubPrFetch((variables) => ({
    body: prPayload(Number(variables.number), 'Cached PR')
  }))

  const input = { owner: 'acme', name: 'detail-cache', number: 21 }
  const first = await worker.request('board.getPrDetail', input)
  assert.equal(first.ok, true)

  const second = await worker.request('board.getPrDetail', input)
  assert.equal(second.ok, true)
  assert.equal(calls.length, 1)

  const refreshed = await worker.request('board.getPrDetail', { ...input, refresh: true })
  assert.equal(refreshed.ok, true)
  assert.equal(calls.length, 2)
})

test('board.getPrDetail rejects an invalid PR number', async () => {
  const host = mockHost({ settings: { githubToken: 'test-token' } })
  const worker = await mountWorker(main, { host })
  const result = await worker.request('board.getPrDetail', { number: 0 })
  assert.equal(result.ok, false)
})
