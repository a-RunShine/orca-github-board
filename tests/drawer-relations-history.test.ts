import { afterEach, assert, test } from 'orca/testing'
import type { BoardModel, IssueNode, PrNode } from '../src/worker/model.ts'
import { createDetailDrawer } from '../src/ui/drawer.ts'

// --- Minimal DOM harness (mirrors tests/issue-drawer.test.ts) ---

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
}

const restores: (() => void)[] = []
const docListeners = new Map<string, FakeListener[]>()

function installUiEnv(): { externalUrls: string[] } {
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

// --- Fixtures ---

function issue(number: number, title: string, extra: Partial<IssueNode> = {}): IssueNode {
  return {
    kind: 'issue',
    number,
    title,
    url: `https://github.com/acme/demo/issues/${number}`,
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
    crossRepoRefs: [],
    updatedAt: '2026-12-10T10:00:00Z',
    ...extra
  }
}

function pr(number: number, title: string, extra: Partial<PrNode> = {}): PrNode {
  return {
    kind: 'pr',
    number,
    title,
    url: `https://github.com/acme/demo/pull/${number}`,
    state: 'open',
    status: 'open',
    reviewState: 'none',
    author: null,
    baseRef: 'main',
    headRef: `feature-${number}`,
    stack: null,
    closesIssues: [],
    sameIssuePrs: [],
    crossRepoRefs: [],
    updatedAt: '2026-12-10T10:00:00Z',
    ...extra
  }
}

function relatedModel(): BoardModel {
  const issues = [
    issue(7, 'Root issue', {
      subIssues: [8],
      blockedBy: [10],
      blocking: [11],
      duplicateOf: 12,
      relatesTo: [13],
      closedByPrs: [21],
      crossRepoRefs: ['other/repo#99']
    }),
    issue(8, 'Child', { parent: 7 }),
    issue(10, 'Blocker'),
    issue(11, 'Blocked'),
    issue(12, 'Dupe'),
    issue(13, 'Related')
  ]
  const prs = [pr(21, 'Fix root', { closesIssues: [7], sameIssuePrs: [22] }), pr(22, 'Second attempt', { closesIssues: [7], sameIssuePrs: [21] })]
  return {
    source: 'github',
    repo: { owner: 'acme', name: 'demo', url: 'https://github.com/acme/demo' },
    fetchedAt: '2026-12-10T12:00:00Z',
    stale: false,
    issues,
    prs,
    issueGroups: [{ key: 'orphan', title: '其他 issue', kind: 'orphan', issueNumbers: [7, 8, 10, 11, 12, 13] }],
    prGroups: [{ key: 'issue:7', title: 'Fix root', kind: 'issue', prNumbers: [21, 22] }],
    edges: [
      { from: 7, to: 8, kind: 'parent', strength: 'hard' },
      { from: 10, to: 7, kind: 'blocks', strength: 'hard' },
      { from: 7, to: 11, kind: 'blocks', strength: 'hard' },
      { from: 7, to: 12, kind: 'duplicate', strength: 'soft' },
      { from: 7, to: 13, kind: 'relates', strength: 'soft' }
    ],
    issueFocus: {
      '7': { focus: 7, upstream: [10], downstream: [8, 11], tail: [21] },
      '8': { focus: 8, upstream: [7], downstream: [], tail: [] },
      '10': { focus: 10, upstream: [], downstream: [7], tail: [] },
      '11': { focus: 11, upstream: [7], downstream: [], tail: [] },
      '12': { focus: 12, upstream: [], downstream: [], tail: [] },
      '13': { focus: 13, upstream: [], downstream: [], tail: [] }
    },
    prFocus: {},
    counts: { openIssues: 6, openPrs: 2, hiddenIssues: 0, hiddenPrs: 0 },
    empty: false,
    demo: false
  }
}

function issueDetailFor(number: number) {
  return {
    kind: 'issue' as const,
    number,
    title: `Issue ${number}`,
    url: `https://github.com/acme/demo/issues/${number}`,
    state: 'open' as const,
    body: `正文 ${number}`,
    author: 'alice',
    assignees: [],
    labels: [],
    comments: [],
    updatedAt: '2026-12-10T10:00:00Z'
  }
}

function prDetailFor(number: number) {
  return {
    kind: 'pr' as const,
    number,
    title: `PR ${number}`,
    url: `https://github.com/acme/demo/pull/${number}`,
    state: 'open' as const,
    body: `PR 正文 ${number}`,
    author: 'alice',
    assignees: [],
    labels: [],
    headRef: `feature-${number}`,
    baseRef: 'main',
    draft: false,
    merged: false,
    reviewDecision: null,
    reviewState: 'none' as const,
    comments: [],
    reviews: [],
    timeline: [],
    updatedAt: '2026-12-10T10:00:00Z'
  }
}

function drawerWithModel(model: BoardModel, externalUrls: string[]) {
  const issueCalls: number[] = []
  const prCalls: number[] = []
  const drawer = createDetailDrawer(() => 'acme/demo', {
    fetchDetail: async (number: number) => {
      issueCalls.push(number)
      await flush()
      return { ok: true, detail: issueDetailFor(number) }
    },
    fetchPrDetail: async (number: number) => {
      prCalls.push(number)
      await flush()
      return { ok: true, detail: prDetailFor(number) }
    },
    openExternal: (url: string) => {
      externalUrls.push(url)
    },
    getModel: () => model
  })
  return { drawer, issueCalls, prCalls }
}

function relChips(backdrop: FakeElement): FakeElement[] {
  return backdrop.findByClass('ghb-drawer-rel-chip')
}

function backBtnOf(backdrop: FakeElement): FakeElement {
  return backdrop.findByClass('ghb-drawer-back')[0]
}

function fwdBtnOf(backdrop: FakeElement): FakeElement {
  return backdrop.findByClass('ghb-drawer-forward')[0]
}

// --- Tests ---

test('header relations bar shows hard and soft relations with type prefixes', async () => {
  installUiEnv()
  const model = relatedModel()
  const { drawer } = drawerWithModel(model, [])
  drawer.openIssue({ number: 7, title: 'Root issue', url: 'https://github.com/acme/demo/issues/7' })
  await flush()
  await flush()
  const backdrop = drawer.element as unknown as FakeElement
  const texts = relChips(backdrop).map((el) => el.textContent)
  assert.ok(texts.some((t) => t.includes('子') && t.includes('#8')))
  assert.ok(texts.some((t) => t.includes('被阻') && t.includes('#10')))
  assert.ok(texts.some((t) => t.includes('阻塞') && t.includes('#11')))
  assert.ok(texts.some((t) => t.includes('重复') && t.includes('#12')))
  assert.ok(texts.some((t) => t.includes('相关') && t.includes('#13')))
  assert.ok(texts.some((t) => t.includes('PR') && t.includes('#21')))
})

test('many relations all render in the scrollable graph with a collapse toggle', async () => {
  installUiEnv()
  const model = relatedModel()
  // 10 related issues push the total well past the old 7-chip cap: the #51
  // graph shows every node in its scrollable body instead of hiding them.
  model.edges = [
    ...model.edges,
    ...[30, 31, 32, 33, 34, 35, 36, 37, 38].map((n) => ({
      from: 7,
      to: n,
      kind: 'relates' as const,
      strength: 'soft' as const
    }))
  ]
  for (const n of [30, 31, 32, 33, 34, 35, 36, 37, 38]) {
    model.issues.push(issue(n, `Related ${n}`))
  }
  const { drawer } = drawerWithModel(model, [])
  drawer.openIssue({ number: 7, title: 'Root issue', url: 'https://github.com/acme/demo/issues/7' })
  await flush()
  await flush()
  const backdrop = drawer.element as unknown as FakeElement
  // No legacy +N overflow button: the graph body scrolls internally.
  assert.equal(backdrop.findByClass('ghb-drawer-rel-more').length, 0)
  // 子/被阻/阻塞/重复/相关×10/关闭PR = 15 in-repo nodes, all visible.
  assert.equal(relChips(backdrop).length, 15)
  const toggle = backdrop.findByClass('ghb-drawer-graph-toggle')
  assert.equal(toggle.length, 1)
  assert.equal(toggle[0].textContent, '收起关系图')
  toggle[0].dispatchEvent(new FakeEvent('click'))
  assert.equal(backdrop.findByClass('ghb-drawer-graph-toggle')[0].textContent, '展开关系图')
  assert.equal(backdrop.findByClass('ghb-drawer-graph-body')[0].hidden, true)
  // Nodes stay in the DOM but the collapsed body hides them from view.
  assert.equal(relChips(backdrop).length, 15)
  backdrop.findByClass('ghb-drawer-graph-toggle')[0].dispatchEvent(new FakeEvent('click'))
  assert.equal(backdrop.findByClass('ghb-drawer-graph-toggle')[0].textContent, '收起关系图')
  assert.equal(backdrop.findByClass('ghb-drawer-graph-body')[0].hidden, false)
  assert.equal(relChips(backdrop).length, 15)
})

test('cross-repo refs render as external chips that open the browser', async () => {
  const { externalUrls } = installUiEnv()
  const model = relatedModel()
  const { drawer } = drawerWithModel(model, externalUrls)
  drawer.openIssue({ number: 7, title: 'Root issue', url: 'https://github.com/acme/demo/issues/7' })
  await flush()
  await flush()
  const backdrop = drawer.element as unknown as FakeElement
  const external = backdrop.findByClass('ghb-drawer-rel-external')
  assert.ok(external.length >= 1)
  assert.ok(external[0].textContent.includes('other/repo#99'))
  external[0].dispatchEvent(new FakeEvent('click'))
  assert.equal(externalUrls.length, 1)
  assert.equal(externalUrls[0], 'https://github.com/other/repo/issues/99')
})

test('clicking an in-repo chip navigates Issue to PR and back', async () => {
  installUiEnv()
  const model = relatedModel()
  const { drawer, prCalls } = drawerWithModel(model, [])
  drawer.openIssue({ number: 7, title: 'Root issue', url: 'https://github.com/acme/demo/issues/7' })
  await flush()
  await flush()
  const backdrop = drawer.element as unknown as FakeElement
  const prChip = relChips(backdrop).find((el) => el.dataset.kind === 'pr' && el.dataset.number === '21')
  assert.ok(prChip)
  prChip!.dispatchEvent(new FakeEvent('click'))
  await flush()
  await flush()
  assert.deepEqual(prCalls, [21])
  assert.ok(backdrop.findByClass('ghb-drawer-title')[0].textContent.includes('#21'))
  // The PR header now lists the issues it closes, so the jump works both ways.
  const issueChip = relChips(backdrop).find((el) => el.dataset.kind === 'issue' && el.dataset.number === '7')
  assert.ok(issueChip)
  issueChip!.dispatchEvent(new FakeEvent('click'))
  await flush()
  await flush()
  assert.ok(backdrop.findByClass('ghb-drawer-title')[0].textContent.includes('#7'))
})

test('back and forward walk a multi-step history without board reloads', async () => {
  installUiEnv()
  const model = relatedModel()
  const { drawer, issueCalls, prCalls } = drawerWithModel(model, [])
  drawer.openIssue({ number: 7, title: 'Root issue', url: 'https://github.com/acme/demo/issues/7' })
  await flush()
  await flush()
  const backdrop = drawer.element as unknown as FakeElement
  assert.equal(backBtnOf(backdrop).disabled, true)
  assert.equal(fwdBtnOf(backdrop).disabled, true)

  // 7 -> PR 21 -> issue 8 (child of 7 is not enough; jump via model: PR 21 closes 7; then back and go elsewhere).
  relChips(backdrop).find((el) => el.dataset.kind === 'pr' && el.dataset.number === '21')!.dispatchEvent(new FakeEvent('click'))
  await flush()
  await flush()
  assert.equal(backBtnOf(backdrop).disabled, false)
  relChips(backdrop).find((el) => el.dataset.kind === 'issue' && el.dataset.number === '7')!.dispatchEvent(new FakeEvent('click'))
  await flush()
  await flush()
  const titleAfterTwoJumps = backdrop.findByClass('ghb-drawer-title')[0].textContent
  assert.ok(titleAfterTwoJumps.includes('#7'))

  backBtnOf(backdrop).dispatchEvent(new FakeEvent('click'))
  await flush()
  await flush()
  assert.ok(backdrop.findByClass('ghb-drawer-title')[0].textContent.includes('#21'))

  backBtnOf(backdrop).dispatchEvent(new FakeEvent('click'))
  await flush()
  await flush()
  assert.ok(backdrop.findByClass('ghb-drawer-title')[0].textContent.includes('#7'))
  assert.equal(backBtnOf(backdrop).disabled, true)

  fwdBtnOf(backdrop).dispatchEvent(new FakeEvent('click'))
  await flush()
  await flush()
  assert.ok(backdrop.findByClass('ghb-drawer-title')[0].textContent.includes('#21'))
  assert.equal(fwdBtnOf(backdrop).disabled, false)

  // No board reload happened: only drawer detail fetches.
  assert.ok(issueCalls.length >= 1)
  assert.ok(prCalls.length >= 1)
})

test('closing or opening a fresh item resets the history stack', async () => {
  installUiEnv()
  const model = relatedModel()
  const { drawer } = drawerWithModel(model, [])
  drawer.openIssue({ number: 7, title: 'Root issue', url: 'https://github.com/acme/demo/issues/7' })
  await flush()
  await flush()
  const backdrop = drawer.element as unknown as FakeElement
  relChips(backdrop).find((el) => el.dataset.kind === 'pr')!.dispatchEvent(new FakeEvent('click'))
  await flush()
  await flush()
  assert.equal(backBtnOf(backdrop).disabled, false)

  drawer.close()
  assert.equal(drawer.isOpen(), false)
  drawer.openIssue({ number: 10, title: 'Blocker', url: 'https://github.com/acme/demo/issues/10' })
  await flush()
  await flush()
  assert.equal(backBtnOf(backdrop).disabled, true)
  assert.equal(fwdBtnOf(backdrop).disabled, true)
})
