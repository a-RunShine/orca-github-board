import { afterEach, assert, test } from 'orca/testing'
import { mountBoard } from '../src/ui/board.ts'
import { placeholderModel } from '../src/worker/model.ts'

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
  setFromString(value: string): void {
    this.tokens = new Set(value.split(/\s+/).filter(Boolean))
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
  listeners = new Map<string, ((event: unknown) => void)[]>()
  title = ''
  type = ''
  value = ''
  checked = false
  disabled = false
  hidden = false
  isConnected = true
  clientWidth = 1000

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
      const child =
        typeof node === 'string' ? Object.assign(new MiniNode(), { _text: node }) : node
      child.parentNode = this
      this.children.push(child)
    }
  }

  replaceChildren(...nodes: (MiniNode | string)[]): void {
    this.children = []
    this._text = ''
    this.append(...nodes)
  }

  remove(): void {}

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
}

const cleanups: (() => void)[] = []

afterEach(() => {
  for (const fn of cleanups.splice(0)) fn()
})

test('mountBoard passes options.surface on initial board.get and data-source switches without ReferenceError', async () => {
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

  const requests: { name: string; input: unknown }[] = []
  const fakeOrca = {
    on: () => ({ dispose: () => {} }),
    settings: {
      get: async () => undefined,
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
        requests.push({ name, input })
        if (name === 'board.setDataSource') {
          return { ok: true, source: 'local' }
        }
        return {
          ok: true,
          model: placeholderModel({ owner: 'acme', name: 'demo', url: 'https://github.com/acme/demo' })
        }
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

  await new Promise((resolve) => setTimeout(resolve, 60))

  const errorText = root
    .findAll((el) => el.className.includes('ghb-error-text'))
    .map((el) => el.textContent)
  assert.deepEqual(errorText, [])

  const initialGet = requests.find((entry) => entry.name === 'board.get')
  assert.equal((initialGet?.input as { surface?: string } | undefined)?.surface, 'panel')

  const localBtn = root.findAll(
    (el) => el.tagName === 'button' && el.dataset.value === 'local'
  )[0]
  assert.ok(localBtn)
  localBtn.dispatchEvent({ type: 'click' })
  await new Promise((resolve) => setTimeout(resolve, 60))

  const setSourceCall = requests.find((entry) => entry.name === 'board.setDataSource')
  assert.equal((setSourceCall?.input as { surface?: string } | undefined)?.surface, 'panel')
})
