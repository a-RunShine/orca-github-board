import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from '../src/worker/main.ts'
import { fetchIssueDetail } from '../src/worker/detail.ts'
import type { BoardModel, IssueNode, PrNode } from '../src/worker/model.ts'
import { renderIssueView } from '../src/ui/issues.ts'
import { renderWaveView } from '../src/ui/waves.ts'
import { renderPrView } from '../src/ui/prs.ts'
import { createIssueDrawer } from '../src/ui/drawer.ts'
import { renderMarkdown } from '../src/ui/markdown.ts'

// --- Minimal DOM & Orca UI test harness (mirrors tests/local-ui-open.test.ts) ---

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

function fireDocKeydown(key: string): void {
  const event = new FakeEvent('keydown', { key })
  for (const listener of docListeners.get('keydown') ?? []) listener(event)
}

afterEach(() => {
  for (const restore of restores.splice(0)) restore()
})

const flush = async (): Promise<void> => {
  await new Promise((resolve) => setTimeout(resolve, 10))
}

// --- Fixtures ---

function githubIssue(number: number, title: string, extra: Partial<IssueNode> = {}): IssueNode {
  return {
    kind: 'issue',
    number,
    title,
    url: `https://github.com/acme/demo/issues/${number}`,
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
    closedByPrs: [],
    crossRepoRefs: [],
    updatedAt: '2026-12-10T10:00:00Z',
    ...extra
  }
}

function githubModel(): BoardModel {
  const issues = [githubIssue(7, 'Login fails on retry'), githubIssue(8, 'Session store')]
  return {
    source: 'github',
    repo: { owner: 'acme', name: 'demo', url: 'https://github.com/acme/demo' },
    fetchedAt: '2026-12-10T12:00:00Z',
    stale: false,
    issues,
    prs: [],
    issueGroups: [{ key: 'orphan', title: '其他 issue', kind: 'orphan', issueNumbers: [7, 8] }],
    prGroups: [],
    edges: [],
    issueFocus: {},
    prFocus: {},
    counts: { openIssues: 2, openPrs: 0, hiddenIssues: 0, hiddenPrs: 0 },
    empty: false,
    demo: false
  }
}

function prModelWithIssueChip(): BoardModel {
  const pr: PrNode = {
    kind: 'pr',
    number: 21,
    title: 'Fix login',
    url: 'https://github.com/acme/demo/pull/21',
    state: 'open',
    status: 'open',
    reviewState: 'none',
    author: { login: 'alice', name: null },
    baseRef: 'main',
    headRef: 'fix-login',
    stack: null,
    closesIssues: [7],
    sameIssuePrs: [],
    crossRepoRefs: [],
    updatedAt: '2026-12-10T10:00:00Z'
  }
  return {
    ...githubModel(),
    prs: [pr],
    prGroups: [{ key: 'issue:7', title: 'Fix login', kind: 'issue', prNumbers: [21] }]
  }
}

const DETAIL_BODY = [
  '## 背景',
  '',
  '- 第一项',
  '- [ ] 待办事项',
  '- [x] 已完成事项',
  '',
  '行内 `code` 示例，详见 [文档](https://example.com/docs)。',
  '',
  '```js',
  'const a = 1;',
  '```',
  '',
  '<script>alert(1)</script>'
].join('\n')

function detailFixture() {
  return {
    kind: 'issue' as const,
    number: 7,
    title: 'Login fails on retry',
    url: 'https://github.com/acme/demo/issues/7',
    state: 'open' as const,
    body: DETAIL_BODY,
    author: 'alice',
    assignees: [],
    labels: [{ name: 'bug', color: 'd73a4a' }],
    comments: [
      {
        author: 'bob',
        body: '我复现了，`retry` 那里抛错。',
        url: 'https://github.com/acme/demo/issues/7#issuecomment-1',
        createdAt: '2026-12-10T11:00:00Z'
      }
    ],
    updatedAt: '2026-12-10T10:00:00Z'
  }
}

function drawerWithFetch() {
  const calls: { number: number; refresh: boolean }[] = []
  const drawer = createIssueDrawer(() => 'acme/demo', {
    fetchDetail: async (number: number, refresh: boolean) => {
      calls.push({ number, refresh })
      await flush()
      return { ok: true, detail: detailFixture() }
    },
    openExternal: () => {}
  })
  return { drawer, calls }
}

// --- Issue drawer: open, cache, refresh ---

test('clicking a GitHub issue row opens the drawer and fetches detail on demand', async () => {
  installUiEnv()
  const { drawer, calls } = drawerWithFetch()
  const model = githubModel()
  const root = renderIssueView(model, {
    surface: 'panel',
    showClosed: false,
    onIssueOpen: (issue) => drawer.open({ number: issue.number, title: issue.title, url: issue.url })
  }) as unknown as FakeElement

  const row = root.findByClass('ghb-issue-row')[0]
  row.dispatchEvent(new FakeEvent('click'))
  await flush()

  assert.equal(calls.length, 1)
  assert.deepEqual(calls[0], { number: 7, refresh: false })
  const backdrop = drawer.element as unknown as FakeElement
  assert.equal(backdrop.hidden, false)
  assert.ok(backdrop.findByClass('ghb-drawer-title')[0].textContent.includes('Login fails on retry'))
  // Header keeps the secondary GitHub entry and refresh action.
  assert.equal(backdrop.findByClass('ghb-drawer-open').length, 1)
  assert.equal(backdrop.findByClass('ghb-drawer-refresh').length, 1)
  // Labels render in the header.
  assert.ok(backdrop.findByClass('ghb-drawer-labels')[0].textContent.includes('bug'))
})

test('reopening hits the session cache; the refresh button refetches', async () => {
  installUiEnv()
  const { drawer, calls } = drawerWithFetch()
  const open = (number: number): void => {
    drawer.open({ number, title: `t${number}`, url: `https://github.com/acme/demo/issues/${number}` })
  }
  open(7)
  await flush()
  assert.equal(calls.length, 1)

  drawer.close()
  open(7)
  await flush()
  assert.equal(calls.length, 1)

  const backdrop = drawer.element as unknown as FakeElement
  backdrop.findByClass('ghb-drawer-refresh')[0].dispatchEvent(new FakeEvent('click'))
  await flush()
  assert.equal(calls.length, 2)
  assert.deepEqual(calls[1], { number: 7, refresh: true })
})

test('drawer closes via close button, backdrop click, and Esc', async () => {
  installUiEnv()
  const { drawer } = drawerWithFetch()

  drawer.open({ number: 7, title: 't', url: 'https://github.com/acme/demo/issues/7' })
  await flush()
  const backdrop = drawer.element as unknown as FakeElement
  assert.equal(drawer.isOpen(), true)

  backdrop.findByClass('ghb-drawer-close')[0].dispatchEvent(new FakeEvent('click'))
  assert.equal(drawer.isOpen(), false)

  drawer.open({ number: 7, title: 't', url: 'https://github.com/acme/demo/issues/7' })
  await flush()
  const inner = backdrop.findByClass('ghb-drawer')[0]
  const innerClick = new FakeEvent('click')
  innerClick.target = inner
  backdrop.dispatchEvent(innerClick)
  assert.equal(drawer.isOpen(), true)
  const outside = new FakeEvent('click')
  outside.target = backdrop
  backdrop.dispatchEvent(outside)
  assert.equal(drawer.isOpen(), false)

  drawer.open({ number: 7, title: 't', url: 'https://github.com/acme/demo/issues/7' })
  await flush()
  fireDocKeydown('Escape')
  assert.equal(drawer.isOpen(), false)
})

test('markdown body and comments render safely', async () => {
  installUiEnv()
  const { drawer } = drawerWithFetch()
  drawer.open({ number: 7, title: 't', url: 'https://github.com/acme/demo/issues/7' })
  await flush()
  const backdrop = drawer.element as unknown as FakeElement
  const md = backdrop.findByClass('ghb-drawer-md')
  assert.ok(md.length >= 2)

  const headings = backdrop.findAll(
    (el) => el.tagName === 'h2' && el.classList.contains('ghb-md-heading')
  )
  assert.equal(headings[0].textContent, '背景')

  const checkboxes = backdrop.findAll(
    (el) => el.tagName === 'input' && el.classList.contains('ghb-md-checkbox')
  )
  assert.equal(checkboxes.length, 2)
  assert.deepEqual(checkboxes.map((box) => box.checked), [false, true])

  const inlineCode = backdrop.findByClass('ghb-md-inline-code')
  assert.ok(inlineCode.some((el) => el.textContent === 'code'))

  const codeBlocks = backdrop.findByClass('ghb-md-code')
  assert.ok(codeBlocks[0].textContent.includes('const a = 1;'))

  const links = backdrop.findAll(
    (el) => el.tagName === 'a' && el.classList.contains('ghb-md-link')
  )
  assert.equal(links[0].getAttribute('href'), 'https://example.com/docs')
  assert.equal(links[0].textContent, '文档')

  // Raw HTML never becomes markup.
  assert.equal(backdrop.findAll((el) => el.tagName === 'script').length, 0)
  assert.ok(backdrop.textContent.includes('<script>alert(1)</script>'))

  // Discussion comment renders author and inline code.
  assert.ok(backdrop.findByClass('ghb-drawer-comment-author')[0].textContent.includes('bob'))
  assert.ok(backdrop.textContent.includes('retry'))
})

// --- Preserved behavior: local files and focus ---

test('local scratch rows still open the file and focus button never opens the drawer', async () => {
  const { panelRequests, externalUrls } = installUiEnv()
  let drawerOpens = 0
  const model: BoardModel = {
    ...githubModel(),
    source: 'local',
    issues: [
      {
        ...githubIssue(1, 'Login flow'),
        displayId: '#01',
        localPath: '.scratch/auth/issues/01-login.md',
        url: ''
      }
    ],
    issueGroups: [
      { key: 'feature:auth', title: 'auth', kind: 'epic', issueNumbers: [1] }
    ]
  }
  let focused: number | null = null
  const root = renderIssueView(model, {
    surface: 'editor',
    showClosed: false,
    onIssueOpen: () => {
      drawerOpens += 1
    },
    onFocus: (number) => {
      focused = number
    }
  }) as unknown as FakeElement

  root.findByClass('ghb-issue-row')[0].dispatchEvent(new FakeEvent('click'))
  assert.equal(drawerOpens, 0)
  assert.equal(externalUrls.length, 0)
  assert.deepEqual(panelRequests, [
    { method: 'board.openFile', input: { path: '.scratch/auth/issues/01-login.md' } }
  ])

  root.findByClass('ghb-focus-btn')[0].dispatchEvent(new FakeEvent('click'))
  assert.equal(drawerOpens, 0)
  assert.equal(focused, 1)
})

test('wave rows open the drawer in GitHub mode without touching focus', async () => {
  installUiEnv()
  const { drawer, calls } = drawerWithFetch()
  const model: BoardModel = {
    ...githubModel(),
    issueWaveGroups: [
      {
        key: 'orphan',
        title: '其他 issue',
        kind: 'orphan',
        waves: [{ index: 1, issueNumbers: [7, 8] }]
      }
    ]
  }
  let focused: number | null = null
  const root = renderWaveView(model, {
    surface: 'panel',
    showClosed: false,
    onFocus: (number) => {
      focused = number
    },
    onIssueOpen: (issue) => drawer.open({ number: issue.number, title: issue.title, url: issue.url })
  }) as unknown as FakeElement

  root.findByClass('ghb-wave-row')[0].dispatchEvent(new FakeEvent('click'))
  await flush()
  assert.deepEqual(calls, [{ number: 7, refresh: false }])
  assert.equal(focused, null)
  assert.equal(drawer.isOpen(), true)
})

test('PR view tail issue chips open the issue drawer', async () => {
  installUiEnv()
  const { drawer, calls } = drawerWithFetch()
  const model = prModelWithIssueChip()
  const root = renderPrView(model, {
    surface: 'panel',
    state: { layout: 'tree', focus: { focus: null, history: [] } },
    onIssueChip: (number) => {
      const issue = model.issues.find((candidate) => candidate.number === number)
      drawer.open({ number, title: issue?.title ?? '', url: issue?.url ?? '' })
    }
  }) as unknown as FakeElement

  const chip = root.findAll(
    (el) => el.tagName === 'button' && el.classList.contains('ghb-pr-chip')
  )[0]
  chip.dispatchEvent(new FakeEvent('click'))
  await flush()
  assert.deepEqual(calls, [{ number: 7, refresh: false }])
  assert.equal(drawer.isOpen(), true)
})

// --- Worker seam: on-demand detail fetch, cache, refresh, errors ---

function stubDetailFetch(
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

function detailPayload(number: number, title: string) {
  return {
    data: {
      repository: {
        issue: {
          number,
          title,
          url: `https://github.com/acme/detail/issues/${number}`,
          state: 'OPEN',
          body: '正文',
          updatedAt: '2026-12-10T10:00:00Z',
          author: { login: 'alice' },
          assignees: { nodes: [] },
          labels: { nodes: [{ name: 'bug', color: 'd73a4a' }] },
          comments: {
            nodes: [
              {
                author: { login: 'bob' },
                body: '收到',
                url: 'https://github.com/acme/detail/issues/7#issuecomment-1',
                createdAt: '2026-12-10T11:00:00Z'
              }
            ]
          }
        }
      }
    }
  }
}

test('fetchIssueDetail assembles body, labels and comments', async () => {
  const { calls } = stubDetailFetch(() => ({ body: detailPayload(7, 'Login fails') }))
  const result = await fetchIssueDetail(
    {
      repo: { owner: 'acme', name: 'detail', url: 'https://github.com/acme/detail' },
      token: 'token',
      number: 7
    },
    {}
  )
  assert.equal(calls[0].operationName, 'BoardIssueDetail')
  assert.equal(result.ok, true)
  if (!result.ok) return
  assert.equal(result.detail.title, 'Login fails')
  assert.equal(result.detail.body, '正文')
  assert.deepEqual(result.detail.labels, [{ name: 'bug', color: 'd73a4a' }])
  assert.equal(result.detail.comments.length, 1)
  assert.equal(result.detail.comments[0].author, 'bob')
})

test('fetchIssueDetail surfaces a 401 as a structured auth error', async () => {
  stubDetailFetch(() => ({ status: 401, body: {} }))
  const result = await fetchIssueDetail(
    {
      repo: { owner: 'acme', name: 'detail', url: 'https://github.com/acme/detail' },
      token: 'expired',
      number: 7
    },
    {}
  )
  assert.equal(result.ok, false)
  if (result.ok) return
  assert.equal(result.error.code, 'no_token')
})

test('board.getIssueDetail caches per repo+kind+number until refresh', async () => {
  const host = mockHost({ settings: { githubToken: 'test-token' } })
  const worker = await mountWorker(main, { host })
  const { calls } = stubDetailFetch((variables) => ({
    body: detailPayload(Number(variables.number), 'Cached title')
  }))

  const input = { owner: 'acme', name: 'detail-cache', number: 7 }
  const first = await worker.request('board.getIssueDetail', input)
  assert.equal(first.ok, true)

  const second = await worker.request('board.getIssueDetail', input)
  assert.equal(second.ok, true)
  assert.equal(calls.length, 1)

  const refreshed = await worker.request('board.getIssueDetail', { ...input, refresh: true })
  assert.equal(refreshed.ok, true)
  assert.equal(calls.length, 2)
})
