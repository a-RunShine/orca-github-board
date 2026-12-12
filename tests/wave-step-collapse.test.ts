import { afterEach, assert, test } from 'orca/testing'
import { mountBoard } from '../src/ui/board.ts'
import { renderIssueView } from '../src/ui/issues.ts'
import { STYLES } from '../src/ui/styles.ts'
import {
  WAVE_INDENT_MAX_PX,
  WAVE_INDENT_NARROW_MAX_PX,
  WAVE_STEP_MAX,
  WAVE_STEP_NARROW_MAX,
  WAVE_STEP_NARROW_PX,
  WAVE_STEP_PX,
  renderWaveView,
  waveIndentPx,
  waveStepForIndex
} from '../src/ui/waves.ts'
import {
  createWorkspaceSessionStore,
  type WorkspaceSessionState
} from '../src/ui/workspace-session.ts'
import type { BoardModel, IssueNode, IssueWaveGroup } from '../src/worker/model.ts'

// ---------------------------------------------------------------------------
// 最小 DOM（支持冒泡，供分组头 chevron 的 stopPropagation 断言用）
// ---------------------------------------------------------------------------

class MiniNode {
  parentNode: MiniElement | null = null
  _text = ''
  get textContent(): string {
    return this._text
  }
}

class MiniClassList {
  private tokens = new Set<string>()
  constructor(private el: MiniElement) {}
  add(...names: string[]): void {
    for (const name of names) if (name) this.tokens.add(name)
    this.el._className = [...this.tokens].join(' ')
  }
  remove(...names: string[]): void {
    for (const name of names) this.tokens.delete(name)
    this.el._className = [...this.tokens].join(' ')
  }
  contains(name: string): boolean {
    return this.tokens.has(name)
  }
  setFromString(value: string): void {
    this.tokens = new Set(value.split(/\s+/).filter(Boolean))
  }
}

type MiniListener = (event: MiniEvent) => void

class MiniEvent {
  target: MiniElement | null = null
  defaultPrevented = false
  propagationStopped = false
  key = ''
  constructor(
    public type: string,
    init: { key?: string } = {}
  ) {
    this.key = init.key ?? ''
  }
  preventDefault(): void {
    this.defaultPrevented = true
  }
  stopPropagation(): void {
    this.propagationStopped = true
  }
}

class MiniElement extends MiniNode {
  tagName: string
  _className = ''
  classList: MiniClassList
  dataset: Record<string, string> = {}
  style: Record<string, string> & { setProperty: (k: string, v: string) => void }
  attributes = new Map<string, string>()
  children: MiniNode[] = []
  listeners = new Map<string, MiniListener[]>()
  title = ''
  type = ''
  value = ''
  checked = false
  disabled = false
  hidden = false
  isConnected = true
  clientWidth = 1000
  offsetWidth = 0
  tabIndex = 0

  constructor(tagName: string) {
    super()
    this.tagName = tagName.toLowerCase()
    this.classList = new MiniClassList(this)
    const styleObj: Record<string, unknown> = {
      setProperty: (k: string, v: string) => {
        styleObj[k] = v
      }
    }
    this.style = styleObj as MiniElement['style']
  }

  get className(): string {
    return this._className
  }
  set className(value: string) {
    this._className = value
    this.classList.setFromString(value)
  }

  get childElementCount(): number {
    return this.children.filter((child) => child instanceof MiniElement).length
  }

  get textContent(): string {
    if (this.children.length === 0) return this._text
    return this.children.map((child) => child.textContent).join('')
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

  append(...nodes: (MiniNode | string)[]): void {
    for (const node of nodes) {
      const child = typeof node === 'string' ? Object.assign(new MiniNode(), { _text: node }) : node
      child.parentNode = this as unknown as MiniElement
      this.children.push(child)
    }
  }

  replaceChildren(...nodes: (MiniNode | string)[]): void {
    this.children = []
    this._text = ''
    this.append(...nodes)
  }

  remove(): void {}
  scrollIntoView(): void {}
  focus(): void {}
  blur(): void {}

  addEventListener(type: string, listener: MiniListener): void {
    const list = this.listeners.get(type) ?? []
    list.push(listener)
    this.listeners.set(type, list)
  }

  removeEventListener(type: string, listener: MiniListener): void {
    const list = this.listeners.get(type) ?? []
    this.listeners.set(
      type,
      list.filter((candidate) => candidate !== listener)
    )
  }

  /** 冒泡：子节点的 click 会一路传到父节点，除非 stopPropagation。 */
  dispatchEvent(event: MiniEvent): void {
    if (event.target === null) event.target = this
    let current: MiniElement | null = this
    while (current && !event.propagationStopped) {
      for (const listener of current.listeners.get(event.type) ?? []) {
        listener(event)
      }
      current = current.parentNode
    }
  }

  findAll(predicate: (el: MiniElement) => boolean): MiniElement[] {
    const out: MiniElement[] = []
    const walk = (node: MiniElement): void => {
      if (predicate(node)) out.push(node)
      for (const child of node.children) {
        if (child instanceof MiniElement) walk(child)
      }
    }
    walk(this)
    return out
  }

  findByClass(cls: string): MiniElement[] {
    return this.findAll((el) => el.classList.contains(cls))
  }
}

const cleanups: (() => void)[] = []

afterEach(() => {
  for (const fn of cleanups.splice(0)) fn()
})

function installUiEnv(): void {
  const prevDoc = (globalThis as Record<string, unknown>).document
  const prevOrca = (globalThis as Record<string, unknown>).orca
  const body = new MiniElement('body')
  body.clientWidth = 1000
  ;(globalThis as Record<string, unknown>).document = {
    body,
    createElement: (tag: string) => new MiniElement(tag),
    createElementNS: (_ns: string, tag: string) => new MiniElement(tag),
    createTextNode: (text: string) => Object.assign(new MiniNode(), { _text: text }),
    addEventListener: () => {},
    removeEventListener: () => {}
  }
  ;(globalThis as Record<string, unknown>).orca = {
    panels: { request: async () => ({ ok: true }) },
    shell: { openExternal: async () => {} }
  }
  cleanups.push(() => {
    ;(globalThis as Record<string, unknown>).document = prevDoc
    ;(globalThis as Record<string, unknown>).orca = prevOrca
  })
}

// ---------------------------------------------------------------------------
// 模型夹具
// ---------------------------------------------------------------------------

function node(number: number, title: string, extra: Partial<IssueNode> = {}): IssueNode {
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

function baseModel(issues: IssueNode[]): BoardModel {
  return {
    source: 'github',
    repo: { owner: 'acme', name: 'demo', url: 'https://github.com/acme/demo' },
    fetchedAt: '2026-12-10T12:00:00Z',
    stale: false,
    issues,
    prs: [],
    issueGroups: [],
    prGroups: [],
    edges: [],
    issueFocus: {},
    prFocus: {},
    counts: { openIssues: issues.length, openPrs: 0, hiddenIssues: 0, hiddenPrs: 0 },
    empty: false,
    demo: false
  }
}

/** 六波阻塞链：1 → 2 → … → 6，每波一项，足够摸到缩进上限。 */
function chainModel(): BoardModel {
  const issues = [1, 2, 3, 4, 5, 6].map((number) =>
    node(number, `Issue ${number}`, number === 1 ? {} : { blockedBy: [number - 1] })
  )
  const waves = [1, 2, 3, 4, 5, 6].map((index) => ({ index, issueNumbers: [index] }))
  const waveGroups: IssueWaveGroup[] = [
    { key: 'orphan', kind: 'orphan', title: '未归入 epic', waves }
  ]
  return {
    ...baseModel(issues),
    issueGroups: [{ key: 'orphan', title: '未归入 epic', kind: 'orphan', issueNumbers: [1, 2, 3, 4, 5, 6] }],
    issueWaveGroups: waveGroups
  }
}

// ---------------------------------------------------------------------------
// 阶梯缩进：步进与上限
// ---------------------------------------------------------------------------

test('waveStepForIndex starts wave 1 at the base and steps once per wave', () => {
  assert.equal(waveStepForIndex(1), 0)
  assert.equal(waveStepForIndex(2), 1)
  assert.equal(waveStepForIndex(5), 4)
  assert.equal(waveStepForIndex(0), 0)
})

test('waveIndentPx caps wide at 72px and narrow at 36px', () => {
  assert.equal(WAVE_STEP_PX, 18)
  assert.equal(WAVE_STEP_MAX, 4)
  assert.equal(WAVE_STEP_NARROW_PX, 12)
  assert.equal(WAVE_STEP_NARROW_MAX, 3)
  assert.equal(WAVE_INDENT_MAX_PX, 72)
  assert.equal(WAVE_INDENT_NARROW_MAX_PX, 36)

  assert.equal(waveIndentPx(0, false), 0)
  assert.equal(waveIndentPx(2, false), 36)
  assert.equal(waveIndentPx(2, true), 24)
  // 长链不再继续右移：标题区宽度被保住。
  assert.equal(waveIndentPx(4, false), 72)
  assert.equal(waveIndentPx(10, false), 72)
  assert.equal(waveIndentPx(3, true), 36)
  assert.equal(waveIndentPx(10, true), 36)
})

test('wave boxes carry the raw step and the stylesheet caps it per width', () => {
  installUiEnv()
  const root = renderWaveView(chainModel(), {
    surface: 'panel',
    showClosed: false
  }) as unknown as MiniElement

  const waves = root.findByClass('ghb-wave')
  assert.equal(waves.length, 6)
  assert.deepEqual(
    waves.map((wave) => wave.dataset.step),
    ['0', '1', '2', '3', '4', '5']
  )
  // 原始步进写在 --wave-step 上，上限由样式表的 min() 收敛，长链刚好停在上限。
  for (const [position, wave] of waves.entries()) {
    assert.equal(wave.style['--wave-step'], String(position))
  }

  assert.match(STYLES, /min\(calc\(var\(--wave-step, 0\) \* 18px\), 72px\)/)
  assert.match(
    STYLES,
    /\.ghb-issue-view\[data-narrow="true"\] \.ghb-wave\s*\{[^}]*min\(calc\(var\(--wave-step, 0\) \* 12px\), 36px\)/
  )
  // 贯通竖线已去掉：不再有连接各波编号的纵线规则。
  assert.doesNotMatch(STYLES, /\.ghb-wave-list::before/)
})

// ---------------------------------------------------------------------------
// 执行顺序分组折叠
// ---------------------------------------------------------------------------

test('wave groups collapse and expand by clicking the head, default expanded', () => {
  installUiEnv()
  const toggled: string[] = []
  const root = renderWaveView(chainModel(), {
    surface: 'panel',
    showClosed: false,
    collapsedGroups: new Set(),
    onToggleGroup: (key) => toggled.push(key)
  }) as unknown as MiniElement

  const section = root.findByClass('ghb-wave-group')[0]
  assert.equal(section.dataset.key, 'orphan')
  assert.equal(section.dataset.collapsed, undefined)
  const head = root.findByClass('ghb-wave-group-head')[0]
  assert.equal(head.getAttribute('aria-expanded'), 'true')
  assert.equal(head.getAttribute('role'), 'button')
  assert.equal(head.findByClass('ghb-group-chevron')[0].textContent, '▾')
  assert.equal(root.findByClass('ghb-wave-list')[0].hidden, false)

  head.dispatchEvent(new MiniEvent('click'))
  assert.deepEqual(toggled, ['orphan'])
})

test('a collapsed wave group hides its list and flips the chevron', () => {
  installUiEnv()
  const root = renderWaveView(chainModel(), {
    surface: 'panel',
    showClosed: false,
    collapsedGroups: new Set(['orphan'])
  }) as unknown as MiniElement

  const section = root.findByClass('ghb-wave-group')[0]
  assert.equal(section.dataset.collapsed, 'true')
  const head = root.findByClass('ghb-wave-group-head')[0]
  assert.equal(head.getAttribute('aria-expanded'), 'false')
  assert.equal(head.findByClass('ghb-group-chevron')[0].textContent, '▸')
  assert.equal(root.findByClass('ghb-wave-list')[0].hidden, true)

  // 键盘同样可以切换。
  const toggled: string[] = []
  const keyboard = renderWaveView(chainModel(), {
    surface: 'panel',
    showClosed: false,
    collapsedGroups: new Set(),
    onToggleGroup: (key) => toggled.push(key)
  }) as unknown as MiniElement
  keyboard.findByClass('ghb-wave-group-head')[0].dispatchEvent(new MiniEvent('keydown', { key: 'Enter' }))
  assert.deepEqual(toggled, ['orphan'])
})

// ---------------------------------------------------------------------------
// 依赖树分组折叠（含 epic 根行头的 chevron 按钮）
// ---------------------------------------------------------------------------

function treeModel(): BoardModel {
  return {
    ...baseModel([
      node(100, 'Epic 本体'),
      node(101, '子任务', { parent: 100 }),
      node(200, '散装 issue')
    ]),
    issueGroups: [
      { key: 'epic:100', title: 'Epic', kind: 'epic', issueNumbers: [100, 101] }
    ]
  }
}

test('tree groups collapse by head click; orphan leftovers hide too', () => {
  installUiEnv()
  const toggled: string[] = []
  const root = renderIssueView(treeModel(), {
    surface: 'panel',
    showClosed: false,
    collapsedGroups: new Set(),
    onToggleGroup: (key) => toggled.push(key)
  }) as unknown as MiniElement

  // epic:100 的头是根行（100 号本身），普通头是「其他 issue」。
  const heads = root.findByClass('ghb-issue-group-head')
  assert.equal(heads.length, 2)
  const leftoverHead = heads.find((head) => head.textContent.includes('其他 issue'))
  assert.ok(leftoverHead)
  assert.equal(leftoverHead!.getAttribute('role'), 'button')
  leftoverHead!.dispatchEvent(new MiniEvent('click'))
  assert.deepEqual(toggled, ['orphan'])

  const collapsed = renderIssueView(treeModel(), {
    surface: 'panel',
    showClosed: false,
    collapsedGroups: new Set(['orphan'])
  }) as unknown as MiniElement
  const sections = collapsed.findByClass('ghb-issue-group')
  const orphanSection = sections.find((section) => section.dataset.key === 'orphan')
  assert.equal(orphanSection?.dataset.collapsed, 'true')
  const hiddenRows = orphanSection?.findByClass('ghb-issue-group-rows')[0]
  assert.equal(hiddenRows?.hidden, true)
  // 没折的 epic 组不受影响。
  const epicSection = sections.find((section) => section.dataset.key === 'epic:100')
  assert.equal(epicSection?.dataset.collapsed, undefined)
  assert.equal(epicSection?.findByClass('ghb-issue-group-rows')[0].hidden, false)
})

test('an epic root head toggles via its chevron without opening the issue', () => {
  installUiEnv()
  const toggled: string[] = []
  const opened: number[] = []
  const root = renderIssueView(treeModel(), {
    surface: 'panel',
    showClosed: false,
    collapsedGroups: new Set(),
    onToggleGroup: (key) => toggled.push(key),
    onIssueOpen: (issue) => opened.push(issue.number)
  }) as unknown as MiniElement

  const epicSection = root.findByClass('ghb-issue-group').find((section) => section.dataset.key === 'epic:100')
  assert.ok(epicSection)
  const chevron = epicSection!.findByClass('ghb-group-chevron')[0]
  assert.equal(chevron.tagName, 'button')
  chevron.dispatchEvent(new MiniEvent('click'))
  assert.deepEqual(toggled, ['epic:100'])
  // chevron 的点击被拦下，不会顺带打开 epic 本体。
  assert.deepEqual(opened, [])
})

test('a collapsed epic hides its child rows but keeps the root head', () => {
  installUiEnv()
  const root = renderIssueView(treeModel(), {
    surface: 'panel',
    showClosed: false,
    collapsedGroups: new Set(['epic:100'])
  }) as unknown as MiniElement

  const epicSection = root.findByClass('ghb-issue-group').find((section) => section.dataset.key === 'epic:100')
  assert.equal(epicSection?.dataset.collapsed, 'true')
  const rows = epicSection?.findByClass('ghb-issue-group-rows')[0]
  assert.equal(rows?.hidden, true)
  // 根行头还在：用户能看到 epic 本体，也能点 chevron 展开。
  const head = epicSection?.findByClass('ghb-issue-group-head')[0]
  assert.ok(head)
  assert.equal(head?.getAttribute('aria-expanded'), null)
  assert.equal(head?.findByClass('ghb-group-chevron')[0].textContent, '▸')
})

// ---------------------------------------------------------------------------
// 会话状态：折叠分组按工作区分桶
// ---------------------------------------------------------------------------

test('collapsed groups are isolated per workspace in the session store', () => {
  const store = createWorkspaceSessionStore()
  const withCollapse = (collapsed: string[]): WorkspaceSessionState => ({
    drawerSnapshot: null,
    searchQuery: '',
    closedRange: 'open',
    collapsedGroups: new Set(collapsed)
  })

  store.save('wA', withCollapse(['orphan', 'epic:100']))
  store.save('wB', withCollapse([]))

  assert.deepEqual([...store.restore('wA').collapsedGroups].sort(), ['epic:100', 'orphan'])
  assert.deepEqual([...store.restore('wB').collapsedGroups], [])
  // 没见过的工作区回到默认：全部展开。
  assert.deepEqual([...store.restore('wC').collapsedGroups], [])
})

// ---------------------------------------------------------------------------
// 整板：布局切换与工作区切换都保留折叠状态
// ---------------------------------------------------------------------------

type BoardHarness = {
  root: MiniElement
  emitWorkspace: (workspaceId: string | null) => void
  setActiveWorkspace: (workspaceId: string) => void
  byClass: (cls: string) => MiniElement[]
  headExpanded: (layout: 'tree' | 'order') => string | null
  clickHead: (layout: 'tree' | 'order') => void
  chooseLayout: (layout: string) => void
  repoText: () => string
}

function boardIssue(number: number, title: string, extra: Partial<IssueNode> = {}): IssueNode {
  return node(number, title, { url: `https://github.com/acme/board/issues/${number}`, ...extra })
}

function boardModelFor(workspaceId: string): BoardModel {
  const repoName = workspaceId === 'wA' ? 'repo-a' : 'repo-b'
  const issues = [boardIssue(7, 'Seven'), boardIssue(10, 'Ten')]
  return {
    source: 'github',
    workspaceId,
    repo: { owner: 'acme', name: repoName, url: `https://github.com/acme/${repoName}` },
    fetchedAt: new Date().toISOString(),
    stale: false,
    issues,
    prs: [],
    issueGroups: [{ key: 'orphan', title: '其他 issue', kind: 'orphan', issueNumbers: [7, 10] }],
    issueWaveGroups: [
      {
        key: 'orphan',
        kind: 'orphan',
        title: '未归入 epic',
        waves: [
          { index: 1, issueNumbers: [7] },
          { index: 2, issueNumbers: [10] }
        ]
      }
    ],
    prGroups: [],
    edges: [],
    issueFocus: {},
    prFocus: {},
    counts: { openIssues: 2, openPrs: 0, hiddenIssues: 0, hiddenPrs: 0 },
    empty: false,
    demo: false
  }
}

function mountTestBoard(): BoardHarness {
  const prevDocument = (globalThis as { document?: unknown }).document
  const prevWindow = (globalThis as { window?: unknown }).window
  const prevOrca = (globalThis as { orca?: unknown }).orca

  const head = new MiniElement('head')
  const body = new MiniElement('body')
  body.clientWidth = 1000
  const html = new MiniElement('html')
  const docListeners = new Map<string, ((event: unknown) => void)[]>()
  const winListeners = new Map<string, ((event: unknown) => void)[]>()

  const fakeDocument = {
    head,
    body,
    documentElement: html,
    visibilityState: 'visible',
    createElement: (tag: string) => new MiniElement(tag),
    createElementNS: (_ns: string, tag: string) => new MiniElement(tag),
    createTextNode: (text: string) => Object.assign(new MiniNode(), { _text: text }),
    addEventListener: (type: string, fn: (event: unknown) => void) => {
      const list = docListeners.get(type) ?? []
      list.push(fn)
      docListeners.set(type, list)
    },
    removeEventListener: () => {}
  }

  const fakeWindow = {
    addEventListener: (type: string, fn: (event: unknown) => void) => {
      const list = winListeners.get(type) ?? []
      list.push(fn)
      winListeners.set(type, list)
    }
  }

  let activeWorkspace = 'wA'
  let overrideRepo = ''
  const workspaceHandlers: ((payload: unknown) => void)[] = []
  const settingsHandlers: ((change: { key: string }) => void)[] = []

  const fakeOrca = {
    on: (event: string, handler: (payload: never) => void) => {
      if (event === 'workspace.changed') workspaceHandlers.push(handler as (payload: unknown) => void)
      return { dispose: () => {} }
    },
    settings: {
      get: async (key: string): Promise<unknown> => {
        if (key === 'repoOverride') return overrideRepo
        if (key === 'showClosed') return false
        return undefined
      },
      set: async () => {},
      onDidChange: (fn: (change: { key: string }) => void) => {
        settingsHandlers.push(fn)
        return { dispose: () => {} }
      }
    },
    storage: {
      get: async () => undefined,
      set: async () => {},
      delete: async () => {},
      onDidChange: () => ({ dispose: () => {} })
    },
    plugin: {
      on: () => ({ dispose: () => {} }),
      request: async (name: string) => ({ ok: true, model: boardModelFor(activeWorkspace) })
    }
  }

  ;(globalThis as { document?: unknown }).document = fakeDocument
  ;(globalThis as { window?: unknown }).window = fakeWindow
  ;(globalThis as { orca?: unknown }).orca = fakeOrca

  cleanups.push(() => {
    for (const fn of winListeners.get('pagehide') ?? []) fn({ type: 'pagehide' })
    ;(globalThis as { document?: unknown }).document = prevDocument
    ;(globalThis as { window?: unknown }).window = prevWindow
    ;(globalThis as { orca?: unknown }).orca = prevOrca
  })

  const root = new MiniElement('div')
  mountBoard(root as unknown as HTMLElement, { surface: 'panel' })

  const byClass = (cls: string): MiniElement[] =>
    root.findAll((el) => el.className.split(/\s+/).includes(cls))

  const headFor = (layout: 'tree' | 'order'): MiniElement | null => {
    const cls = layout === 'tree' ? 'ghb-issue-group-head' : 'ghb-wave-group-head'
    return byClass(cls)[0] ?? null
  }

  return {
    root,
    emitWorkspace: (workspaceId: string | null) => {
      const payload = workspaceId === null ? { context: null } : { context: { workspaceId } }
      for (const handler of workspaceHandlers) handler(payload)
    },
    setActiveWorkspace: (workspaceId: string) => {
      activeWorkspace = workspaceId
    },
    byClass,
    headExpanded: (layout) => headFor(layout)?.getAttribute('aria-expanded') ?? null,
    clickHead: (layout) => {
      headFor(layout)?.dispatchEvent(new MiniEvent('click'))
    },
    chooseLayout: (layout) => {
      const button = byClass('ghb-seg-btn').find((el) => el.dataset.value === layout)
      assert.ok(button, `layout button ${layout} renders`)
      button!.dispatchEvent(new MiniEvent('click'))
    },
    repoText: () => byClass('ghb-repo')[0]?.textContent ?? ''
  }
}

const sleep = async (ms: number): Promise<void> => {
  await new Promise((resolve) => setTimeout(resolve, ms))
}

test('board keeps collapsed groups across layout switches and per workspace', async () => {
  const harness = mountTestBoard()
  await sleep(80)
  harness.emitWorkspace('wA')
  await sleep(80)
  assert.ok(harness.repoText().includes('repo-a'))

  // 依赖树里折叠未归入分组。
  assert.equal(harness.headExpanded('tree'), 'true')
  harness.clickHead('tree')
  assert.equal(harness.headExpanded('tree'), 'false')

  // 切到执行顺序：同一分组保持折叠（同 key 共享状态）。
  harness.chooseLayout('order')
  assert.equal(harness.headExpanded('order'), 'false')
  // 执行顺序的第二波已经向右 stepped。
  const waves = harness.byClass('ghb-wave')
  assert.deepEqual(
    waves.map((wave) => wave.dataset.step),
    ['0', '1']
  )

  // 切到 B：B 没折过，默认展开；A 的折叠不漏过去。
  harness.setActiveWorkspace('wB')
  harness.emitWorkspace('wB')
  await sleep(80)
  assert.ok(harness.repoText().includes('repo-b'))
  assert.equal(harness.headExpanded('order'), 'true')

  // 切回 A：折叠状态跟着工作区回来。
  harness.setActiveWorkspace('wA')
  harness.emitWorkspace('wA')
  await sleep(80)
  assert.ok(harness.repoText().includes('repo-a'))
  assert.equal(harness.headExpanded('order'), 'false')

  // 回到依赖树：折叠同样还在。
  harness.chooseLayout('tree')
  assert.equal(harness.headExpanded('tree'), 'false')
})
