import { afterEach, assert, test } from 'orca/testing'
import { renderMarkdown } from '../src/ui/markdown.ts'

type FakeListener = (event: FakeEvent) => void

class FakeEvent {
  type: string
  defaultPrevented = false
  propagationStopped = false
  constructor(type: string) {
    this.type = type
  }
  preventDefault(): void {
    this.defaultPrevented = true
  }
  stopPropagation(): void {
    this.propagationStopped = true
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
  style: Record<string, string> = {}
  attributes = new Map<string, string>()
  children: FakeNode[] = []
  listeners = new Map<string, FakeListener[]>()
  type = ''
  checked = false
  disabled = false

  constructor(tagName: string) {
    super()
    this.tagName = tagName.toLowerCase()
  }

  get className(): string {
    return this._className
  }
  set className(value: string) {
    this._className = value
  }
  classList = {
    add: (...tokens: string[]) => {
      const set = new Set(this._className.split(/\s+/).filter(Boolean))
      for (const t of tokens) if (t) set.add(t)
      this._className = [...set].join(' ')
    },
    contains: (token: string) => this._className.split(/\s+/).includes(token)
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
    this.attributes.set(name, String(value))
  }
  getAttribute(name: string): string | null {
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
}

const restores: (() => void)[] = []

function setupDom(): FakeElement {
  const prevDoc = (globalThis as Record<string, unknown>).document
  const prevOrca = (globalThis as Record<string, unknown>).orca
  const doc = {
    createElement: (tag: string) => new FakeElement(tag),
    createTextNode: (text: string) => Object.assign(new FakeNode(), { _text: text })
  }
  ;(globalThis as Record<string, unknown>).document = doc
  ;(globalThis as Record<string, unknown>).orca = { shell: { openExternal: async () => {} } }
  restores.push(() => {
    ;(globalThis as Record<string, unknown>).document = prevDoc
    ;(globalThis as Record<string, unknown>).orca = prevOrca
  })
  return new FakeElement('div')
}

afterEach(() => {
  for (const restore of restores.splice(0)) restore()
})

test('renders GFM tables with alignment, inline markup, and escaped pipes', () => {
  const host = setupDom()
  const md = [
    '| 批次 | 时刻 | 数量 | 备注 |',
    '| --- | :---: | ---: | :--- |',
    '| 第一批 | `10:00` | **5** | 含 \\| 转义与 `a|b` |',
    '| 第二批 | `10:05` | 3 | 正常 |'
  ].join('\n')

  renderMarkdown(host as unknown as HTMLElement, md)

  const tables = host.findAll((el) => el.tagName === 'table')
  assert.equal(tables.length, 1)
  const ths = host.findAll((el) => el.tagName === 'th')
  assert.deepEqual(
    ths.map((el) => el.textContent),
    ['批次', '时刻', '数量', '备注']
  )
  assert.equal(ths[1].style.textAlign, 'center')
  assert.equal(ths[2].style.textAlign, 'right')
  assert.equal(ths[3].style.textAlign, 'left')

  const tds = host.findAll((el) => el.tagName === 'td')
  assert.equal(tds.length, 8)
  assert.equal(tds[1].findAll((el) => el.tagName === 'code')[0].textContent, '10:00')
  assert.equal(tds[2].findAll((el) => el.tagName === 'strong')[0].textContent, '5')
  assert.equal(tds[3].textContent, '含 | 转义与 a|b')
  assert.equal(tds[3].findAll((el) => el.tagName === 'code')[0].textContent, 'a|b')
})

test('renders bold, italic, bold+italic, strikethrough and preserves snake_case', () => {
  const host = setupDom()
  const md = [
    '- **7 个**: 竞争失败，见 `some_var_name` 与 plain_snake_case。',
    '- **1 个**: *斜体*、***粗斜体***、~~删除线~~、__双下划线加粗__ 与 _下划线斜体_。'
  ].join('\n')

  renderMarkdown(host as unknown as HTMLElement, md)

  const strongs = host.findAll((el) => el.tagName === 'strong')
  assert.deepEqual(
    strongs.map((el) => el.textContent),
    ['7 个', '1 个', '粗斜体', '双下划线加粗']
  )
  const ems = host.findAll((el) => el.tagName === 'em')
  assert.deepEqual(
    ems.map((el) => el.textContent),
    ['斜体', '粗斜体', '下划线斜体']
  )
  const dels = host.findAll((el) => el.tagName === 'del')
  assert.deepEqual(
    dels.map((el) => el.textContent),
    ['删除线']
  )
  assert.ok(host.textContent.includes('plain_snake_case'))
})

test('renders nested inline formatting, images, autolinks, and rejects unsafe URLs', () => {
  const host = setupDom()
  const md = [
    '详见 [**加粗 `文档`**](https://example.com/a(1)) 和 https://example.com/plain。',
    '',
    '![示例图](https://example.com/pic.png)',
    '',
    '[恶意](javascript:alert(1)) ![恶意图](javascript:alert(2)) <https://example.com/auto>'
  ].join('\n')

  renderMarkdown(host as unknown as HTMLElement, md)

  const links = host.findAll((el) => el.tagName === 'a')
  assert.deepEqual(
    links.map((a) => a.getAttribute('href')),
    ['https://example.com/a(1)', 'https://example.com/plain', 'https://example.com/auto']
  )
  assert.equal(links[0].findAll((el) => el.tagName === 'strong').length, 1)
  assert.equal(links[0].findAll((el) => el.tagName === 'code')[0].textContent, '文档')

  const imgs = host.findAll((el) => el.tagName === 'img')
  assert.equal(imgs.length, 1)
  assert.equal(imgs[0].getAttribute('src'), 'https://example.com/pic.png')
  assert.equal(imgs[0].getAttribute('alt'), '示例图')

  assert.ok(host.textContent.includes('javascript:alert(1)'))
})

test('renders nested lists, blockquotes, horizontal rules, tilde fences, and escapes', () => {
  const host = setupDom()
  const md = [
    '> 外层引用 **重点**',
    '> > 内层引用',
    '',
    '---',
    '',
    '1. 第一项',
    '   - 子项 A',
    '   - 子项 B',
    '2. 第二项 \\*非斜体\\*',
    '',
    '~~~ts',
    'const x = 1',
    '~~~'
  ].join('\n')

  renderMarkdown(host as unknown as HTMLElement, md)

  const quotes = host.findAll((el) => el.tagName === 'blockquote')
  assert.equal(quotes.length, 2)
  assert.equal(quotes[0].findAll((el) => el.tagName === 'strong')[0].textContent, '重点')

  assert.equal(host.findAll((el) => el.tagName === 'hr').length, 1)

  const ols = host.findAll((el) => el.tagName === 'ol')
  const uls = host.findAll((el) => el.tagName === 'ul')
  assert.equal(ols.length, 1)
  assert.equal(uls.length, 1)
  assert.equal(uls[0].parentNode?.tagName, 'li')
  assert.equal(host.findAll((el) => el.tagName === 'em').length, 0)
  assert.ok(host.textContent.includes('*非斜体*'))

  const pres = host.findAll((el) => el.tagName === 'pre')
  assert.equal(pres.length, 1)
  assert.equal(pres[0].findAll((el) => el.tagName === 'code')[0].getAttribute('data-language'), 'ts')
})

test('supports hard line breaks and never renders raw HTML tags', () => {
  const host = setupDom()
  const md = ['第一行  ', '第二行\\', '第三行', '', '<img src=x onerror=alert(1)>'].join('\n')

  renderMarkdown(host as unknown as HTMLElement, md)

  assert.equal(host.findAll((el) => el.tagName === 'br').length, 2)
  assert.equal(host.findAll((el) => el.tagName === 'img').length, 0)
  assert.ok(host.textContent.includes('<img src=x onerror=alert(1)>'))
})
