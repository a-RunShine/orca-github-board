import { afterEach, assert, test } from 'orca/testing'
import { buildModel } from '../src/worker/build.ts'
import { fetchPrDetail, fetchPrFilesPage } from '../src/worker/detail.ts'
import { createDetailDrawer, referenceUrl, resolveLayout } from '../src/ui/drawer.ts'
import { renderPrView } from '../src/ui/prs.ts'
import { renderIssueFocus } from '../src/ui/issue-focus.ts'
import { renderPrFocus } from '../src/ui/pr-focus.ts'
import type { BoardModel, IssueNode, PrNode } from '../src/worker/model.ts'

// --- Minimal DOM harness (mirrors tests/drawer-relations-history.test.ts) ---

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
  focus(): void {
    const doc = (globalThis as Record<string, unknown>).document as
      | { activeElement?: unknown }
      | undefined
    if (doc) doc.activeElement = this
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
let docBody: FakeElement

function installUiEnv(): { externalUrls: string[] } {
  const prevDoc = (globalThis as Record<string, unknown>).document
  const prevOrca = (globalThis as Record<string, unknown>).orca
  docListeners.clear()
  docBody = new FakeElement('body')
  docBody.clientWidth = 1000
  const doc = {
    body: docBody,
    activeElement: null as unknown,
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
  const externalUrls: string[] = []
  const orcaStub = {
    panels: { request: async () => ({ ok: true }) },
    shell: {
      openExternal: async (url: string) => {
        externalUrls.push(url)
      }
    },
    plugin: { request: async () => ({ ok: false, error: { code: 'unknown', message: 'no' } }) }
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

function keydownCount(): number {
  return docListeners.get('keydown')?.length ?? 0
}

// --- 1. Narrow panel layout detection ---

test('panel defaults to narrow even when the frame body is wide', async () => {
  installUiEnv()
  assert.equal(resolveLayout('panel'), 'narrow')
  assert.equal(resolveLayout('panel', 1400), 'wide')
  assert.equal(resolveLayout('panel', 300), 'narrow')
})

test('panel drawer stays narrow with a wide frame body', async () => {
  installUiEnv()
  docBody.clientWidth = 1400
  const drawer = createDetailDrawer(() => 'acme/demo', {
    fetchDetail: async () => ({
      ok: true,
      detail: {
        kind: 'issue',
        number: 7,
        title: 't',
        url: 'https://github.com/acme/demo/issues/7',
        state: 'open',
        body: '',
        author: null,
        assignees: [],
        labels: [],
        comments: [],
        updatedAt: ''
      }
    }),
    openExternal: () => {}
  }, { surface: 'panel' })
  drawer.openIssue({ number: 7, title: 't', url: 'https://github.com/acme/demo/issues/7' })
  await flush()
  const aside = (drawer.element as unknown as FakeElement).findByClass('ghb-drawer')[0]
  assert.equal(aside.dataset.layout, 'narrow')
  assert.equal(aside.dataset.surface, 'panel')
})

// --- 2. Cross-repo PR URLs ---

test('cross-repo closing PRs keep their kind and link to /pull/', async () => {
  const model = buildModel({
    repo: { owner: 'acme', name: 'demo', url: 'https://github.com/acme/demo' },
    includeClosed: true,
    issues: [
      {
        number: 101,
        title: 'Here',
        url: 'https://github.com/acme/demo/issues/101',
        state: 'OPEN',
        updatedAt: '2026-12-01T10:00:00Z',
        assignees: { nodes: [] },
        labels: { nodes: [] },
        parent: null,
        subIssues: { nodes: [] },
        closedByPullRequestsReferences: {
          nodes: [
            { number: 30, state: 'OPEN', repository: { nameWithOwner: 'other/core' } },
            { number: 31, state: 'OPEN', repository: { nameWithOwner: 'acme/demo' } }
          ]
        }
      }
    ],
    prs: []
  })
  const issue = model.issues.find((entry) => entry.number === 101) as IssueNode
  assert.ok(issue.crossRepoRefs.includes('other/core#30'))
  assert.ok((issue.crossRepoPrRefs ?? []).includes('other/core#30'))
  assert.deepEqual(issue.closedByPrs, [31])
  assert.equal(referenceUrl('other/core#30', 'pr'), 'https://github.com/other/core/pull/30')
  assert.equal(referenceUrl('other/core#99', 'issue'), 'https://github.com/other/core/issues/99')
})

test('drawer cross-repo PR chip opens the /pull/ URL with clean text', async () => {
  const { externalUrls } = installUiEnv()
  const model: BoardModel = {
    source: 'github',
    repo: { owner: 'acme', name: 'demo', url: 'https://github.com/acme/demo' },
    fetchedAt: '2026-12-10T12:00:00Z',
    stale: false,
    issues: [
      {
        kind: 'issue',
        number: 7,
        title: 'Root',
        url: 'https://github.com/acme/demo/issues/7',
        state: 'open',
        workState: 'todo',
        assignees: [],
        labels: [],
        parent: null,
        subIssues: [],
        blockedBy: [],
        blocking: [],
        duplicateOf: null,
        relatesTo: [],
        closedByPrs: [],
        crossRepoRefs: ['other/core#30'],
        crossRepoPrRefs: ['other/core#30'],
        updatedAt: '2026-12-10T10:00:00Z'
      }
    ],
    prs: [],
    issueGroups: [{ key: 'orphan', title: '其他 issue', kind: 'orphan', issueNumbers: [7] }],
    prGroups: [],
    edges: [],
    issueFocus: {},
    prFocus: {},
    counts: { openIssues: 1, openPrs: 0, hiddenIssues: 0, hiddenPrs: 0 },
    empty: false,
    demo: false
  }
  const drawer = createDetailDrawer(() => 'acme/demo', {
    fetchDetail: async () => ({
      ok: true,
      detail: {
        kind: 'issue',
        number: 7,
        title: 'Root',
        url: 'https://github.com/acme/demo/issues/7',
        state: 'open',
        body: '',
        author: null,
        assignees: [],
        labels: [],
        comments: [],
        updatedAt: '2026-12-10T10:00:00Z'
      }
    }),
    openExternal: (url: string) => {
      externalUrls.push(url)
    },
    getModel: () => model
  })
  drawer.openIssue({ number: 7, title: 'Root', url: 'https://github.com/acme/demo/issues/7' })
  await flush()
  await flush()
  const backdrop = drawer.element as unknown as FakeElement
  const external = backdrop.findByClass('ghb-drawer-rel-external')
  assert.equal(external.length, 1)
  assert.equal(external[0].textContent, 'other/core#30')
  external[0].dispatchEvent(new FakeEvent('click'))
  assert.deepEqual(externalUrls, ['https://github.com/other/core/pull/30'])
})

// --- 3. Tail-chip consistency: drawer, not jump ---

function prModelWithIssue(): BoardModel {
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
    source: 'github',
    repo: { owner: 'acme', name: 'demo', url: 'https://github.com/acme/demo' },
    fetchedAt: '2026-12-10T12:00:00Z',
    stale: false,
    issues: [
      {
        kind: 'issue',
        number: 7,
        title: 'Login fails',
        url: 'https://github.com/acme/demo/issues/7',
        state: 'open',
        workState: 'todo',
        assignees: [],
        labels: [],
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
    prs: [pr],
    prGroups: [{ key: 'issue:7', title: 'Fix login', kind: 'issue', prNumbers: [21] }],
    issueGroups: [{ key: 'orphan', title: '其他 issue', kind: 'orphan', issueNumbers: [7] }],
    edges: [],
    issueFocus: { '7': { focus: 7, upstream: [], downstream: [], tail: [21] } },
    prFocus: { '21': { focus: 21, upstream: [], downstream: [], tail: [7] } },
    counts: { openIssues: 1, openPrs: 1, hiddenIssues: 0, hiddenPrs: 0 },
    empty: false,
    demo: false
  }
}

test('PR tree tail chip title points at the drawer and clicks it', async () => {
  installUiEnv()
  const model = prModelWithIssue()
  let opened = 0
  const root = renderPrView(model, {
    surface: 'panel',
    state: { layout: 'tree', focus: { focus: null, history: [] } },
    onIssueChip: () => {
      opened += 1
    }
  }) as unknown as FakeElement
  const chip = root.findAll(
    (el) => el.tagName === 'button' && el.classList.contains('ghb-pr-chip')
  )[0]
  assert.ok(chip.title.includes('在抽屉内打开'))
  chip.dispatchEvent(new FakeEvent('click'))
  assert.equal(opened, 1)
})

test('issue focus tail PR card opens the drawer instead of jumping views', async () => {
  installUiEnv()
  const model = prModelWithIssue()
  let opened = 0
  const root = renderIssueFocus(model, { focus: 7, history: [7] }, {
    surface: 'panel',
    showClosed: false,
    onPrChip: () => {
      opened += 1
    }
  }) as unknown as FakeElement
  const card = root.findAll(
    (el) => el.tagName === 'div' && el.classList.contains('ghb-focus-pr')
  )[0]
  assert.ok(card)
  assert.ok(card.title.includes('在抽屉内打开'))
  card.dispatchEvent(new FakeEvent('click'))
  assert.equal(opened, 1)
})

test('PR focus tail issue chip carries the drawer hint', async () => {
  installUiEnv()
  const model = prModelWithIssue()
  let opened = 0
  const root = renderPrFocus(model, { focus: 21, history: [21] }, {
    surface: 'panel',
    onIssueChip: () => {
      opened += 1
    }
  }) as unknown as FakeElement
  const chip = root.findByClass('ghb-focus-tail-chip')[0]
  assert.ok(chip.title.includes('在抽屉内打开'))
  chip.dispatchEvent(new FakeEvent('click'))
  assert.equal(opened, 1)
})

// --- 4. Listener cleanup on consecutive opens ---

test('consecutive opens keep a single Esc listener; close removes it', async () => {
  installUiEnv()
  const drawer = createDetailDrawer(() => 'acme/demo', {
    fetchDetail: async () => {
      await flush()
      return {
        ok: true,
        detail: {
          kind: 'issue',
          number: 7,
          title: 't',
          url: 'https://github.com/acme/demo/issues/7',
          state: 'open',
          body: '',
          author: null,
          assignees: [],
          labels: [],
          comments: [],
          updatedAt: ''
        }
      }
    },
    openExternal: () => {}
  })
  drawer.openIssue({ number: 7, title: 't', url: 'https://github.com/acme/demo/issues/7' })
  await flush()
  assert.equal(keydownCount(), 1)
  drawer.openIssue({ number: 8, title: 't8', url: 'https://github.com/acme/demo/issues/8' })
  await flush()
  assert.equal(keydownCount(), 1)
  drawer.close()
  assert.equal(keydownCount(), 0)
})

// --- 5. loadSeq race protection ---

test('a slow stale fetch never paints over a newer open of the same number', async () => {
  installUiEnv()
  let releaseFirst: ((value: { ok: true; detail: ReturnType<typeof detailOf> }) => void) | null = null
  let releaseSecond: ((value: { ok: true; detail: ReturnType<typeof detailOf> }) => void) | null = null
  function detailOf(number: number, title: string) {
    return {
      kind: 'issue' as const,
      number,
      title,
      url: `https://github.com/acme/demo/issues/${number}`,
      state: 'open' as const,
      body: title,
      author: null,
      assignees: [],
      labels: [],
      comments: [],
      updatedAt: ''
    }
  }
  let calls = 0
  const drawer = createDetailDrawer(() => 'acme/demo', {
    fetchDetail: async () => {
      calls += 1
      if (calls === 1) {
        const detail = detailOf(7, 'Stale')
        return await new Promise<{ ok: true; detail: ReturnType<typeof detailOf> }>((resolve) => {
          releaseFirst = resolve
        }).then((value) => value)
      }
      const detail = detailOf(7, 'Fresh')
      return await new Promise<{ ok: true; detail: ReturnType<typeof detailOf> }>((resolve) => {
        releaseSecond = resolve
      }).then((value) => value)
    },
    openExternal: () => {}
  })
  drawer.openIssue({ number: 7, title: '', url: '' })
  await flush()
  drawer.openIssue({ number: 7, title: '', url: '' })
  await flush()
  assert.equal(calls, 2)
  // The stale first fetch resolves after the second open started: it must be dropped.
  releaseFirst?.({ ok: true, detail: detailOf(7, 'Stale') })
  await flush()
  await flush()
  const backdrop = drawer.element as unknown as FakeElement
  assert.ok(!backdrop.findByClass('ghb-drawer-title')[0].textContent.includes('Stale'))
  releaseSecond?.({ ok: true, detail: detailOf(7, 'Fresh') })
  await flush()
  await flush()
  assert.ok(backdrop.findByClass('ghb-drawer-title')[0].textContent.includes('Fresh'))
})

// --- 6. Exactly-30-files pagination ---

test('30 files without a Link header do not claim a next page', async () => {
  const original = globalThis.fetch
  globalThis.fetch = (async () => {
    const body = Array.from({ length: 30 }, (_, i) => ({
      filename: `src/f${i}.ts`,
      status: 'modified',
      additions: 1,
      deletions: 1,
      patch: '@@ -1 +1 @@\n-a\n+b'
    }))
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'content-type': 'application/json' }
    })
  }) as typeof fetch
  try {
    const result = await fetchPrFilesPage(
      {
        repo: { owner: 'acme', name: 'demo', url: 'https://github.com/acme/demo' },
        token: 'token',
        number: 21,
        page: 1
      },
      {}
    )
    assert.equal(result.ok, true)
    if (!result.ok) return
    assert.equal(result.page.files.length, 30)
    assert.equal(result.page.hasMore, false)
  } finally {
    globalThis.fetch = original
  }
})

// --- Minor: empty timeline time sorts last ---

test('timeline entries without time sort after dated ones', async () => {
  const original = globalThis.fetch
  globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(String((init as RequestInit)?.body)) as { operationName?: string }
    assert.equal(body.operationName, 'BoardPrDetail')
    return new Response(
      JSON.stringify({
        data: {
          repository: {
            pullRequest: {
              number: 21,
              title: 't',
              url: 'https://github.com/acme/demo/pull/21',
              state: 'OPEN',
              body: '',
              updatedAt: '2026-12-10T10:00:00Z',
              author: null,
              assignees: { nodes: [] },
              labels: { nodes: [] },
              baseRefName: 'main',
              headRefName: 'x',
              isDraft: false,
              merged: false,
              reviewDecision: null,
              comments: { nodes: [] },
              reviews: {
                nodes: [
                  {
                    author: { login: 'a' },
                    body: 'undated',
                    url: '',
                    submittedAt: null,
                    state: 'COMMENTED'
                  },
                  {
                    author: { login: 'b' },
                    body: 'dated',
                    url: '',
                    submittedAt: '2026-12-10T11:00:00Z',
                    state: 'COMMENTED'
                  }
                ]
              }
            }
          }
        }
      }),
      { status: 200, headers: { 'content-type': 'application/json' } }
    )
  }) as typeof fetch
  try {
    const result = await fetchPrDetail(
      {
        repo: { owner: 'acme', name: 'demo', url: 'https://github.com/acme/demo' },
        token: 'token',
        number: 21
      },
      {}
    )
    assert.equal(result.ok, true)
    if (!result.ok) return
    assert.deepEqual(result.detail.timeline.map((entry) => entry.body), ['dated', 'undated'])
  } finally {
    globalThis.fetch = original
  }
})

// --- Minor: narrow tabs expose panels and arrow keys ---

test('narrow drawer tabs carry aria-controls and arrow keys switch tabs', async () => {
  installUiEnv()
  const drawer = createDetailDrawer(() => 'acme/demo', {
    fetchDetail: async () => ({
      ok: true,
      detail: {
        kind: 'issue',
        number: 7,
        title: 't',
        url: 'https://github.com/acme/demo/issues/7',
        state: 'open',
        body: '正文',
        author: 'alice',
        assignees: [],
        labels: [],
        comments: [],
        updatedAt: ''
      }
    }),
    openExternal: () => {}
  }, { surface: 'panel' })
  drawer.openIssue({ number: 7, title: 't', url: 'https://github.com/acme/demo/issues/7' })
  await flush()
  const backdrop = drawer.element as unknown as FakeElement
  const tabs = backdrop.findByClass('ghb-drawer-tab')
  assert.equal(tabs.length, 3)
  for (const tabButton of tabs) {
    assert.ok(tabButton.getAttribute('aria-controls'))
  }
  const tabsBar = backdrop.findByClass('ghb-drawer-tabs')[0]
  const body = backdrop.findByClass('ghb-drawer-body')[0]
  tabsBar.dispatchEvent(new FakeEvent('keydown', { key: 'ArrowRight' }))
  assert.equal(body.dataset.tab, 'discussion')
})
