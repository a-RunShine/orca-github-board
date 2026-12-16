import { afterEach, assert, test } from 'orca/testing'
import { mountBoard } from '../src/ui/board.ts'
import { createDetailDrawer } from '../src/ui/drawer.ts'
import type { BoardModel, IssueNode } from '../src/worker/model.ts'
import {
  closedRangeFromShowClosed,
  createWorkspaceSessionStore,
  showClosedFromClosedRange
} from '../src/ui/workspace-session.ts'

// ---------------------------------------------------------------------------
// 最小 DOM（board-mount.test.ts 的超集：补 querySelector(All)/滚动/focus/text 节点，
// 因为本文件会渲染真实行并点抽屉）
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

function parseSelector(selector: string): { classes: string[]; attr: string | null; attrValue: string | undefined } {
  let rest = selector.trim()
  let attr: string | null = null
  let attrValue: string | undefined
  const bracket = rest.indexOf('[')
  if (bracket >= 0) {
    const inner = rest.slice(bracket + 1, rest.indexOf(']'))
    rest = rest.slice(0, bracket)
    const eq = inner.indexOf('=')
    if (eq >= 0) {
      const rawKey = inner.slice(0, eq).trim()
      attr = rawKey.startsWith('data-') ? rawKey.slice('data-'.length) : rawKey
      attrValue = inner.slice(eq + 1).trim().replace(/^["']|["']$/g, '')
    } else {
      const rawKey = inner.trim()
      attr = rawKey.startsWith('data-') ? rawKey.slice('data-'.length) : rawKey
    }
  }
  const classes = rest.split('.').filter(Boolean)
  return { classes, attr, attrValue }
}

class MiniElement extends MiniNode {
  tagName: string
  _className = ''
  classList: MiniClassList
  dataset: Record<string, string> = {}
  style: Record<string, string> & { setProperty: (k: string, v: string) => void }
  attributes = new Map<string, string>()
  children: MiniNode[] = []
  listeners = new Map<string, ((event: unknown) => void)[]>()
  title = ''
  type = ''
  value = ''
  checked = false
  disabled = false
  hidden = false
  isConnected = true
  clientWidth = 1000
  offsetWidth = 0
  offsetHeight = 0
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

  addEventListener(type: string, listener: (event: unknown) => void): void {
    const list = this.listeners.get(type) ?? []
    list.push(listener)
    this.listeners.set(type, list)
  }

  removeEventListener(type: string, listener: (event: unknown) => void): void {
    const list = this.listeners.get(type) ?? []
    this.listeners.set(
      type,
      list.filter((candidate) => candidate !== listener)
    )
  }

  dispatchEvent(event: { type: string }): void {
    for (const listener of this.listeners.get(event.type) ?? []) {
      listener(event)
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

  querySelectorAll(selector: string): MiniElement[] {
    const { classes, attr, attrValue } = parseSelector(selector)
    return this.findAll((el) => {
      for (const cls of classes) {
        if (!el.className.split(/\s+/).includes(cls)) return false
      }
      if (attr !== null) {
        const actual = el.dataset[attr]
        if (attrValue === undefined) {
          if (actual === undefined) return false
        } else if (String(actual) !== attrValue) return false
      }
      return true
    })
  }

  querySelector(selector: string): MiniElement | null {
    return this.querySelectorAll(selector)[0] ?? null
  }
}

const cleanups: (() => void)[] = []

afterEach(() => {
  for (const fn of cleanups.splice(0)) fn()
})

const sleep = async (ms: number): Promise<void> => {
  await new Promise((resolve) => setTimeout(resolve, ms))
}
const flush = async (): Promise<void> => sleep(25)

// ---------------------------------------------------------------------------
// 会话 store 纯逻辑
// ---------------------------------------------------------------------------

test('workspace sessions isolate drawer snapshots per workspace', () => {
  const store = createWorkspaceSessionStore()
  const a = store.restore('wA')
  assert.equal(a.drawerSnapshot, null)
  assert.equal(a.searchQuery, '')
  assert.equal(a.closedRange, 'open')
  assert.equal(a.collapsedGroups.size, 0)

  store.save('wA', {
    drawerSnapshot: {
      item: { kind: 'issue', number: 7, title: 'Seven', url: 'https://github.com/acme/a/issues/7' },
      backStack: [],
      forwardStack: [],
      activeTab: 'body',
      graphCollapsed: true
    },
    searchQuery: 'blocked',
    closedRange: 'all',
    collapsedGroups: new Set(['epic:7'])
  })

  const b = store.restore('wB')
  assert.equal(b.drawerSnapshot, null)
  assert.equal(b.searchQuery, '')
  assert.equal(b.closedRange, 'open')

  const again = store.restore('wA')
  assert.equal(again.drawerSnapshot?.item.number, 7)
  assert.equal(again.searchQuery, 'blocked')
  assert.equal(again.closedRange, 'all')
  assert.ok(again.collapsedGroups.has('epic:7'))
})

test('closed-range mapping stays compatible with the showClosed switch', () => {
  assert.equal(closedRangeFromShowClosed(false), 'open')
  assert.equal(closedRangeFromShowClosed(true), 'all')
  assert.equal(showClosedFromClosedRange('open'), false)
  assert.equal(showClosedFromClosedRange('7d'), true)
  assert.equal(showClosedFromClosedRange('30d'), true)
  assert.equal(showClosedFromClosedRange('all'), true)
})

test('clearDrawer only drops the drawer snapshot of that workspace', () => {
  const store = createWorkspaceSessionStore()
  store.save('wA', {
    ...store.restore('wA'),
    drawerSnapshot: {
      item: { kind: 'pr', number: 21, title: 'Fix', url: 'https://github.com/acme/a/pull/21' },
      backStack: [],
      forwardStack: [],
      activeTab: 'discussion',
      graphCollapsed: false
    },
    searchQuery: 'keep me'
  })
  store.clearDrawer('wA')
  const cleared = store.restore('wA')
  assert.equal(cleared.drawerSnapshot, null)
  assert.equal(cleared.searchQuery, 'keep me')
})

// ---------------------------------------------------------------------------
// 抽屉快照：打开 → 跳转 → 快照 → 关闭 → 还原（含历史/tab/收起）
// ---------------------------------------------------------------------------

function issueDetailFor(number: number): {
  kind: 'issue'
  number: number
  title: string
  url: string
  state: 'open'
  body: string
  author: string
  assignees: never[]
  labels: never[]
  comments: never[]
  updatedAt: string
} {
  return {
    kind: 'issue',
    number,
    title: `Issue ${number}`,
    url: `https://github.com/acme/demo/issues/${number}`,
    state: 'open',
    body: `正文 ${number}`,
    author: 'alice',
    assignees: [],
    labels: [],
    comments: [],
    updatedAt: '2026-12-10T10:00:00Z'
  }
}

function installDrawerEnv(): void {
  const prevDoc = (globalThis as Record<string, unknown>).document
  const prevOrca = (globalThis as Record<string, unknown>).orca
  const docListeners = new Map<string, ((event: unknown) => void)[]>()
  const body = new MiniElement('body')
  const doc = {
    body,
    createElement: (tag: string) => new MiniElement(tag),
    createElementNS: (_ns: string, tag: string) => new MiniElement(tag),
    createTextNode: (text: string) => Object.assign(new MiniNode(), { _text: text }),
    addEventListener: (type: string, fn: (event: unknown) => void) => {
      const list = docListeners.get(type) ?? []
      list.push(fn)
      docListeners.set(type, list)
    },
    removeEventListener: (type: string, fn: (event: unknown) => void) => {
      const list = docListeners.get(type) ?? []
      docListeners.set(type, list.filter((candidate) => candidate !== fn))
    }
  }
  ;(globalThis as Record<string, unknown>).document = doc
  ;(globalThis as Record<string, unknown>).orca = { plugin: { request: async () => ({ ok: false }) } }
  cleanups.push(() => {
    ;(globalThis as Record<string, unknown>).document = prevDoc
    ;(globalThis as Record<string, unknown>).orca = prevOrca
  })
}

function drawerModel(): BoardModel {
  const issues: IssueNode[] = [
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
      blockedBy: [10],
      blocking: [],
      duplicateOf: null,
      relatesTo: [],
      closedByPrs: [],
      crossRepoRefs: [],
      updatedAt: '2026-12-10T10:00:00Z'
    },
    {
      kind: 'issue',
      number: 10,
      title: 'Blocker',
      url: 'https://github.com/acme/demo/issues/10',
      state: 'open',
      workState: 'todo',
      assignees: [],
      labels: [],
      parent: null,
      subIssues: [],
      blockedBy: [],
      blocking: [7],
      duplicateOf: null,
      relatesTo: [],
      closedByPrs: [],
      crossRepoRefs: [],
      updatedAt: '2026-12-10T10:00:00Z'
    }
  ]
  return {
    source: 'github',
    workspaceId: 'wA',
    repo: { owner: 'acme', name: 'demo', url: 'https://github.com/acme/demo' },
    fetchedAt: '2026-12-10T12:00:00Z',
    stale: false,
    issues,
    prs: [],
    issueGroups: [{ key: 'orphan', title: '其他 issue', kind: 'orphan', issueNumbers: [7, 10] }],
    prGroups: [],
    edges: [{ from: 10, to: 7, kind: 'blocks', strength: 'hard' }],
    issueFocus: {
      '7': { focus: 7, upstream: [10], downstream: [], tail: [] },
      '10': { focus: 10, upstream: [], downstream: [7], tail: [] }
    },
    prFocus: {},
    counts: { openIssues: 2, openPrs: 0, hiddenIssues: 0, hiddenPrs: 0 },
    empty: false,
    demo: false
  }
}

test('drawer snapshot round-trips item, history, tab and graph state', async () => {
  installDrawerEnv()
  const model = drawerModel()
  const drawer = createDetailDrawer(() => 'acme/demo', {
    fetchDetail: async (number: number) => ({ ok: true, detail: issueDetailFor(number) }),
    openExternal: () => {},
    getModel: () => model
  })
  assert.equal(drawer.getSnapshot(), null)

  drawer.openIssue({ number: 7, title: 'Root', url: 'https://github.com/acme/demo/issues/7' })
  await flush()
  await flush()
  const backdrop = drawer.element as unknown as MiniElement
  const fresh = drawer.getSnapshot()
  assert.ok(fresh)
  assert.equal(fresh?.item.number, 7)
  assert.deepEqual(fresh?.backStack, [])
  assert.equal(fresh?.activeTab, 'body')

  // 跳到 #10：历史栈长出来。
  const chip = backdrop
    .querySelectorAll('.ghb-drawer-rel-chip')
    .find((el) => el.dataset.number === '10')
  assert.ok(chip)
  chip!.dispatchEvent({ type: 'click' })
  await flush()
  await flush()
  const withHistory = drawer.getSnapshot()
  assert.equal(withHistory?.item.number, 10)
  assert.equal(withHistory?.backStack.length, 1)
  assert.equal(withHistory?.backStack[0]?.number, 7)

  // 切到讨论 tab 再快照：tab 也要带走。
  const tabs = backdrop.querySelectorAll('.ghb-drawer-tab')
  assert.equal(tabs.length, 3)
  tabs[1].dispatchEvent({ type: 'click' })
  assert.equal(drawer.getSnapshot()?.activeTab, 'discussion')

  drawer.close()
  assert.equal(drawer.isOpen(), false)
  assert.equal(drawer.getSnapshot(), null)

  drawer.restoreSnapshot(withHistory)
  await flush()
  await flush()
  assert.equal(drawer.isOpen(), true)
  assert.ok((backdrop.querySelector('.ghb-drawer-title')?.textContent ?? '').includes('#10'))
  assert.equal(backdrop.querySelector('.ghb-drawer-back')?.disabled, false)
  // 前进栈是空的：还原后只能后退。
  assert.equal(backdrop.querySelector('.ghb-drawer-forward')?.disabled, true)
})

test('drawer restoreSnapshot(null) closes the drawer', async () => {
  installDrawerEnv()
  const model = drawerModel()
  const drawer = createDetailDrawer(() => 'acme/demo', {
    fetchDetail: async (number: number) => ({ ok: true, detail: issueDetailFor(number) }),
    openExternal: () => {},
    getModel: () => model
  })
  drawer.openIssue({ number: 7, title: 'Root', url: 'https://github.com/acme/demo/issues/7' })
  await flush()
  await flush()
  assert.equal(drawer.isOpen(), true)
  drawer.restoreSnapshot(null)
  assert.equal(drawer.isOpen(), false)
})

// ---------------------------------------------------------------------------
// 整板挂载：工作区切换隔离、切回还原、数据源/仓库覆盖关抽屉
// ---------------------------------------------------------------------------

function boardIssue(number: number, title: string, extra: Partial<IssueNode> = {}): IssueNode {
  return {
    kind: 'issue',
    number,
    title,
    url: `https://github.com/acme/board/issues/${number}`,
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

function boardModelFor(workspaceId: string): BoardModel {
  const repoName = workspaceId === 'wA' ? 'repo-a' : 'repo-b'
  const issues =
    workspaceId === 'wA'
      ? [boardIssue(7, 'A seven', { blockedBy: [10] }), boardIssue(10, 'A ten', { blocking: [7] })]
      : [boardIssue(7, 'B seven'), boardIssue(10, 'B ten')]
  return {
    source: 'github',
    workspaceId,
    repo: { owner: 'acme', name: repoName, url: `https://github.com/acme/${repoName}` },
    fetchedAt: new Date().toISOString(),
    stale: false,
    issues,
    prs: [],
    issueGroups: [{ key: 'orphan', title: '其他 issue', kind: 'orphan', issueNumbers: [7, 10] }],
    prGroups: [],
    edges:
      workspaceId === 'wA'
        ? [{ from: 10, to: 7, kind: 'blocks', strength: 'hard' }]
        : [],
    issueFocus:
      workspaceId === 'wA'
        ? {
            '7': { focus: 7, upstream: [10], downstream: [], tail: [] },
            '10': { focus: 10, upstream: [], downstream: [7], tail: [] }
          }
        : {},
    prFocus: {},
    counts: { openIssues: 2, openPrs: 0, hiddenIssues: 0, hiddenPrs: 0 },
    empty: false,
    demo: false
  }
}

type BoardHarness = {
  root: MiniElement
  emitWorkspace: (workspaceId: string | null) => void
  fireSettings: (key: string) => void
  setOverride: (value: string) => void
  setShowClosed: (value: boolean) => void
  setActiveWorkspace: (workspaceId: string) => void
  byClass: (cls: string) => MiniElement[]
  backdropHidden: () => boolean
  drawerTitle: () => string
  backDisabled: () => boolean
  repoText: () => string
}

function mountTestBoard(): BoardHarness {
  const prevDocument = (globalThis as { document?: unknown }).document
  const prevWindow = (globalThis as { window?: unknown }).window
  const prevOrca = (globalThis as { orca?: unknown }).orca

  const head = new MiniElement('head')
  const body = new MiniElement('body')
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
  let showClosed = false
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
        if (key === 'showClosed') return showClosed
        return undefined
      },
      set: async (key: string, value: unknown): Promise<void> => {
        if (key === 'repoOverride' && typeof value === 'string') overrideRepo = value
      },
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
      request: async (name: string, input?: { number?: number }) => {
        if (name === 'board.setDataSource') return { ok: true, source: 'local' }
        if (name === 'board.getIssueDetail' || name === 'board.getPrDetail') {
          const number = input?.number ?? 0
          return {
            ok: true,
            detail: {
              kind: 'issue',
              number,
              title: `Issue ${number}`,
              url: `https://github.com/acme/board/issues/${number}`,
              state: 'open',
              body: `正文 ${number}`,
              author: 'alice',
              assignees: [],
              labels: [],
              comments: [],
              updatedAt: '2026-12-10T10:00:00Z'
            }
          }
        }
        return { ok: true, model: boardModelFor(activeWorkspace) }
      }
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

  return {
    root,
    emitWorkspace: (workspaceId: string | null) => {
      const payload =
        workspaceId === null ? { context: null } : { context: { workspaceId } }
      for (const handler of workspaceHandlers) handler(payload)
    },
    fireSettings: (key: string) => {
      for (const handler of settingsHandlers) handler({ key })
    },
    setOverride: (value: string) => {
      overrideRepo = value
    },
    setShowClosed: (value: boolean) => {
      showClosed = value
    },
    setActiveWorkspace: (workspaceId: string) => {
      activeWorkspace = workspaceId
    },
    byClass,
    backdropHidden: () => byClass('ghb-drawer-backdrop')[0]?.hidden ?? true,
    drawerTitle: () => byClass('ghb-drawer-title')[0]?.textContent ?? '',
    backDisabled: () => byClass('ghb-drawer-back')[0]?.disabled ?? true,
    repoText: () => byClass('ghb-repo')[0]?.textContent ?? ''
  }
}

async function openDrawerRow(harness: BoardHarness, number: number): Promise<void> {
  const row = harness.root
    .findAll((el) => el.dataset.issue === String(number))
    .find((el) => el.className.split(/\s+/).includes('ghb-issue-row'))
  assert.ok(row, `issue row #${number} renders`)
  row!.dispatchEvent({ type: 'click' })
  await flush()
  await flush()
}

async function clickDrawerChip(harness: BoardHarness, number: number): Promise<void> {
  const chip = harness
    .byClass('ghb-drawer-rel-chip')
    .find((el) => el.dataset.number === String(number))
  assert.ok(chip, `drawer relation chip #${number} renders`)
  chip!.dispatchEvent({ type: 'click' })
  await flush()
  await flush()
}

test('switching workspaces hides A drawer in B and restores A with history', async () => {
  const harness = mountTestBoard()
  await sleep(80)
  harness.emitWorkspace('wA')
  await sleep(80)
  assert.ok(harness.repoText().includes('repo-a'))

  // 在 A 打开抽屉并跳一次：历史栈 [7] → 当前 #10。
  await openDrawerRow(harness, 7)
  assert.equal(harness.backdropHidden(), false)
  assert.ok(harness.drawerTitle().includes('#7'))
  await clickDrawerChip(harness, 10)
  assert.ok(harness.drawerTitle().includes('#10'))
  assert.equal(harness.backDisabled(), false)

  // 切到 B：A 的抽屉绝不残留。
  harness.setActiveWorkspace('wB')
  harness.emitWorkspace('wB')
  await sleep(80)
  assert.equal(harness.backdropHidden(), true)
  assert.ok(harness.repoText().includes('repo-b'))

  // 切回 A：抽屉与返回历史一起回来。
  harness.setActiveWorkspace('wA')
  harness.emitWorkspace('wA')
  await sleep(80)
  assert.equal(harness.backdropHidden(), false)
  assert.ok(harness.drawerTitle().includes('#10'))
  assert.equal(harness.backDisabled(), false)
  assert.ok(harness.repoText().includes('repo-a'))
})

test('switching data source closes the drawer and drops its history', async () => {
  const harness = mountTestBoard()
  await sleep(80)
  harness.emitWorkspace('wA')
  await sleep(80)

  await openDrawerRow(harness, 7)
  await clickDrawerChip(harness, 10)
  assert.equal(harness.backdropHidden(), false)

  const localBtn = harness.byClass('ghb-seg-btn').find((el) => el.dataset.value === 'local')
  assert.ok(localBtn, 'local data-source button renders')
  localBtn!.dispatchEvent({ type: 'click' })
  await sleep(80)
  assert.equal(harness.backdropHidden(), true)

  // 切走再回来：抽屉保持关闭（历史已清空，不会复活）。
  harness.setActiveWorkspace('wB')
  harness.emitWorkspace('wB')
  await sleep(80)
  harness.setActiveWorkspace('wA')
  harness.emitWorkspace('wA')
  await sleep(80)
  assert.equal(harness.backdropHidden(), true)
})

test('changing repoOverride closes the drawer and clears history', async () => {
  const harness = mountTestBoard()
  await sleep(80)
  harness.emitWorkspace('wA')
  await sleep(80)

  await openDrawerRow(harness, 7)
  await clickDrawerChip(harness, 10)
  assert.equal(harness.backDisabled(), false)

  harness.setOverride('acme/pinned')
  harness.fireSettings('repoOverride')
  await sleep(80)
  assert.equal(harness.backdropHidden(), true)

  // 重新打开是全新历史：没有返回栈。
  await openDrawerRow(harness, 7)
  assert.equal(harness.backdropHidden(), false)
  assert.equal(harness.backDisabled(), true)
})

function activeRangeOf(harness: BoardHarness): string {
  const group = harness.byClass('ghb-closed-range')[0]
  if (!group) return ''
  const pressed = group.children.find(
    (child): child is MiniElement =>
      child instanceof MiniElement && child.tagName === 'button' && child.getAttribute('aria-pressed') === 'true'
  )
  return pressed?.dataset.value ?? ''
}

function clickRange(harness: BoardHarness, value: string): void {
  const group = harness.byClass('ghb-closed-range')[0]
  assert.ok(group)
  const btn = group!.children.find(
    (child): child is MiniElement =>
      child instanceof MiniElement && child.tagName === 'button' && child.dataset.value === value
  )
  assert.ok(btn, `expected closed range button ${value}`)
  btn!.dispatchEvent({ type: 'click' })
}

test('global showClosed flip does not overwrite a workspace with a saved 7d/30d range', async () => {
  const harness = mountTestBoard()
  await sleep(80)
  harness.emitWorkspace('wA')
  await sleep(80)

  // 用户在 A 选了「近 7 天」：点击会把范围写进该工作区的会话。
  clickRange(harness, '7d')
  await sleep(80)
  assert.equal(activeRangeOf(harness), '7d')

  // 别处翻旧 showClosed 开关：A 已有会话，范围保持不动。
  harness.setShowClosed(true)
  harness.fireSettings('showClosed')
  await sleep(80)
  assert.equal(activeRangeOf(harness), '7d')

  // 再切到 30 天同样不受全局开关影响。
  clickRange(harness, '30d')
  await sleep(80)
  harness.setShowClosed(false)
  harness.fireSettings('showClosed')
  await sleep(80)
  assert.equal(activeRangeOf(harness), '30d')
})

test('global showClosed flip applies as the default when the workspace has no saved session', async () => {
  const harness = mountTestBoard()
  await sleep(80)
  harness.emitWorkspace('wA')
  await sleep(80)
  assert.equal(activeRangeOf(harness), 'open')

  // A 从未存过会话：全局开 = 全部已关闭，直接作为默认值。
  harness.setShowClosed(true)
  harness.fireSettings('showClosed')
  await sleep(80)
  assert.equal(activeRangeOf(harness), 'all')
})
