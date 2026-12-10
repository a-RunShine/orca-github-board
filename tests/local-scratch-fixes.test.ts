import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import * as main from '../src/worker/main.ts'
import { STYLES } from '../src/ui/styles.ts'
import { buildIssueGraph, type IssueGroupMeta, type StandardIssueInput } from '../src/worker/issue-graph.ts'
import { filterBoardByFeature } from '../src/ui/feature-filter.ts'
import { readLocalBoard } from '../src/worker/local.ts'
import { placeholderModel, type BoardModel } from '../src/worker/model.ts'
import { renderIssueView } from '../src/ui/issues.ts'
import { renderWaveView } from '../src/ui/waves.ts'

test('STYLES hides .ghb-seg[hidden] and avoids undefined --ghb-fg', () => {
  assert.match(STYLES, /\.ghb-seg\[hidden\]\s*\{[^}]*display:\s*none/)
  assert.doesNotMatch(STYLES, /var\(--ghb-fg\)/)
})

function stdIssue(
  number: number,
  overrides: Partial<StandardIssueInput> = {}
): StandardIssueInput {
  return {
    kind: 'issue',
    number,
    title: `Issue ${number}`,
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
    updatedAt: '2026-12-01T10:00:00Z',
    ...overrides
  }
}

// --- Minimal DOM test harness ---
class MiniNode {
  parentNode: MiniNode | null = null
  _text = ''
  get textContent(): string {
    return this._text
  }
}

class MiniClassList {
  private set = new Set<string>()
  constructor(private el: MiniElement) {}
  add(...tokens: string[]): void {
    for (const t of tokens) if (t) this.set.add(t)
    this.el._syncClass([...this.set].join(' '))
  }
  remove(...tokens: string[]): void {
    for (const t of tokens) this.set.delete(t)
    this.el._syncClass([...this.set].join(' '))
  }
  toggle(token: string, force?: boolean): boolean {
    const next = force ?? !this.set.has(token)
    if (next) this.set.add(token)
    else this.set.delete(token)
    this.el._syncClass([...this.set].join(' '))
    return next
  }
  contains(token: string): boolean {
    return this.set.has(token)
  }
  setFromString(value: string): void {
    this.set = new Set(value.split(/\s+/).filter(Boolean))
  }
}

class MiniElement extends MiniNode {
  tagName: string
  _className = ''
  classList: MiniClassList
  children: MiniNode[] = []
  dataset: Record<string, string> = {}
  attributes = new Map<string, string>()
  style: Record<string, unknown> = { setProperty() {} }
  hidden = false
  isConnected = true
  clientWidth = 1000
  title = ''
  tabIndex = -1
  type = ''

  constructor(tagName: string) {
    super()
    this.tagName = tagName.toLowerCase()
    this.classList = new MiniClassList(this)
  }
  _syncClass(v: string): void {
    this._className = v
  }
  get className(): string {
    return this._className
  }
  set className(v: string) {
    this._className = v
    this.classList.setFromString(v)
  }
  get childElementCount(): number {
    return this.children.filter((c) => c instanceof MiniElement).length
  }
  get textContent(): string {
    if (this.children.length === 0) return this._text
    return this.children.map((c) => c.textContent).join('')
  }
  set textContent(v: string) {
    this.children = []
    this._text = String(v)
  }
  setAttribute(name: string, value: string): void {
    this.attributes.set(name, String(value))
    if (name === 'class') this.className = String(value)
    if (name === 'title') this.title = String(value)
  }
  getAttribute(name: string): string | null {
    if (name === 'class') return this._className
    if (name === 'title') return this.title
    return this.attributes.get(name) ?? null
  }
  append(...nodes: (MiniNode | string)[]): void {
    for (const node of nodes) {
      const child = typeof node === 'string' ? Object.assign(new MiniNode(), { _text: node }) : node
      child.parentNode = this
      this.children.push(child)
    }
  }
  replaceChildren(...nodes: (MiniNode | string)[]): void {
    this.children = []
    this._text = ''
    this.append(...nodes)
  }
  private listeners = new Map<string, ((event: unknown) => void)[]>()
  addEventListener(type: string, fn: (event: unknown) => void): void {
    const list = this.listeners.get(type) ?? []
    list.push(fn)
    this.listeners.set(type, list)
  }
  removeEventListener(): void {}
  dispatchEvent(event: unknown): void {
    for (const fn of this.listeners.get((event as { type?: string }).type ?? '') ?? []) fn(event)
  }
  querySelector(): MiniElement | null {
    return null
  }
  querySelectorAll(): MiniElement[] {
    return []
  }
  findByClass(cls: string): MiniElement[] {
    const out: MiniElement[] = []
    const walk = (el: MiniElement): void => {
      if (el.classList.contains(cls)) out.push(el)
      for (const child of el.children) {
        if (child instanceof MiniElement) walk(child)
      }
    }
    walk(this)
    return out
  }
}

function installMiniUiEnv() {
  const externalUrls: string[] = []
  ;(globalThis as Record<string, unknown>).document = {
    body: new MiniElement('body'),
    createElement: (tag: string) => new MiniElement(tag),
    createElementNS: (_ns: string, tag: string) => new MiniElement(tag)
  }
  ;(globalThis as Record<string, unknown>).orca = {
    panels: { request: async () => ({ ok: true }) },
    shell: {
      openExternal: async (url: string) => {
        externalUrls.push(url)
      }
    }
  }
  return { externalUrls }
}

test('buildIssueGraph tracks per-group hiddenCount and filterBoardByFeature uses it', () => {
  const groups = new Map<string, IssueGroupMeta>([
    ['feature:auth', { key: 'feature:auth', title: 'auth', kind: 'epic', order: 0, docPath: '.scratch/auth/spec.md', docLabel: 'spec.md' }],
    ['feature:done', { key: 'feature:done', title: 'done', kind: 'epic', order: 1 }]
  ])
  const graph = buildIssueGraph({
    issues: [
      stdIssue(1, { groupKey: 'feature:auth', state: 'open' }),
      stdIssue(2, { groupKey: 'feature:auth', state: 'closed', workState: 'closed' }),
      stdIssue(3, { groupKey: 'feature:done', state: 'closed', workState: 'closed' }),
      stdIssue(4, { groupKey: 'feature:done', state: 'closed', workState: 'closed' })
    ],
    includeClosed: false,
    groups
  })

  assert.equal(graph.issueGroups[0].hiddenCount, 1)
  assert.equal(graph.issueGroups[1].hiddenCount, 2)

  const model: BoardModel = {
    ...placeholderModel({ owner: 'local', name: 'repo', url: '' }, false, 'local'),
    ...graph,
    empty: false
  }
  const filteredDone = filterBoardByFeature(model, 'feature:done')
  assert.equal(filteredDone.counts.hiddenIssues, 2)
  assert.equal(filteredDone.empty, false)
})

test('renderIssueView avoids duplicate emptyState when groups exist and distinguishes hidden-closed vs empty groups', () => {
  installMiniUiEnv()
  const model: BoardModel = {
    ...placeholderModel({ owner: 'local', name: 'repo', url: '' }, false, 'local'),
    issueGroups: [
      { key: 'feature:empty-doc', title: 'empty-doc', kind: 'epic', issueNumbers: [], docPath: '.scratch/empty-doc/spec.md', docLabel: 'spec.md' },
      { key: 'feature:all-closed', title: 'all-closed', kind: 'epic', issueNumbers: [], hiddenCount: 2 }
    ],
    counts: { openIssues: 0, openPrs: 0, hiddenIssues: 2, hiddenPrs: 0 },
    empty: false
  }

  const root = renderIssueView(
    model,
    { showLines: false, pinnedIssue: null, showRail: false },
    { hover: () => {}, focus: () => {} }
  ) as unknown as MiniElement

  assert.equal(root.findByClass('ghb-issue-empty').length, 0)
  const groupEmpties = root.findByClass('ghb-group-empty')
  assert.equal(groupEmpties.length, 2)
  assert.equal(groupEmpties[0].textContent, '暂无本地议题')
  assert.equal(
    groupEmpties[1].textContent,
    '该目录下有 2 个已关闭的 issue 被隐藏；打开「显示已关闭」可以查看。'
  )
})

test('renderWaveView renders empty spec.md and all-closed local groups instead of falling through to empty message', () => {
  installMiniUiEnv()
  const model: BoardModel = {
    ...placeholderModel({ owner: 'local', name: 'repo', url: '' }, false, 'local'),
    issueGroups: [
      { key: 'feature:empty-doc', title: 'empty-doc', kind: 'epic', issueNumbers: [], docPath: '.scratch/empty-doc/spec.md', docLabel: 'spec.md' },
      { key: 'feature:all-closed', title: 'all-closed', kind: 'epic', issueNumbers: [], hiddenCount: 3 }
    ],
    issueWaveGroups: [],
    counts: { openIssues: 0, openPrs: 0, hiddenIssues: 3, hiddenPrs: 0 },
    empty: false
  }

  const root = renderWaveView(model, {
    surface: 'editor',
    showClosed: false
  }) as unknown as MiniElement

  assert.equal(root.findByClass('ghb-issue-empty').length, 0)
  const waveGroups = root.findByClass('ghb-wave-group')
  assert.equal(waveGroups.length, 2)
  assert.equal(waveGroups[0].findByClass('ghb-group-doc-btn').length, 1)
  const groupEmpties = root.findByClass('ghb-group-empty')
  assert.equal(groupEmpties[0].textContent, '暂无本地议题')
  assert.equal(
    groupEmpties[1].textContent,
    '该目录下有 3 个已关闭的 issue 被隐藏；打开「显示已关闭」可以查看。'
  )
})

const tempDirs: string[] = []
afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true })
  }
})

test('readLocalBoard excludes closed blockers when includeClosed is false and keeps them when true', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ghb-local-blockers-'))
  tempDirs.push(dir)
  const issuesDir = join(dir, '.scratch', 'auth', 'issues')
  mkdirSync(issuesDir, { recursive: true })
  writeFileSync(join(issuesDir, '01-setup.md'), '# 01: Setup\n\nStatus: resolved\n')
  writeFileSync(
    join(issuesDir, '02-login.md'),
    '# 02: Login\n\nStatus: open\nBlocked by: #01\n'
  )

  const openOnly = await readLocalBoard({
    workspacePath: dir,
    workspaceName: 'app',
    includeClosed: false
  })
  assert.equal(openOnly.issues.length, 1)
  assert.deepEqual(openOnly.issues[0].blockedBy, [])
  assert.deepEqual(openOnly.issues[0].blocking, [])

  const withClosed = await readLocalBoard({
    workspacePath: dir,
    workspaceName: 'app',
    includeClosed: true
  })
  assert.equal(withClosed.issues.length, 2)
  assert.deepEqual(withClosed.issues[0].blocking, [2])
  assert.deepEqual(withClosed.issues[1].blockedBy, [1])
})

test('renderIssueView never calls openExternal in local mode when relation chip target is missing', () => {
  const { externalUrls } = installMiniUiEnv()
  const model: BoardModel = {
    ...placeholderModel({ owner: 'local', name: 'repo', url: '' }, false, 'local'),
    issues: [
      stdIssue(2, {
        displayId: '#02',
        localPath: '.scratch/auth/issues/02-login.md',
        blockedBy: [99]
      })
    ],
    issueGroups: [{ key: 'feature:auth', title: 'auth', kind: 'epic', issueNumbers: [2] }],
    counts: { openIssues: 1, openPrs: 0, hiddenIssues: 0, hiddenPrs: 0 },
    empty: false
  }

  const root = renderIssueView(
    model,
    { showLines: false, pinnedIssue: null, showRail: false },
    { hover: () => {}, focus: () => {} }
  ) as unknown as MiniElement

  const chip = root.findByClass('ghb-rel-in')[0]
  chip.dispatchEvent({ type: 'click', stopPropagation() {} })
  assert.deepEqual(externalUrls, [])
})

test('editor watcher on local workspace A survives panel switching to GitHub workspace B', async () => {
  const wsA = mkdtempSync(join(tmpdir(), 'ghb-ws-a-'))
  const wsB = mkdtempSync(join(tmpdir(), 'ghb-ws-b-'))
  tempDirs.push(wsA, wsB)

  const issueA = join(wsA, '.scratch', 'auth', 'issues', '01-login.md')
  mkdirSync(join(wsA, '.scratch', 'auth', 'issues'), { recursive: true })
  writeFileSync(issueA, '# 01: Login\n\nStatus: open\n')

  execFileSync('git', ['init', '-q'], { cwd: wsB })
  execFileSync('git', ['remote', 'add', 'origin', 'https://github.com/acme/b.git'], { cwd: wsB })

  let activeWorkspaceId = 'ws-b'
  const host = mockHost({ settings: {} })
  host.respond('workspace.readContext', () => ({
    workspaceId: activeWorkspaceId,
    branch: 'main',
    displayName: activeWorkspaceId,
    terminals: []
  }))
  host.respond('workspace.list', () => ({
    workspaces: [
      { id: 'ws-a', kind: 'folder', name: 'app-a', path: wsA, branch: null, hostId: 'local' },
      { id: 'ws-b', kind: 'worktree', name: 'app-b', path: wsB, branch: 'main', hostId: 'local' }
    ],
    truncated: false
  }))

  const worker = await mountWorker(main, { host })
  try {
    // Editor tab loads local workspace A
    const editorRes = await worker.request('board.get', {
      workspaceId: 'ws-a',
      surface: 'editor'
    })
    assert.equal(editorRes.ok, true)

    // Panel loads GitHub workspace B (no token -> no_token error, or switches source to github)
    activeWorkspaceId = 'ws-b'
    await worker.request('board.get', { surface: 'panel' })
    await worker.request('board.setDataSource', { source: 'github', surface: 'panel' })

    // Editing A's .scratch must still emit board.refresh because editor tab holds A
    writeFileSync(issueA, '# 01: Login\n\nStatus: claimed\n')
    await new Promise((resolve) => setTimeout(resolve, 450))
    assert.equal(worker.posts.filter((p) => p.event === 'board.refresh').length, 1)
  } finally {
    await worker.request('board.get', { workspaceId: 'ws-a', surface: 'editor', demo: true })
    await worker.request('board.get', { surface: 'panel', demo: true })
  }
})
