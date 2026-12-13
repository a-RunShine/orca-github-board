import { afterEach, assert, test } from 'orca/testing'
import { mountBoard } from '../src/ui/board.ts'
import {
  applyBoardFilters,
  boardFilterEmptyText,
  CLOSED_RANGE_OPTIONS,
  closedRangeNeedsFetch,
  isBoardFilterActive,
  isClosedItemVisible,
  matchesBoardSearch,
  normalizeSearchQuery
} from '../src/ui/board-filter.ts'
import {
  createWorkspaceSessionStore,
  type ClosedRange
} from '../src/ui/workspace-session.ts'
import { placeholderModel, type BoardModel, type IssueNode, type PrNode } from '../src/worker/model.ts'

// ---------------------------------------------------------------------------
// 纯过滤逻辑
// ---------------------------------------------------------------------------

const NOW = Date.parse('2026-12-12T12:00:00Z')
const isoDaysAgo = (days: number): string => new Date(NOW - days * 24 * 60 * 60 * 1000).toISOString()

function makeIssue(number: number, overrides: Partial<IssueNode> = {}): IssueNode {
  return {
    kind: 'issue',
    number,
    title: `Task ${number}`,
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
    updatedAt: '2026-12-12T10:00:00Z',
    ...overrides
  }
}

function makePr(number: number, overrides: Partial<PrNode> = {}): PrNode {
  return {
    kind: 'pr',
    number,
    title: `PR ${number}`,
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
    updatedAt: '2026-12-12T10:00:00Z',
    ...overrides
  }
}

function makeModel(): BoardModel {
  const base = placeholderModel({ owner: 'acme', name: 'demo', url: 'https://github.com/acme/demo' })
  const issues = [
    makeIssue(7, { title: 'Login page crashes' }),
    makeIssue(10, { title: 'Session expires too fast' }),
    makeIssue(21, { title: 'Old login bug', state: 'closed', workState: 'closed', updatedAt: isoDaysAgo(3) }),
    makeIssue(22, { title: 'Ancient login bug', state: 'closed', workState: 'closed', updatedAt: isoDaysAgo(40) })
  ]
  const prs = [
    makePr(5, { title: 'Fix login redirect' }),
    makePr(6, { title: 'Old cleanup', state: 'merged', status: 'merged', updatedAt: isoDaysAgo(2) }),
    makePr(9, { title: 'Ancient refactor', state: 'closed', status: 'closed', updatedAt: isoDaysAgo(45) })
  ]
  return {
    ...base,
    issues,
    prs,
    issueGroups: [{ key: 'orphan', title: '其他 issue', kind: 'orphan', issueNumbers: [7, 10, 21, 22] }],
    issueWaveGroups: [
      { key: 'orphan', title: '其他 issue', kind: 'orphan', waves: [{ index: 1, issueNumbers: [7, 10, 21, 22] }] }
    ],
    prGroups: [{ key: 'standalone', title: '独立 PR', kind: 'standalone', prNumbers: [5, 6, 9] }],
    edges: [],
    issueFocus: {
      '7': { focus: 7, upstream: [], downstream: [10], tail: [5] },
      '21': { focus: 21, upstream: [], downstream: [], tail: [6] }
    },
    prFocus: {
      '5': { focus: 5, upstream: [], downstream: [], tail: [7] },
      '6': { focus: 6, upstream: [], downstream: [], tail: [21] }
    },
    counts: { openIssues: 2, openPrs: 1, hiddenIssues: 2, hiddenPrs: 2 },
    empty: false
  }
}

test('normalizeSearchQuery trims whitespace', () => {
  assert.equal(normalizeSearchQuery('  login  '), 'login')
  assert.equal(normalizeSearchQuery(''), '')
})

test('matchesBoardSearch matches #number, bare number and local displayId', () => {
  const issue = { number: 39, title: 'Something else' }
  assert.equal(matchesBoardSearch(issue, '#39'), true)
  assert.equal(matchesBoardSearch(issue, '39'), true)
  assert.equal(matchesBoardSearch(issue, '  #39  '), true)
  assert.equal(matchesBoardSearch(issue, '3'), false)
  assert.equal(matchesBoardSearch(issue, '399'), false)

  // 本地零填充编号：`01` 命中 displayId `#01`，也命中数字 1。
  const local = { number: 1, title: 'Login', displayId: '#01' }
  assert.equal(matchesBoardSearch(local, '01'), true)
  assert.equal(matchesBoardSearch(local, '#01'), true)
  assert.equal(matchesBoardSearch(local, '1'), true)
})

test('matchesBoardSearch matches title keywords case-insensitively', () => {
  const issue = { number: 7, title: 'Login Page Crashes' }
  assert.equal(matchesBoardSearch(issue, 'login'), true)
  assert.equal(matchesBoardSearch(issue, 'LOGIN PAGE'), true)
  assert.equal(matchesBoardSearch(issue, 'page'), true)
  assert.equal(matchesBoardSearch(issue, 'session'), false)
  assert.equal(matchesBoardSearch(issue, ''), true)
  assert.equal(matchesBoardSearch(issue, '   '), true)
})

test('isClosedItemVisible keeps open items always visible', () => {
  for (const range of ['open', '7d', '30d', 'all'] as const) {
    assert.equal(isClosedItemVisible('open', isoDaysAgo(400), range, NOW), true)
  }
})

test('isClosedItemVisible filters closed items by the five ranges', () => {
  // 2 天前关闭：3d/7d/30d/all 可见，open 隐藏。
  for (const range of ['3d', '7d', '30d', 'all'] as const) {
    assert.equal(isClosedItemVisible('closed', isoDaysAgo(2), range, NOW), true)
    assert.equal(isClosedItemVisible('merged', isoDaysAgo(2), range, NOW), true)
  }
  assert.equal(isClosedItemVisible('closed', isoDaysAgo(2), 'open', NOW), false)

  // 5 天前关闭：3d 隐藏，7d/30d/all 可见。
  assert.equal(isClosedItemVisible('closed', isoDaysAgo(5), '3d', NOW), false)
  assert.equal(isClosedItemVisible('closed', isoDaysAgo(5), '7d', NOW), true)

  // 20 天前关闭：只有 30d/all 可见。
  assert.equal(isClosedItemVisible('closed', isoDaysAgo(20), '7d', NOW), false)
  assert.equal(isClosedItemVisible('closed', isoDaysAgo(20), '30d', NOW), true)
  assert.equal(isClosedItemVisible('merged', isoDaysAgo(20), '7d', NOW), false)

  // 40 天前关闭：只有 all 可见。
  assert.equal(isClosedItemVisible('closed', isoDaysAgo(40), '30d', NOW), false)
  assert.equal(isClosedItemVisible('closed', isoDaysAgo(40), 'all', NOW), true)

  // 坏时间戳的已关闭项宁可留下，不静默丢失。
  assert.equal(isClosedItemVisible('closed', 'not-a-date', '3d', NOW), true)
  assert.equal(isClosedItemVisible('closed', 'not-a-date', '7d', NOW), true)
})

test('closedRangeNeedsFetch is true for any range that includes closed items', () => {
  assert.equal(closedRangeNeedsFetch('open'), false)
  assert.equal(closedRangeNeedsFetch('3d'), true)
  assert.equal(closedRangeNeedsFetch('7d'), true)
  assert.equal(closedRangeNeedsFetch('30d'), true)
  assert.equal(closedRangeNeedsFetch('all'), true)
})

test('isBoardFilterActive and empty copy describe the active filters', () => {
  assert.equal(isBoardFilterActive({ searchQuery: '', closedRange: 'open' }), false)
  assert.equal(isBoardFilterActive({ searchQuery: '  ', closedRange: 'open' }), false)
  assert.equal(isBoardFilterActive({ searchQuery: 'a', closedRange: 'open' }), true)
  assert.equal(isBoardFilterActive({ searchQuery: '', closedRange: '7d' }), true)

  const keyword = boardFilterEmptyText({ searchQuery: 'zzz', closedRange: 'open' })
  assert.ok(keyword.text.includes('zzz'))
  const ranged = boardFilterEmptyText({ searchQuery: '', closedRange: '7d' })
  assert.ok(ranged.text.includes('近 7 天已关闭'))
  const both = boardFilterEmptyText({ searchQuery: 'zzz', closedRange: '30d' })
  assert.ok(both.text.includes('zzz') && both.text.includes('近 30 天已关闭'))
})

test('applyBoardFilters hides closed items under the open range', () => {
  const model = makeModel()
  const filtered = applyBoardFilters(model, { searchQuery: '', closedRange: 'open', nowMs: NOW })
  assert.deepEqual(
    filtered.issues.map((i) => i.number),
    [7, 10]
  )
  assert.deepEqual(
    filtered.prs.map((p) => p.number),
    [5]
  )
  assert.deepEqual(filtered.issueGroups[0]?.issueNumbers, [7, 10])
  assert.notEqual(filtered, model)
})

test('applyBoardFilters filters issues and PRs by title keyword', () => {
  const filtered = applyBoardFilters(makeModel(), { searchQuery: 'login', closedRange: 'all', nowMs: NOW })
  assert.deepEqual(
    filtered.issues.map((i) => i.number),
    [7, 21, 22]
  )
  assert.deepEqual(
    filtered.prs.map((p) => p.number),
    [5]
  )
})

test('applyBoardFilters filters issues and PRs by number', () => {
  const byHash = applyBoardFilters(makeModel(), { searchQuery: '#10', closedRange: 'all', nowMs: NOW })
  assert.deepEqual(byHash.issues.map((i) => i.number), [10])
  assert.deepEqual(byHash.prs.map((p) => p.number), [])

  const byBare = applyBoardFilters(makeModel(), { searchQuery: '6', closedRange: 'all', nowMs: NOW })
  assert.deepEqual(byBare.issues.map((i) => i.number), [])
  assert.deepEqual(byBare.prs.map((p) => p.number), [6])
})

test('applyBoardFilters applies the four closed ranges', () => {
  const model = makeModel()
  const numbers = (range: ClosedRange): number[] =>
    applyBoardFilters(model, { searchQuery: '', closedRange: range, nowMs: NOW }).issues.map((i) => i.number)

  assert.deepEqual(numbers('open'), [7, 10])
  assert.deepEqual(numbers('7d'), [7, 10, 21])
  assert.deepEqual(numbers('30d'), [7, 10, 21])
  assert.deepEqual(numbers('all'), [7, 10, 21, 22])

  const prs = (range: ClosedRange): number[] =>
    applyBoardFilters(model, { searchQuery: '', closedRange: range, nowMs: NOW }).prs.map((p) => p.number)
  assert.deepEqual(prs('open'), [5])
  assert.deepEqual(prs('7d'), [5, 6])
  assert.deepEqual(prs('all'), [5, 6, 9])
})

test('applyBoardFilters prunes groups, waves, edges and focus to visible items', () => {
  const model: BoardModel = {
    ...makeModel(),
    edges: [
      { from: 7, to: 10, kind: 'blocks', strength: 'hard' },
      { from: 21, to: 22, kind: 'blocks', strength: 'hard' }
    ]
  }
  const filtered = applyBoardFilters(model, { searchQuery: '', closedRange: '7d', nowMs: NOW })

  assert.deepEqual(filtered.issueGroups[0]?.issueNumbers, [7, 10, 21])
  assert.deepEqual(filtered.issueWaveGroups?.[0]?.waves[0]?.issueNumbers, [7, 10, 21])
  assert.deepEqual(
    filtered.edges.map((e) => [e.from, e.to]),
    [[7, 10]]
  )
  // #21 的聚焦邻域留下（可见），#7 的下游只剩可见的 #10。
  assert.deepEqual(Object.keys(filtered.issueFocus).sort(), ['21', '7'])
  assert.deepEqual(filtered.issueFocus['7']?.downstream, [10])
  // #5 开放、#6 近期合并：7d 下都在，尾部按各自类型裁剪。
  assert.deepEqual(Object.keys(filtered.prFocus).sort(), ['5', '6'])
  assert.deepEqual(filtered.prFocus['6']?.tail, [21])
  // counts（远端隐藏数）保持不动，供空文案使用。
  assert.deepEqual(filtered.counts, model.counts)
})

test('applyBoardFilters combines search and closed range, yielding an empty set', () => {
  const filtered = applyBoardFilters(makeModel(), { searchQuery: 'session', closedRange: '7d', nowMs: NOW })
  assert.deepEqual(filtered.issues.map((i) => i.number), [10])
  const empty = applyBoardFilters(makeModel(), { searchQuery: 'no-such-thing', closedRange: 'all', nowMs: NOW })
  assert.deepEqual(empty.issues, [])
  assert.deepEqual(empty.prs, [])
  assert.deepEqual(empty.issueGroups, [])
  assert.deepEqual(empty.prGroups, [])
  assert.ok(isBoardFilterActive({ searchQuery: 'no-such-thing', closedRange: 'all' }))
})

test('workspace sessions isolate search and closed range per workspace', () => {
  const store = createWorkspaceSessionStore()
  store.save('wA', { ...store.restore('wA'), searchQuery: 'login', closedRange: '7d' })
  store.save('wB', { ...store.restore('wB'), searchQuery: 'session', closedRange: 'all' })

  const a = store.restore('wA')
  const b = store.restore('wB')
  assert.equal(a.searchQuery, 'login')
  assert.equal(a.closedRange, '7d')
  assert.equal(b.searchQuery, 'session')
  assert.equal(b.closedRange, 'all')
})

// ---------------------------------------------------------------------------
// 看板挂载：顶部控件、本地过滤不请求远端、范围切换拉取、工作区隔离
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
    updatedAt: new Date().toISOString(),
    ...extra
  }
}

function boardPr(number: number, title: string, extra: Partial<PrNode> = {}): PrNode {
  return {
    kind: 'pr',
    number,
    title,
    url: `https://github.com/acme/board/pull/${number}`,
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
    updatedAt: new Date().toISOString(),
    ...extra
  }
}

function boardModelFor(workspaceId: string): BoardModel {
  const recent = new Date().toISOString()
  const old = new Date(Date.now() - 45 * 24 * 60 * 60 * 1000).toISOString()
  const issues =
    workspaceId === 'wB'
      ? [boardIssue(31, 'B thirty-one'), boardIssue(32, 'B something else')]
      : [
          boardIssue(7, 'Login page crashes'),
          boardIssue(10, 'Session expires too fast'),
          boardIssue(21, 'Old login bug', { state: 'closed', workState: 'closed', updatedAt: recent }),
          boardIssue(22, 'Ancient login bug', { state: 'closed', workState: 'closed', updatedAt: old })
        ]
  const prs =
    workspaceId === 'wB'
      ? [boardPr(33, 'B fix')]
      : [
          boardPr(5, 'Fix login redirect'),
          boardPr(6, 'Old cleanup', { state: 'merged', status: 'merged', updatedAt: recent }),
          boardPr(9, 'Ancient refactor', { state: 'closed', status: 'closed', updatedAt: old })
        ]
  return {
    source: 'github',
    workspaceId,
    repo: { owner: 'acme', name: 'board', url: 'https://github.com/acme/board' },
    fetchedAt: new Date().toISOString(),
    stale: false,
    issues,
    prs,
    issueGroups: [{ key: 'orphan', title: '其他 issue', kind: 'orphan', issueNumbers: issues.map((i) => i.number) }],
    prGroups: [{ key: 'standalone', title: '独立 PR', kind: 'standalone', prNumbers: prs.map((p) => p.number) }],
    edges: [],
    issueFocus: {},
    prFocus: {},
    counts: {
      openIssues: issues.filter((i) => i.state === 'open').length,
      openPrs: prs.filter((p) => p.state === 'open').length,
      hiddenIssues: issues.filter((i) => i.state !== 'open').length,
      hiddenPrs: prs.filter((p) => p.state !== 'open').length
    },
    empty: false,
    demo: false
  }
}

type BoardHarness = {
  root: MiniElement
  emitWorkspace: (workspaceId: string | null) => void
  setActiveWorkspace: (workspaceId: string) => void
  getCalls: { name: string; input: unknown }[]
  searchInput: () => MiniElement
  searchClear: () => MiniElement
  closedRange: () => MiniElement
  issueRows: () => MiniElement[]
  prRows: () => MiniElement[]
  boardGetCount: () => number
  lastBoardGetInput: () => Record<string, unknown> | null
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
  const workspaceHandlers: ((payload: unknown) => void)[] = []
  const getCalls: { name: string; input: unknown }[] = []

  const fakeOrca = {
    on: (event: string, handler: (payload: never) => void) => {
      if (event === 'workspace.changed') workspaceHandlers.push(handler as (payload: unknown) => void)
      return { dispose: () => {} }
    },
    settings: {
      get: async (key: string): Promise<unknown> => {
        if (key === 'repoOverride') return ''
        if (key === 'showClosed') return false
        return undefined
      },
      set: async () => {},
      onDidChange: () => ({ dispose: () => {} })
    },
    storage: {
      get: async () => undefined,
      set: async () => {},
      delete: async () => {},
      onDidChange: () => ({ dispose: () => {} })
    },
    plugin: {
      on: () => ({ dispose: () => {} }),
      request: async (name: string, input?: unknown) => {
        getCalls.push({ name, input })
        if (name === 'board.setDataSource') return { ok: true, source: 'local' }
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

  const find = (cls: string): MiniElement => {
    const el = root.findAll((node) => node.className.split(/\s+/).includes(cls))[0]
    assert.ok(el, `${cls} renders`)
    return el!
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
    getCalls,
    searchInput: () => find('ghb-search-input'),
    searchClear: () => find('ghb-search-clear'),
    closedRange: () => find('ghb-closed-range'),
    issueRows: () =>
      root.findAll((node) => node.className.split(/\s+/).includes('ghb-issue-row') && node.dataset.issue !== undefined),
    prRows: () =>
      root.findAll((node) => node.className.split(/\s+/).includes('ghb-pr-row') && node.dataset.pr !== undefined),
    boardGetCount: () => getCalls.filter((call) => call.name === 'board.get').length,
    lastBoardGetInput: () => {
      const calls = getCalls.filter((call) => call.name === 'board.get')
      return (calls[calls.length - 1]?.input ?? null) as Record<string, unknown> | null
    }
  }
}

const issueNumbers = (harness: BoardHarness): number[] =>
  harness.issueRows().map((row) => Number(row.dataset.issue)).sort((a, b) => a - b)

const closedRangeButtons = (harness: BoardHarness): MiniElement[] =>
  harness
    .closedRange()
    .children.filter((child): child is MiniElement => child instanceof MiniElement && child.tagName === 'button')

const activeClosedRange = (harness: BoardHarness): string =>
  closedRangeButtons(harness).find((btn) => btn.getAttribute('aria-pressed') === 'true')?.dataset.value ?? ''

const clickClosedRange = (harness: BoardHarness, value: ClosedRange): void => {
  const btn = closedRangeButtons(harness).find((node) => node.dataset.value === value)
  assert.ok(btn, `expected closed range button ${value}`)
  btn!.dispatchEvent({ type: 'click' })
}

test('board header renders quick search and the five closed-range segmented buttons', async () => {
  const harness = mountTestBoard()
  await sleep(80)
  harness.emitWorkspace('wA')
  await sleep(80)

  const input = harness.searchInput()
  assert.ok(input.title !== undefined)
  assert.equal(harness.searchClear().hidden, true)

  const buttons = closedRangeButtons(harness)
  assert.deepEqual(
    buttons.map((btn) => btn.dataset.value),
    CLOSED_RANGE_OPTIONS.map((opt) => opt.value)
  )
  assert.deepEqual(
    buttons.map((btn) => btn.textContent),
    ['仅开', '3天', '7天', '30天', '全']
  )
  assert.equal(activeClosedRange(harness), 'open')
})

test('typing in quick search filters rows locally without new board.get', async () => {
  const harness = mountTestBoard()
  await sleep(80)
  harness.emitWorkspace('wA')
  await sleep(80)
  assert.deepEqual(issueNumbers(harness), [7, 10])

  const before = harness.boardGetCount()
  const input = harness.searchInput()
  input.value = 'login'
  input.dispatchEvent({ type: 'input' })
  assert.deepEqual(issueNumbers(harness), [7])
  assert.equal(harness.boardGetCount(), before)
  assert.equal(harness.searchClear().hidden, false)

  // 编号搜索只命中一个。
  input.value = '#10'
  input.dispatchEvent({ type: 'input' })
  assert.deepEqual(issueNumbers(harness), [10])
  assert.equal(harness.boardGetCount(), before)

  // 清空恢复完整列表，依然不请求远端。
  harness.searchClear().dispatchEvent({ type: 'click' })
  assert.deepEqual(issueNumbers(harness), [7, 10])
  assert.equal(harness.boardGetCount(), before)
})

test('quick search shows a clear empty state and its button resets the filters', async () => {
  const harness = mountTestBoard()
  await sleep(80)
  harness.emitWorkspace('wA')
  await sleep(80)

  const input = harness.searchInput()
  input.value = 'no-such-thing'
  input.dispatchEvent({ type: 'input' })
  assert.deepEqual(issueNumbers(harness), [])

  const empty = harness.root.findAll((node) => node.className.split(/\s+/).includes('ghb-filter-empty'))
  assert.equal(empty.length, 1)
  assert.ok(empty[0]!.textContent.includes('no-such-thing'))

  const clear = harness.root.findAll((node) => node.className.split(/\s+/).includes('ghb-filter-empty-clear'))[0]
  assert.ok(clear)
  clear!.dispatchEvent({ type: 'click' })
  await sleep(80)
  assert.deepEqual(issueNumbers(harness), [7, 10])
})

test('closed-range selector fetches closed items and filters them by recency', async () => {
  const harness = mountTestBoard()
  await sleep(80)
  harness.emitWorkspace('wA')
  await sleep(80)
  assert.equal(harness.lastBoardGetInput()?.includeClosed, false)

  clickClosedRange(harness, '7d')
  await sleep(80)
  assert.equal(harness.lastBoardGetInput()?.includeClosed, true)
  // 近 7 天：#21 留下，45 天前的 #22 仍隐藏。
  assert.deepEqual(issueNumbers(harness), [7, 10, 21])

  clickClosedRange(harness, 'all')
  await sleep(80)
  assert.deepEqual(issueNumbers(harness), [7, 10, 21, 22])

  // 已关闭行在视觉上与开放行区分。
  const closed = harness.issueRows().filter((row) => row.dataset.state === 'closed')
  assert.deepEqual(
    closed.map((row) => Number(row.dataset.issue)).sort((a, b) => a - b),
    [21, 22]
  )
  const open = harness.issueRows().filter((row) => row.dataset.state !== 'closed')
  assert.deepEqual(
    open.map((row) => Number(row.dataset.issue)).sort((a, b) => a - b),
    [7, 10]
  )

  clickClosedRange(harness, 'open')
  await sleep(80)
  assert.deepEqual(issueNumbers(harness), [7, 10])
})

test('quick search filters the PR view locally', async () => {
  const harness = mountTestBoard()
  await sleep(80)
  harness.emitWorkspace('wA')
  await sleep(80)

  // 切到 PR 视图的树布局。
  const prBtn = harness.root
    .findAll((node) => node.className.split(/\s+/).includes('ghb-seg-btn'))
    .find((node) => node.dataset.value === 'pr')
  assert.ok(prBtn)
  prBtn!.dispatchEvent({ type: 'click' })
  const treeBtn = harness.root
    .findAll((node) => node.className.split(/\s+/).includes('ghb-seg-btn'))
    .find((node) => node.dataset.value === 'tree')
  assert.ok(treeBtn)
  treeBtn!.dispatchEvent({ type: 'click' })
  assert.deepEqual(
    harness.prRows().map((row) => Number(row.dataset.pr)).sort((a, b) => a - b),
    [5]
  )

  const before = harness.boardGetCount()
  const input = harness.searchInput()
  input.value = 'login'
  input.dispatchEvent({ type: 'input' })
  assert.deepEqual(
    harness.prRows().map((row) => Number(row.dataset.pr)),
    [5]
  )
  input.value = '#5'
  input.dispatchEvent({ type: 'input' })
  assert.deepEqual(
    harness.prRows().map((row) => Number(row.dataset.pr)),
    [5]
  )
  input.value = 'cleanup'
  input.dispatchEvent({ type: 'input' })
  // #6 已合并，在「仅开放」下被范围筛掉：PR 视图同样显示无匹配提示。
  assert.deepEqual(harness.prRows().map((row) => Number(row.dataset.pr)), [])
  assert.equal(harness.boardGetCount(), before)
  const empty = harness.root.findAll((node) => node.className.split(/\s+/).includes('ghb-filter-empty'))
  assert.equal(empty.length, 1)
})

test('search and closed range are isolated per workspace and restored on return', async () => {
  const harness = mountTestBoard()
  await sleep(80)
  harness.emitWorkspace('wA')
  await sleep(80)

  // 在 A 设置搜索词与已关闭范围。
  const input = harness.searchInput()
  input.value = 'session'
  input.dispatchEvent({ type: 'input' })
  assert.deepEqual(issueNumbers(harness), [10])
  clickClosedRange(harness, 'all')
  await sleep(80)

  // 切到 B：搜索与范围都回到默认，互不串用。
  harness.setActiveWorkspace('wB')
  harness.emitWorkspace('wB')
  await sleep(80)
  assert.equal(harness.searchInput().value, '')
  assert.equal(activeClosedRange(harness), 'open')
  assert.deepEqual(issueNumbers(harness), [31, 32])

  // 切回 A：搜索词与范围自动还原。
  harness.setActiveWorkspace('wA')
  harness.emitWorkspace('wA')
  await sleep(80)
  assert.equal(harness.searchInput().value, 'session')
  assert.equal(activeClosedRange(harness), 'all')
  assert.deepEqual(issueNumbers(harness), [10])
})
