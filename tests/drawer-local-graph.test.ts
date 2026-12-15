import { afterEach, assert, test } from 'orca/testing'
import type { BoardModel, IssueNode, PrNode } from '../src/worker/model.ts'
import { createDetailDrawer } from '../src/ui/drawer.ts'
import { buildLocalGraph } from '../src/ui/drawer-graph.ts'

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
    this.stopPropagation = true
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

function graphModel(): BoardModel {
  const issues = [
    issue(6, 'Epic parent'),
    issue(7, 'Root issue', {
      parent: 6,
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
    issueGroups: [{ key: 'orphan', title: '其他 issue', kind: 'orphan', issueNumbers: [6, 7, 8, 10, 11, 12, 13] }],
    prGroups: [{ key: 'issue:7', title: 'Fix root', kind: 'issue', prNumbers: [21, 22] }],
    edges: [
      { from: 6, to: 7, kind: 'parent', strength: 'hard' },
      { from: 7, to: 8, kind: 'parent', strength: 'hard' },
      { from: 10, to: 7, kind: 'blocks', strength: 'hard' },
      { from: 7, to: 11, kind: 'blocks', strength: 'hard' },
      { from: 7, to: 12, kind: 'duplicate', strength: 'soft' },
      { from: 7, to: 13, kind: 'relates', strength: 'soft' }
    ],
    issueFocus: {
      '6': { focus: 6, upstream: [], downstream: [7], tail: [] },
      '7': { focus: 7, upstream: [6, 10], downstream: [8, 11], tail: [21] },
      '8': { focus: 8, upstream: [7], downstream: [], tail: [] },
      '10': { focus: 10, upstream: [], downstream: [7], tail: [] },
      '11': { focus: 11, upstream: [7], downstream: [], tail: [] },
      '12': { focus: 12, upstream: [], downstream: [], tail: [] },
      '13': { focus: 13, upstream: [], downstream: [], tail: [] }
    },
    prFocus: {},
    counts: { openIssues: 7, openPrs: 2, hiddenIssues: 0, hiddenPrs: 0 },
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
  const drawer = createDetailDrawer(() => 'acme/demo', {
    fetchDetail: async (number: number) => {
      await flush()
      return { ok: true, detail: issueDetailFor(number) }
    },
    fetchPrDetail: async (number: number) => {
      await flush()
      return { ok: true, detail: prDetailFor(number) }
    },
    openExternal: (url: string) => {
      externalUrls.push(url)
    },
    getModel: () => model
  })
  return { drawer }
}

async function openIssue7(model: BoardModel, externalUrls: string[]) {
  const { drawer } = drawerWithModel(model, externalUrls)
  drawer.openIssue({ number: 7, title: 'Root issue', url: 'https://github.com/acme/demo/issues/7' })
  await flush()
  await flush()
  return drawer
}

// --- Pure builder: banding + tones ---

test('buildLocalGraph splits upstream / center / downstream with hard vs soft tones', () => {
  const graph = buildLocalGraph({ kind: 'issue', number: 7 }, graphModel())
  assert.deepEqual(
    graph.upstream.map((n) => n.number).sort((a, b) => (a ?? 0) - (b ?? 0)),
    [6, 10]
  )
  assert.ok(graph.upstream.every((n) => n.band === 'upstream'))
  assert.equal(graph.center.number, 7)
  assert.equal(graph.center.band, 'center')
  const downNumbers = graph.downstream.filter((n) => n.kind !== 'cross').map((n) => n.number)
  for (const expected of [8, 11, 21, 12, 13]) {
    assert.ok(downNumbers.includes(expected), `downstream includes #${expected}`)
  }
  assert.ok(graph.downstream.some((n) => n.kind === 'cross' && n.ref === 'other/repo#99'))
  // 硬关系 solid：父/被阻/子/阻塞/关闭PR；软关系 dashed：重复/相关/跨仓。
  const hard = new Set([6, 10, 8, 11, 21])
  for (const node of [...graph.upstream, ...graph.downstream]) {
    if (node.kind === 'cross' || node.number === 12 || node.number === 13) {
      assert.equal(node.tone, 'soft')
    } else if (node.number !== undefined && hard.has(node.number)) {
      assert.equal(node.tone, 'hard')
    }
  }
  assert.equal(graph.total, graph.upstream.length + graph.downstream.length)
})

// --- Rendered 1-hop layout (parent lifted out of execution-order upstream) ---

test('graph renders parent bar, execution-order upstream, highlighted center and downstream bands', async () => {
  installUiEnv()
  const drawer = await openIssue7(graphModel(), [])
  const backdrop = drawer.element as unknown as FakeElement
  const up = backdrop.findByClass('ghb-drawer-graph-col--up')[0]
  const center = backdrop.findByClass('ghb-drawer-graph-col--center')[0]
  const down = backdrop.findByClass('ghb-drawer-graph-col--down')[0]
  assert.ok(up && center && down)
  // 父级归属单独一条，不再混进上游被阻堆里。
  const parentBar = backdrop.findByClass('ghb-drawer-graph-parent')[0]
  assert.ok(parentBar)
  assert.ok(parentBar.textContent.includes('#6'))
  const parentChip = parentBar
    .findByClass('ghb-drawer-rel-chip')
    .find((el) => el.dataset.number === '6')
  assert.ok(parentChip)
  assert.equal(parentChip!.dataset.band, 'upstream')
  assert.equal(parentChip!.dataset.edge, 'hard')
  // 上游列只剩执行顺序的被阻。
  assert.ok(!up.textContent.includes('#6'))
  assert.ok(up.textContent.includes('#10'))
  const centerNode = backdrop.findByClass('ghb-drawer-graph-node--center')[0]
  assert.ok(centerNode.textContent.includes('#7'))
  assert.equal(centerNode.getAttribute('aria-current'), 'true')
  assert.ok(down.textContent.includes('#8'))
  assert.ok(down.textContent.includes('#11'))
  const prBar = backdrop.findByClass('ghb-drawer-graph-pr')[0]
  assert.ok(prBar)
  assert.ok(prBar.textContent.includes('#21'))
  assert.ok(!down.textContent.includes('#21'))
  assert.ok(down.textContent.includes('#12'))
  assert.ok(down.textContent.includes('#13'))
  assert.ok(down.textContent.includes('other/repo#99'))
})

test('hard relations draw solid edges, soft relations draw dashed edges', async () => {
  installUiEnv()
  const drawer = await openIssue7(graphModel(), [])
  const backdrop = drawer.element as unknown as FakeElement
  const edges = backdrop.findByClass('ghb-drawer-graph-edge')
  assert.ok(edges.length >= 8)
  const hard = edges.filter((el) => el.dataset.edge === 'hard')
  const soft = edges.filter((el) => el.dataset.edge === 'soft')
  assert.ok(hard.length >= 5)
  assert.ok(soft.length >= 3)
  assert.ok(hard.every((el) => el.classList.contains('ghb-drawer-graph-edge--hard')))
  assert.ok(soft.every((el) => el.classList.contains('ghb-drawer-graph-edge--soft')))
  // Spot check: parent #6 is a solid upstream edge; duplicate #12 a dashed downstream edge.
  const parentEdge = edges.find((el) => el.dataset.number === '6')
  assert.equal(parentEdge?.dataset.edge, 'hard')
  assert.equal(parentEdge?.dataset.band, 'upstream')
  const dupeEdge = edges.find((el) => el.dataset.number === '12')
  assert.equal(dupeEdge?.dataset.edge, 'soft')
  assert.equal(dupeEdge?.dataset.band, 'downstream')
})

test('buildLocalGraph sorts each band by relation group then ascending number', () => {
  const model = graphModel()
  const seven = model.issues.find((entry) => entry.number === 7)
  assert.ok(seven)
  // 故意打乱：被阻 #10, #5, #3 无序；子 #9, #8 无序。
  for (const number of [3, 5, 9]) {
    if (!model.issues.some((entry) => entry.number === number)) {
      model.issues.push(issue(number, `Issue ${number}`))
    }
  }
  model.edges = [
    { from: 6, to: 7, kind: 'parent', strength: 'hard' },
    { from: 7, to: 9, kind: 'parent', strength: 'hard' },
    { from: 7, to: 8, kind: 'parent', strength: 'hard' },
    { from: 10, to: 7, kind: 'blocks', strength: 'hard' },
    { from: 5, to: 7, kind: 'blocks', strength: 'hard' },
    { from: 3, to: 7, kind: 'blocks', strength: 'hard' },
    { from: 7, to: 11, kind: 'blocks', strength: 'hard' },
    { from: 7, to: 12, kind: 'duplicate', strength: 'soft' },
    { from: 7, to: 13, kind: 'relates', strength: 'soft' }
  ]
  const graph = buildLocalGraph({ kind: 'issue', number: 7 }, model)
  // 上游：父 #6 第一，被阻按编号升序。
  assert.deepEqual(
    graph.upstream.map((n) => n.number),
    [6, 3, 5, 10]
  )
  // 下游：子组优先且升序，阻塞随后。
  const downNumbers = graph.downstream
    .filter((n) => n.kind !== 'cross')
    .map((n) => n.number)
  assert.deepEqual(downNumbers.slice(0, 3), [8, 9, 11])
})

test('closed blockers render muted with a done marker', async () => {
  installUiEnv()
  const model = graphModel()
  const blocker = model.issues.find((entry) => entry.number === 10)
  assert.ok(blocker)
  blocker!.state = 'closed'
  const drawer = await openIssue7(model, [])
  const backdrop = drawer.element as unknown as FakeElement
  const chip = backdrop
    .findByClass('ghb-drawer-rel-chip')
    .find((el) => el.dataset.number === '10')
  assert.ok(chip)
  assert.equal(chip!.dataset.state, 'closed')
  assert.ok(chip!.classList.contains('ghb-drawer-graph-node--closed'))
  assert.ok(chip!.textContent.includes('✓'))
  // PR 与软关系有各自的视觉区分。
  const prChip = backdrop
    .findByClass('ghb-drawer-rel-chip')
    .find((el) => el.dataset.kind === 'pr' && el.dataset.number === '21')
  assert.ok(prChip!.classList.contains('ghb-drawer-graph-node--pr'))
  const dupeChip = backdrop
    .findByClass('ghb-drawer-rel-chip')
    .find((el) => el.dataset.number === '12')
  assert.ok(dupeChip!.classList.contains('ghb-drawer-graph-node--soft'))
})

// --- In-drawer navigation + history ---

test('clicking an in-repo node navigates the drawer and updates back/forward history', async () => {
  installUiEnv()
  const drawer = await openIssue7(graphModel(), [])
  const backdrop = drawer.element as unknown as FakeElement
  const backBtn = backdrop.findByClass('ghb-drawer-back')[0]
  const fwdBtn = backdrop.findByClass('ghb-drawer-forward')[0]
  assert.equal(backBtn.disabled, true)

  const prChip = backdrop
    .findByClass('ghb-drawer-rel-chip')
    .find((el) => el.dataset.kind === 'pr' && el.dataset.number === '21')
  assert.ok(prChip)
  prChip!.dispatchEvent(new FakeEvent('click'))
  await flush()
  await flush()
  assert.ok(backdrop.findByClass('ghb-drawer-title')[0].textContent.includes('#21'))
  assert.equal(backBtn.disabled, false)

  backBtn.dispatchEvent(new FakeEvent('click'))
  await flush()
  await flush()
  assert.ok(backdrop.findByClass('ghb-drawer-title')[0].textContent.includes('#7'))
  assert.equal(fwdBtn.disabled, false)

  fwdBtn.dispatchEvent(new FakeEvent('click'))
  await flush()
  await flush()
  assert.ok(backdrop.findByClass('ghb-drawer-title')[0].textContent.includes('#21'))
})

// --- Cross-repo external links ---

test('cross-repo issue and PR nodes open their GitHub URLs externally', async () => {
  const { externalUrls } = installUiEnv()
  const model = graphModel()
  model.issues[1] = {
    ...model.issues[1],
    crossRepoRefs: ['other/repo#99', 'other/repo#5:pr']
  }
  const drawer = await openIssue7(model, externalUrls)
  const backdrop = drawer.element as unknown as FakeElement
  const external = backdrop.findByClass('ghb-drawer-rel-external')
  assert.ok(external.length >= 2)
  const issueRef = external.find((el) => el.dataset.ref === 'other/repo#99')
  issueRef!.dispatchEvent(new FakeEvent('click'))
  assert.equal(externalUrls[0], 'https://github.com/other/repo/issues/99')
  const prRef = external.find((el) => el.dataset.ref === 'other/repo#5')
  prRef!.dispatchEvent(new FakeEvent('click'))
  assert.equal(externalUrls[1], 'https://github.com/other/repo/pull/5')
})

// --- Collapse / expand + snapshot ---

test('graph collapse toggle hides the body and syncs with the drawer snapshot', async () => {
  installUiEnv()
  const drawer = await openIssue7(graphModel(), [])
  const backdrop = drawer.element as unknown as FakeElement
  const toggle = (): FakeElement => backdrop.findByClass('ghb-drawer-graph-toggle')[0]
  const bodyEl = (): FakeElement => backdrop.findByClass('ghb-drawer-graph-body')[0]
  assert.equal(toggle().textContent, '收起关系图')
  assert.equal(bodyEl().hidden, false)

  toggle().dispatchEvent(new FakeEvent('click'))
  assert.equal(toggle().textContent, '展开关系图')
  assert.equal(bodyEl().hidden, true)
  assert.equal(drawer.getSnapshot()?.graphCollapsed, true)

  toggle().dispatchEvent(new FakeEvent('click'))
  assert.equal(toggle().textContent, '收起关系图')
  assert.equal(bodyEl().hidden, false)
  assert.equal(drawer.getSnapshot()?.graphCollapsed, false)

  // A collapsed snapshot restores collapsed.
  drawer.getSnapshot()
  const collapsed = drawer.getSnapshot()!
  assert.equal(collapsed.graphCollapsed, false)
  drawer.close()
  drawer.restoreSnapshot({ ...collapsed, graphCollapsed: true })
  await flush()
  await flush()
  assert.equal(backdrop.findByClass('ghb-drawer-graph-toggle')[0].textContent, '展开关系图')
  assert.equal(backdrop.findByClass('ghb-drawer-graph-body')[0].hidden, true)
})

// --- Empty state ---

test('items with zero relations hide the whole graph container', async () => {
  installUiEnv()
  const drawer = await openIssue7(graphModel(), [])
  const backdrop = drawer.element as unknown as FakeElement
  // #12 is only the target of #7's duplicate declaration, so it has no relations of its own.
  const chip = backdrop
    .findByClass('ghb-drawer-rel-chip')
    .find((el) => el.dataset.number === '12')
  assert.ok(chip)
  chip!.dispatchEvent(new FakeEvent('click'))
  await flush()
  await flush()
  const container = backdrop.findByClass('ghb-drawer-relations')[0]
  assert.equal(container.hidden, true)
  assert.equal(backdrop.findByClass('ghb-drawer-graph-body').length, 0)
})

// --- Fixed top zone: status + author live in the header ---

test('item status and author render in the fixed header, not the scrolling body', async () => {
  installUiEnv()
  const drawer = await openIssue7(graphModel(), [])
  const backdrop = drawer.element as unknown as FakeElement
  const head = backdrop.findByClass('ghb-drawer-head')[0]
  const status = head.findByClass('ghb-drawer-status')[0]
  assert.ok(status)
  assert.ok(status.textContent.includes('开放中'))
  assert.ok(status.textContent.includes('alice'))
  const body = backdrop.findByClass('ghb-drawer-body')[0]
  assert.equal(body.findByClass('ghb-drawer-status').length, 0)
  assert.equal(body.findByClass('ghb-drawer-state').length, 0)
  assert.equal(body.findByClass('ghb-drawer-meta-line').length, 0)
})

// --- PR graph ---

test('PR graph lists closed issues and same-issue PRs as hard downstream edges', async () => {
  const { externalUrls } = installUiEnv()
  const { drawer } = drawerWithModel(graphModel(), externalUrls)
  drawer.openPr({ number: 21, title: 'Fix root', url: 'https://github.com/acme/demo/pull/21' })
  await flush()
  await flush()
  const backdrop = drawer.element as unknown as FakeElement
  const down = backdrop.findByClass('ghb-drawer-graph-col--down')[0]
  assert.ok(down.textContent.includes('#7'))
  const prBar = backdrop.findByClass('ghb-drawer-graph-pr')[0]
  assert.ok(prBar)
  assert.ok(prBar.textContent.includes('#22'))
  const edges = backdrop.findByClass('ghb-drawer-graph-edge')
  const closesEdge = edges.find((el) => el.dataset.number === '7')
  assert.equal(closesEdge?.dataset.edge, 'hard')
  assert.equal(closesEdge?.dataset.band, 'downstream')
  // PR header keeps branch direction in the fixed top zone.
  assert.ok(backdrop.findByClass('ghb-drawer-branch')[0].textContent.includes('feature-21'))
})

test('a node in both bands renders once with upstream priority', () => {
  const model = graphModel()
  const seven = model.issues.find((entry) => entry.number === 7)
  assert.ok(seven)
  // #10 已在上游（blockedBy），再放进下游 blocking；#6 既是父又是 blockedBy（上游内部重复）。
  model.edges = [
    ...model.edges,
    { from: 7, to: 10, kind: 'blocks', strength: 'hard' },
    { from: 6, to: 7, kind: 'blocks', strength: 'hard' }
  ]
  const graph = buildLocalGraph({ kind: 'issue', number: 7 }, model)
  const keys = [...graph.upstream, ...graph.downstream].map((node) => node.key)
  assert.equal(keys.length, new Set(keys).size)
  assert.ok(graph.upstream.some((node) => node.key === 'issue-10'))
  assert.ok(!graph.downstream.some((node) => node.key === 'issue-10'))
  assert.equal(
    graph.upstream.filter((node) => node.key === 'issue-6').length,
    1
  )
  assert.equal(graph.total, graph.upstream.length + graph.downstream.length)
})

test('reopening the drawer re-attaches the ResizeObserver disconnected by close', async () => {
  installUiEnv()
  const holder = globalThis as Record<string, unknown>
  const prevObserver = holder.ResizeObserver
  let observes = 0
  let disconnects = 0
  class FakeResizeObserver {
    constructor(_callback: unknown) {}
    observe(): void {
      observes += 1
    }
    unobserve(): void {}
    disconnect(): void {
      disconnects += 1
    }
  }
  holder.ResizeObserver = FakeResizeObserver
  try {
    const { drawer } = drawerWithModel(graphModel(), [])
    drawer.openIssue({ number: 7, title: 'Root issue', url: 'https://github.com/acme/demo/issues/7' })
    await flush()
    await flush()
    assert.ok(drawer.isOpen())
    assert.ok(observes >= 1, `expected observe after open, got ${observes}`)
    drawer.close()
    assert.equal(drawer.isOpen(), false)
    assert.ok(disconnects >= 1, `expected disconnect after close, got ${disconnects}`)
    const afterClose = observes
    drawer.openIssue({ number: 7, title: 'Root issue', url: 'https://github.com/acme/demo/issues/7' })
    await flush()
    await flush()
    assert.ok(drawer.isOpen())
    assert.ok(observes > afterClose, 'expected re-observe after reopen')
  } finally {
    if (prevObserver === undefined) delete holder.ResizeObserver
    else holder.ResizeObserver = prevObserver
  }
})
