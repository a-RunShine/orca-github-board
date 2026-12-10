import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from '../src/worker/main.ts'
import type { BoardModel, IssueNode } from '../src/worker/model.ts'
import { renderIssueFocus, createIssueFocusState } from '../src/ui/issue-focus.ts'
import { renderIssueView } from '../src/ui/issues.ts'
import { renderWaveView } from '../src/ui/waves.ts'

test('board.openFile opens a safe workspace-relative path via editor.open', async () => {
  const host = mockHost()
  host.respond('workspace.readContext', {
    workspaceId: 'w1',
    branch: 'main',
    displayName: 'app',
    terminals: []
  })
  host.respond('workspace.list', {
    workspaces: [
      { id: 'w1', kind: 'folder', name: 'app', path: '/tmp/app', branch: null, hostId: 'local' },
      { id: 'w2', kind: 'folder', name: 'other', path: '/tmp/other', branch: null, hostId: 'local' }
    ],
    truncated: false
  })
  host.respond('editor.open', { opened: true })

  const worker = await mountWorker(main, { host })

  const res1 = await worker.request('board.openFile', {
    path: '.scratch/auth/issues/01-login.md'
  })
  assert.deepEqual(res1, { ok: true })

  const res2 = await worker.request('board.openFile', {
    path: '.scratch/billing/spec.md',
    workspaceId: 'w2'
  })
  assert.deepEqual(res2, { ok: true })
  assert.deepEqual(host.callsOf('editor.open'), [
    { workspaceId: 'w1', path: '.scratch/auth/issues/01-login.md' },
    { workspaceId: 'w2', path: '.scratch/billing/spec.md' }
  ])
})

test('board.openFile rejects unsafe paths outside workspace without calling editor.open', async () => {
  const host = mockHost()
  host.respond('workspace.readContext', {
    workspaceId: 'w1',
    branch: 'main',
    displayName: 'app',
    terminals: []
  })
  host.respond('workspace.list', {
    workspaces: [
      { id: 'w1', kind: 'folder', name: 'app', path: '/tmp/app', branch: null, hostId: 'local' }
    ],
    truncated: false
  })
  host.respond('editor.open', { opened: true })

  const worker = await mountWorker(main, { host })

  for (const badPath of [
    '../secret.md',
    '.scratch/../../etc/passwd',
    '/etc/passwd',
    '\\windows\\system32',
    '',
    '   ',
    '.scratch/a\0b.md'
  ]) {
    const res = await worker.request('board.openFile', { path: badPath })
    assert.equal(res.ok, false, `expected ${JSON.stringify(badPath)} to be rejected`)
  }
  assert.equal(host.callsOf('editor.open').length, 0)
})

// --- Minimal DOM & Orca UI test harness ---

type FakeListener = (event: FakeEvent) => void

class FakeEvent {
  type: string
  key: string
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
  toggle(token: string, force?: boolean): boolean {
    const next = force ?? !this.set.has(token)
    if (next) this.set.add(token)
    else this.set.delete(token)
    this.sync()
    return next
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
  tabIndex = 0
  disabled = false
  hidden = false
  isConnected = true
  clientWidth = 1000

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
  querySelectorAll(selector: string): FakeElement[] {
    const classMatch = selector.match(/\.([a-zA-Z0-9_-]+)/)
    const attrMatch = selector.match(/\[([a-zA-Z0-9_-]+)\]/)
    return this.findAll((el) => {
      if (classMatch && !el.classList.contains(classMatch[1])) return false
      if (attrMatch) {
        const key = attrMatch[1]
        if (key.startsWith('data-')) {
          const dsKey = key.slice(5).replace(/-([a-z])/g, (_, c) => c.toUpperCase())
          return el.dataset[dsKey] !== undefined
        }
        return el.attributes.has(key)
      }
      return true
    })
  }
}

const restores: (() => void)[] = []

function installUiEnv(): {
  panelRequests: { method: string; input: unknown }[]
  externalUrls: string[]
} {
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

function localIssue(
  number: number,
  displayId: string,
  title: string,
  localPath: string,
  extra: Partial<IssueNode> = {}
): IssueNode {
  return {
    kind: 'issue',
    number,
    displayId,
    localPath,
    title,
    url: '',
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

function localModel(): BoardModel {
  const i1 = localIssue(1, '#01', 'Login flow', '.scratch/auth/issues/01-login.md', {
    blocking: [2],
    subIssueProgress: { done: 2, total: 4 },
    updatedAt: '2026-12-10T10:00:00Z'
  })
  const i2 = localIssue(2, '#02', 'Session store', '.scratch/auth/issues/02-session.md', {
    blockedBy: [1],
    workState: 'in_progress',
    updatedAt: '2026-12-10T11:00:00Z'
  })
  const i3 = localIssue(3, '#01', 'Billing setup', '.scratch/billing/issues/01-pay.md', {
    updatedAt: '2026-12-10T09:00:00Z'
  })
  return {
    source: 'local',
    repo: { owner: 'local', name: 'my-app', url: '' },
    fetchedAt: '2026-12-10T12:00:00Z',
    stale: false,
    issues: [i1, i2, i3],
    prs: [],
    issueGroups: [
      {
        key: 'feature:auth',
        title: 'auth',
        kind: 'epic',
        issueNumbers: [1, 2],
        docPath: '.scratch/auth/spec.md',
        docLabel: 'spec.md'
      },
      {
        key: 'feature:billing',
        title: 'billing',
        kind: 'epic',
        issueNumbers: [3]
      },
      {
        key: 'feature:empty-map',
        title: 'empty-map',
        kind: 'epic',
        issueNumbers: [],
        docPath: '.scratch/empty-map/map.md',
        docLabel: 'map.md'
      }
    ],
    issueWaveGroups: [
      {
        key: 'feature:auth',
        title: 'auth',
        kind: 'epic',
        docPath: '.scratch/auth/spec.md',
        docLabel: 'spec.md',
        waves: [
          { index: 1, issueNumbers: [1] },
          { index: 2, issueNumbers: [2] }
        ]
      }
    ],
    prGroups: [],
    edges: [{ from: 1, to: 2, kind: 'blocks', strength: 'hard' }],
    issueFocus: {
      '1': { focus: 1, upstream: [], downstream: [2], tail: [] },
      '2': { focus: 2, upstream: [1], downstream: [], tail: [] },
      '3': { focus: 3, upstream: [], downstream: [], tail: [] }
    },
    prFocus: {},
    counts: { openIssues: 3, openPrs: 0, hiddenIssues: 0, hiddenPrs: 0 },
    empty: false,
    demo: false
  }
}

test('tree view opens local issue via board.openFile, renders doc buttons, empty group, displayId, and hides 未分配', () => {
  const { panelRequests, externalUrls } = installUiEnv()
  const model = localModel()
  const root = renderIssueView(model, {
    surface: 'editor',
    showClosed: false,
    lines: true
  }) as unknown as FakeElement

  // Rows use displayId, localPath tooltip, and omit 未分配
  const rows = root.findByClass('ghb-issue-row')
  assert.equal(rows.length, 3)
  assert.equal(rows[0].title, '.scratch/auth/issues/01-login.md')
  assert.equal(rows[0].findByClass('ghb-issue-number')[0].textContent, '#01')
  assert.equal(rows[0].findByClass('ghb-issue-people').length, 0)
  assert.equal(rows[0].findByClass('ghb-issue-progress')[0].textContent, '验收 2/4')

  // Relation chip uses displayId (#02 / #01), not internal number #3
  assert.equal(rows[0].findByClass('ghb-rel-out')[0].textContent, '阻塞 #02')
  assert.equal(rows[1].findByClass('ghb-rel-in')[0].textContent, '被 #01 阻塞')

  // Pin aria-label uses displayId
  const pin = rows[0].findByClass('ghb-pin-btn')[0]
  assert.equal(pin.getAttribute('aria-label'), '钉住 #01 的关系线')

  // Click and Enter/Space open localPath via board.openFile without calling openExternal
  rows[0].dispatchEvent(new FakeEvent('click'))
  rows[1].dispatchEvent(new FakeEvent('keydown', { key: 'Enter' }))
  rows[2].dispatchEvent(new FakeEvent('keydown', { key: ' ' }))
  assert.equal(externalUrls.length, 0)
  assert.deepEqual(panelRequests, [
    { method: 'board.openFile', input: { path: '.scratch/auth/issues/01-login.md' } },
    { method: 'board.openFile', input: { path: '.scratch/auth/issues/02-session.md' } },
    { method: 'board.openFile', input: { path: '.scratch/billing/issues/01-pay.md' } }
  ])

  // Group doc buttons open spec.md / map.md and stop propagation
  const docBtns = root.findByClass('ghb-group-doc-btn')
  assert.deepEqual(
    docBtns.map((b) => b.textContent),
    ['打开 spec.md', '打开 map.md']
  )
  const clickEv = new FakeEvent('click')
  docBtns[1].dispatchEvent(clickEv)
  assert.equal(clickEv.propagationStopped, true)
  assert.deepEqual(panelRequests[3], {
    method: 'board.openFile',
    input: { path: '.scratch/empty-map/map.md' }
  })

  // Empty feature directory shows 暂无本地议题
  const empties = root.findByClass('ghb-group-empty')
  assert.equal(empties.length, 1)
  assert.equal(empties[0].textContent, '暂无本地议题')
})

test('wave view opens local issue via board.openFile, renders doc button, displayId, progress, and hides 未分配', () => {
  const { panelRequests, externalUrls } = installUiEnv()
  const model = localModel()
  const root = renderWaveView(model, {
    surface: 'editor',
    showClosed: false
  }) as unknown as FakeElement

  const docBtns = root.findByClass('ghb-group-doc-btn')
  assert.equal(docBtns.length, 2)
  assert.equal(docBtns[0].textContent, '打开 spec.md')
  assert.equal(docBtns[1].textContent, '打开 map.md')
  docBtns[0].dispatchEvent(new FakeEvent('click'))

  const rows = root.findByClass('ghb-wave-row')
  assert.equal(rows.length, 2)
  assert.equal(rows[0].title, '.scratch/auth/issues/01-login.md')
  assert.equal(rows[0].findByClass('ghb-issue-number')[0].textContent, '#01')
  assert.equal(rows[0].findByClass('ghb-issue-people').length, 0)
  assert.equal(rows[0].findByClass('ghb-issue-progress')[0].textContent, '验收 2/4')

  rows[0].dispatchEvent(new FakeEvent('keydown', { key: 'Enter' }))
  assert.equal(externalUrls.length, 0)
  assert.deepEqual(panelRequests, [
    { method: 'board.openFile', input: { path: '.scratch/auth/spec.md' } },
    { method: 'board.openFile', input: { path: '.scratch/auth/issues/01-login.md' } }
  ])
})

test('focus view adapts displayId, breadcrumbs, 打开文件 button, hides empty tailStrip and 未分配', () => {
  const { panelRequests, externalUrls } = installUiEnv()
  const model = localModel()
  const state = createIssueFocusState(model, 2)
  const root = renderIssueFocus(model, state, {
    surface: 'editor',
    showClosed: false
  }) as unknown as FakeElement

  // Empty tailStrip is hidden in local mode when prs is empty
  assert.equal(root.findByClass('ghb-focus-tail').length, 0)

  // Breadcrumb includes feature context when multiple groups exist
  const crumbs = root.findByClass('ghb-crumb')
  assert.equal(crumbs.length, 1)
  assert.equal(crumbs[0].textContent, '#02 (auth)')

  // Center card and upstream card use displayId, 打开文件, 验收 progress, and omit 未分配
  const centerCard = root.findByClass('ghb-focus-card')[0]
  assert.equal(centerCard.findByClass('ghb-focus-num')[0].textContent, '#02')
  assert.equal(centerCard.findByClass('ghb-focus-people').length, 0)

  const openBtns = root.findByClass('ghb-focus-open')
  assert.equal(openBtns.length, 2)
  for (const btn of openBtns) assert.equal(btn.textContent, '打开文件')

  openBtns[1].dispatchEvent(new FakeEvent('click'))
  assert.equal(externalUrls.length, 0)
  assert.deepEqual(panelRequests, [
    { method: 'board.openFile', input: { path: '.scratch/auth/issues/02-session.md' } }
  ])

  // Upstream card (#01) shows 验收 2/4 when focused
  const upstreamCard = root.findByClass('ghb-focus-node')[0]
  assert.equal(upstreamCard.findByClass('ghb-focus-num')[0].textContent, '#01')
  upstreamCard.dispatchEvent(new FakeEvent('click'))
  const updatedCenter = root.findByClass('ghb-focus-card')[0]
  assert.equal(updatedCenter.findByClass('ghb-focus-progress')[0].textContent, '验收 2/4')
})

test('tree, wave, and focus views forward model.workspaceId to board.openFile', () => {
  const { panelRequests } = installUiEnv()
  const model = { ...localModel(), workspaceId: 'ws-a' }

  const treeRoot = renderIssueView(
    model,
    { showLines: false, pinnedIssue: null, showRail: false },
    { hover: () => {}, focus: () => {} }
  ) as unknown as FakeElement
  treeRoot.findByClass('ghb-group-doc-btn')[0].dispatchEvent(new FakeEvent('click'))
  treeRoot.findByClass('ghb-issue-row')[0].dispatchEvent(new FakeEvent('click'))

  const waveRoot = renderWaveView(model, {
    surface: 'editor',
    showClosed: false
  }) as unknown as FakeElement
  waveRoot.findByClass('ghb-group-doc-btn')[0].dispatchEvent(new FakeEvent('click'))
  waveRoot.findByClass('ghb-wave-row')[0].dispatchEvent(new FakeEvent('click'))

  const focusRoot = renderIssueFocus(model, createIssueFocusState(model, 2), {
    surface: 'editor',
    showClosed: false
  }) as unknown as FakeElement
  focusRoot.findByClass('ghb-focus-open')[1].dispatchEvent(new FakeEvent('click'))

  assert.deepEqual(panelRequests, [
    { method: 'board.openFile', input: { path: '.scratch/auth/spec.md', workspaceId: 'ws-a' } },
    {
      method: 'board.openFile',
      input: { path: '.scratch/auth/issues/01-login.md', workspaceId: 'ws-a' }
    },
    { method: 'board.openFile', input: { path: '.scratch/auth/spec.md', workspaceId: 'ws-a' } },
    {
      method: 'board.openFile',
      input: { path: '.scratch/auth/issues/01-login.md', workspaceId: 'ws-a' }
    },
    {
      method: 'board.openFile',
      input: { path: '.scratch/auth/issues/02-session.md', workspaceId: 'ws-a' }
    }
  ])
})
