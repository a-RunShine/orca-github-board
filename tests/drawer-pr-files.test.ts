import { afterEach, assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from '../src/worker/main.ts'
import {
  fetchPrFilesPage,
  fetchPrInlineComments,
  type PrFileChange
} from '../src/worker/detail.ts'
import {
  collapseReasonOf,
  isLockfileName,
  parsePatch,
  PR_FILE_COLLAPSE_LINES,
  renderPrFilesSection
} from '../src/ui/pr-files.ts'

// --- Minimal DOM & Orca UI test harness (mirrors tests/pr-drawer.test.ts) ---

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
    panels: {
      request: async () => ({ ok: true })
    },
    plugin: {
      request: async () => ({ ok: true, files: [], hasMore: false })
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
  return { externalUrls }
}

afterEach(() => {
  for (const restore of restores.splice(0)) restore()
})

const flush = async (): Promise<void> => {
  await new Promise((resolve) => setTimeout(resolve, 10))
}

// --- Fixtures ---

const SMALL_PATCH = [
  '@@ -1,3 +1,4 @@',
  ' context',
  '-old',
  '+new',
  '+added',
  '\\ No newline at end of file'
].join('\n')

function smallFile(filename = 'src/auth.ts'): PrFileChange {
  return { filename, status: 'modified', additions: 2, deletions: 1, patch: SMALL_PATCH }
}

function bigFile(): PrFileChange {
  return {
    filename: 'src/huge.ts',
    status: 'modified',
    additions: PR_FILE_COLLAPSE_LINES + 100,
    deletions: 5,
    patch: '@@ -1 +1 @@\n-a\n+b'
  }
}

function binaryFile(): PrFileChange {
  return { filename: 'assets/logo.png', status: 'added', additions: 0, deletions: 0, patch: null }
}

function lockFile(): PrFileChange {
  return {
    filename: 'pnpm-lock.yaml',
    status: 'modified',
    additions: 10,
    deletions: 2,
    patch: '@@ -1 +1 @@\n-a\n+b'
  }
}

function inlineComment() {
  return {
    path: 'src/auth.ts',
    line: 42,
    originalLine: 40,
    side: 'RIGHT',
    body: '这里加个空行检查更好',
    author: 'carol',
    url: 'https://github.com/acme/demo/pull/21#discussion_r1',
    createdAt: '2026-12-10T11:20:00Z'
  }
}

function stubRestFetch(
  routes: (
    url: string,
    init?: RequestInit
  ) => { status?: number; body: unknown; link?: string }
): { urls: string[] } {
  const original = globalThis.fetch
  const urls: string[] = []
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    const href = String(url)
    urls.push(href)
    const result = routes(href, init)
    const headers: Record<string, string> = { 'content-type': 'application/json' }
    if (result.link) headers.link = result.link
    return new Response(JSON.stringify(result.body), {
      status: result.status ?? 200,
      headers
    })
  }) as typeof fetch
  restores.push(() => {
    globalThis.fetch = original
  })
  return { urls }
}

function filesBody(count: number, offset = 0): unknown[] {
  return Array.from({ length: count }, (_, i) => ({
    filename: `src/f${offset + i}.ts`,
    status: 'modified',
    additions: 3,
    deletions: 1,
    patch: '@@ -1,2 +1,2 @@\n-a\n+b'
  }))
}

// --- Worker: files pagination ---

test('fetchPrFilesPage maps REST fields and follows the Link next page', async () => {
  stubRestFetch((url) => {
    if (url.includes('/files') && url.includes('page=1')) {
      return {
        body: filesBody(30),
        link: '<https://api.github.com/repos/acme/demo/pulls/21/files?per_page=30&page=2>; rel="next"'
      }
    }
    return { body: filesBody(5, 30) }
  })
  const repo = { owner: 'acme', name: 'demo', url: 'https://github.com/acme/demo' }
  const first = await fetchPrFilesPage({ repo, token: 'token', number: 21, page: 1 }, {})
  assert.equal(first.ok, true)
  if (!first.ok) return
  assert.equal(first.page.files.length, 30)
  assert.equal(first.page.hasMore, true)
  assert.equal(first.page.files[0].filename, 'src/f0.ts')
  assert.equal(first.page.files[0].status, 'modified')
  assert.equal(first.page.files[0].additions, 3)
  assert.equal(first.page.files[0].deletions, 1)
  assert.ok((first.page.files[0].patch ?? '').includes('@@ -1,2 +1,2 @@'))

  const second = await fetchPrFilesPage({ repo, token: 'token', number: 21, page: 2 }, {})
  assert.equal(second.ok, true)
  if (!second.ok) return
  assert.equal(second.page.files.length, 5)
  assert.equal(second.page.hasMore, false)
  assert.equal(second.page.page, 2)
})

test('fetchPrFilesPage surfaces a 404 as a structured error', async () => {
  stubRestFetch(() => ({ status: 404, body: {} }))
  const result = await fetchPrFilesPage(
    {
      repo: { owner: 'acme', name: 'demo', url: 'https://github.com/acme/demo' },
      token: 'token',
      number: 999
    },
    {}
  )
  assert.equal(result.ok, false)
  if (result.ok) return
  assert.equal(result.error.code, 'repo_not_found')
})

// --- Worker: inline review comments assembly ---

test('fetchPrInlineComments assembles path, line, side and author', async () => {
  stubRestFetch(() => ({
    body: [
      {
        path: 'src/auth.ts',
        line: 42,
        original_line: 40,
        side: 'RIGHT',
        body: '这里加个空行检查更好',
        user: { login: 'carol' },
        html_url: 'https://github.com/acme/demo/pull/21#discussion_r1',
        created_at: '2026-12-10T11:20:00Z'
      },
      {
        path: 'src/auth.ts',
        line: null,
        original_line: 12,
        side: 'LEFT',
        body: '删掉的行也有问题',
        user: { login: 'dave' },
        html_url: 'https://github.com/acme/demo/pull/21#discussion_r2',
        created_at: '2026-12-10T11:25:00Z'
      }
    ]
  }))
  const result = await fetchPrInlineComments(
    {
      repo: { owner: 'acme', name: 'demo', url: 'https://github.com/acme/demo' },
      token: 'token',
      number: 21
    },
    {}
  )
  assert.equal(result.ok, true)
  if (!result.ok) return
  assert.equal(result.comments.length, 2)
  assert.deepEqual(
    result.comments.map((c) => [c.path, c.line, c.side, c.author]),
    [
      ['src/auth.ts', 42, 'RIGHT', 'carol'],
      ['src/auth.ts', null, 'LEFT', 'dave']
    ]
  )
  assert.equal(result.comments[1].originalLine, 12)
})

// --- Pure helpers: default collapse rules ---

test('oversize, binary and lockfiles collapse by default; small source files stay open', async () => {
  assert.ok((bigFile().additions + bigFile().deletions) > PR_FILE_COLLAPSE_LINES)
  assert.equal(collapseReasonOf(bigFile()), 'oversize')
  assert.equal(collapseReasonOf(binaryFile()), 'binary')
  assert.equal(collapseReasonOf(lockFile()), 'lockfile')
  assert.equal(collapseReasonOf(smallFile()), null)
  assert.equal(isLockfileName('pnpm-lock.yaml'), true)
  assert.equal(isLockfileName('sub/dir/yarn.lock'), true)
  assert.equal(isLockfileName('src/auth.ts'), false)
})

test('parsePatch numbers hunk lines and flags additions and deletions', async () => {
  const lines = parsePatch(SMALL_PATCH)
  assert.deepEqual(
    lines.map((l) => l.kind),
    ['hunk', 'context', 'del', 'add', 'add', 'noeol']
  )
  assert.deepEqual([lines[1].oldNo, lines[1].newNo], [1, 1])
  assert.deepEqual([lines[2].oldNo, lines[2].newNo], [2, null])
  assert.deepEqual([lines[3].oldNo, lines[3].newNo], [null, 2])
})

// --- UI: file list, diff, collapse, inline comments ---

test('drawer section renders numbered diffs and collapses oversize, binary and lockfiles', async () => {
  const { externalUrls } = installUiEnv()
  const section = renderPrFilesSection(
    {
      files: [smallFile(), bigFile(), binaryFile(), lockFile()],
      page: 1,
      hasMore: false,
      inlineComments: [inlineComment()],
      prUrl: 'https://github.com/acme/demo/pull/21'
    },
    { openExternal: (url) => externalUrls.push(url) }
  ) as unknown as FakeElement

  assert.ok(section.findByClass('ghb-drawer-section-title')[0].textContent.includes('改动文件（4）'))
  const cards = section.findByClass('ghb-file')
  assert.equal(cards.length, 4)
  // Stats and status badges render per file.
  assert.ok(cards[0].textContent.includes('+2 / -1'))
  assert.equal(section.findByClass('ghb-file-status')[0].dataset.status, 'modified')

  // The small file renders open with numbered, highlighted diff lines.
  assert.equal(cards[0].dataset.collapsed, 'false')
  assert.ok(cards[0].findByClass('ghb-diff-hunk').length >= 1)
  assert.equal(cards[0].findByClass('ghb-diff-add').length, 2)
  assert.equal(cards[0].findByClass('ghb-diff-del').length, 1)
  const oldNumbers = cards[0].findByClass('ghb-diff-old').map((el) => el.textContent)
  assert.ok(oldNumbers.includes('1') && oldNumbers.includes('2'))

  // Oversize, binary and lockfiles start collapsed with 展开 and a GitHub entry.
  for (const card of cards.slice(1)) {
    assert.equal(card.dataset.collapsed, 'true')
    assert.equal(card.findByClass('ghb-file-toggle')[0].textContent, '展开')
    assert.equal(card.findByClass('ghb-file-external')[0].textContent, '在 GitHub 查看完整 Diff')
  }

  // 展开 reveals the diff; the GitHub entry opens the PR files page.
  const bigToggle = cards[1].findByClass('ghb-file-toggle')[0]
  bigToggle.dispatchEvent(new FakeEvent('click'))
  assert.equal(cards[1].dataset.collapsed, 'false')
  assert.equal(bigToggle.textContent, '收起')

  cards[1].findByClass('ghb-file-external')[0].dispatchEvent(new FakeEvent('click'))
  assert.deepEqual(externalUrls, ['https://github.com/acme/demo/pull/21/files'])

  // The existing 行内评审评论 sits under its file with a filename + line badge.
  const inline = section.findByClass('ghb-inline-comment')
  assert.equal(inline.length, 1)
  assert.ok(inline[0].textContent.includes('这里加个空行检查更好'))
  assert.ok(inline[0].findByClass('ghb-inline-badge')[0].textContent.includes('src/auth.ts#L42'))
})

test('load more appends the next files page and hides once exhausted', async () => {
  installUiEnv()
  const section = renderPrFilesSection(
    {
      files: [smallFile('src/a.ts')],
      page: 1,
      hasMore: true,
      inlineComments: [],
      prUrl: 'https://github.com/acme/demo/pull/21'
    },
    {
      fetchMore: async (page: number) => {
        await flush()
        assert.equal(page, 2)
        return { ok: true, files: [smallFile('src/b.ts')], hasMore: false }
      },
      openExternal: () => {}
    }
  ) as unknown as FakeElement

  assert.ok(section.findByClass('ghb-drawer-section-title')[0].textContent.includes('还有更多'))
  section.findByClass('ghb-files-more')[0].dispatchEvent(new FakeEvent('click'))
  await flush()
  await flush()
  assert.equal(section.findByClass('ghb-file').length, 2)
  assert.ok(section.findByClass('ghb-drawer-section-title')[0].textContent.includes('改动文件（2）'))
  assert.equal(section.findByClass('ghb-files-more').length, 0)
})

// --- Worker protocol: getPrDetail carries files + inline comments; getPrFiles pages ---

function stubBoardFetch(): void {
  stubRestFetch((url, init) => {
    const body = init?.body ? (JSON.parse(String(init.body)) as { operationName?: string }) : null
    if (body?.operationName === 'BoardPrDetail') {
      return {
        body: {
          data: {
            repository: {
              pullRequest: {
                number: 21,
                title: 'Fix login',
                url: 'https://github.com/acme/demo/pull/21',
                state: 'OPEN',
                body: 'PR 正文',
                updatedAt: '2026-12-10T10:00:00Z',
                author: { login: 'alice' },
                assignees: { nodes: [] },
                labels: { nodes: [] },
                baseRefName: 'main',
                headRefName: 'fix-login',
                isDraft: false,
                merged: false,
                reviewDecision: null,
                comments: { nodes: [] },
                reviews: { nodes: [] }
              }
            }
          }
        }
      }
    }
    if (url.includes('/pulls/21/comments')) {
      return {
        body: [
          {
            path: 'src/auth.ts',
            line: 42,
            original_line: 40,
            side: 'RIGHT',
            body: '行内意见',
            user: { login: 'carol' },
            html_url: 'https://github.com/acme/demo/pull/21#discussion_r1',
            created_at: '2026-12-10T11:20:00Z'
          }
        ]
      }
    }
    if (url.includes('/pulls/21/files')) {
      const page = new URL(url).searchParams.get('page')
      if (page === '2') return { body: filesBody(5, 30) }
      return {
        body: filesBody(30),
        link: '<https://api.github.com/repos/acme/demo/pulls/21/files?per_page=30&page=2>; rel="next"'
      }
    }
    return { status: 404, body: {} }
  })
}

test('board.getPrDetail attaches the first files page and inline comments', async () => {
  stubBoardFetch()
  const host = mockHost({ settings: { githubToken: 'test-token' } })
  const worker = await mountWorker(main, { host })
  const result = await worker.request('board.getPrDetail', {
    owner: 'acme',
    name: 'demo',
    number: 21
  })
  assert.equal(result.ok, true)
  if (!result.ok) return
  const detail = result.detail as {
    files: PrFileChange[]
    filesHasMore: boolean
    inlineComments: { path: string; line: number }[]
  }
  assert.equal(detail.files.length, 30)
  assert.equal(detail.filesHasMore, true)
  assert.equal(detail.inlineComments.length, 1)
  assert.equal(detail.inlineComments[0].path, 'src/auth.ts')
  assert.equal(detail.inlineComments[0].line, 42)
})

test('board.getPrFiles returns later pages and rejects an invalid PR number', async () => {
  stubBoardFetch()
  const host = mockHost({ settings: { githubToken: 'test-token' } })
  const worker = await mountWorker(main, { host })
  const second = await worker.request('board.getPrFiles', {
    owner: 'acme',
    name: 'demo',
    number: 21,
    page: 2
  })
  assert.equal(second.ok, true)
  if (!second.ok) return
  assert.equal((second.files as unknown[]).length, 5)
  assert.equal(second.hasMore, false)
  assert.equal(second.page, 2)

  const invalid = await worker.request('board.getPrFiles', { number: 0 })
  assert.equal(invalid.ok, false)
})
