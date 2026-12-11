import { element } from './dom.ts'

/**
 * Minimal safe Markdown for issue bodies and discussion comments.
 * Supports headings, unordered/ordered lists, task checkboxes, inline code,
 * fenced code blocks and links. Everything is built as DOM nodes from
 * `textContent`, so raw HTML in the source never becomes markup.
 */
export function renderMarkdown(host: HTMLElement, source: string): void {
  host.replaceChildren()
  const text = String(source ?? '')
  if (!text.trim()) {
    host.append(element('p', 'ghb-md-empty', '暂无正文'))
    return
  }
  for (const block of splitBlocks(text)) {
    const node = renderBlock(block)
    if (node) host.append(node)
  }
}

type Block =
  | { kind: 'code'; language: string; code: string }
  | { kind: 'heading'; level: number; text: string }
  | { kind: 'list'; ordered: boolean; items: { task: boolean | null; checked: boolean; text: string }[] }
  | { kind: 'paragraph'; text: string }

function splitBlocks(text: string): Block[] {
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  const blocks: Block[] = []
  let paragraph: string[] = []
  let index = 0

  const flushParagraph = (): void => {
    const joined = paragraph.join('\n').trim()
    if (joined) blocks.push({ kind: 'paragraph', text: joined })
    paragraph = []
  }

  while (index < lines.length) {
    const line = lines[index]
    const fence = line.match(/^```\s*([\w-]*)\s*$/)
    if (fence) {
      flushParagraph()
      const language = fence[1] ?? ''
      const code: string[] = []
      index += 1
      while (index < lines.length && !/^```\s*$/.test(lines[index])) {
        code.push(lines[index])
        index += 1
      }
      // Skip the closing fence when present; an unclosed fence runs to the end.
      if (index < lines.length) index += 1
      blocks.push({ kind: 'code', language, code: code.join('\n') })
      continue
    }

    const heading = line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/)
    if (heading && heading[2]) {
      flushParagraph()
      blocks.push({ kind: 'heading', level: heading[1].length, text: heading[2] })
      index += 1
      continue
    }

    const listItem = line.match(/^\s*(?:[-*]|\d+[.)])\s+(.*)$/)
    if (listItem) {
      flushParagraph()
      const ordered = /^\s*\d+[.)]/.test(line)
      const items: { task: boolean | null; checked: boolean; text: string }[] = []
      while (index < lines.length) {
        const current = lines[index]
        const match = current.match(/^\s*(?:[-*]|\d+[.)])\s+(.*)$/)
        if (!match) break
        const body = match[1]
        const task = body.match(/^\[([ xX])\]\s+(.*)$/)
        if (task) {
          items.push({
            task: true,
            checked: task[1].toLowerCase() === 'x',
            text: task[2]
          })
        } else {
          items.push({ task: null, checked: false, text: body })
        }
        index += 1
      }
      blocks.push({ kind: 'list', ordered, items })
      continue
    }

    if (/^\s*$/.test(line)) {
      flushParagraph()
      index += 1
      continue
    }

    paragraph.push(line)
    index += 1
  }
  flushParagraph()
  return blocks
}

function renderBlock(block: Block): HTMLElement | null {
  if (block.kind === 'code') {
    const pre = element('pre', 'ghb-md-code')
    const code = element('code', '')
    code.textContent = block.code
    if (block.language) code.setAttribute('data-language', block.language)
    pre.append(code)
    return pre
  }
  if (block.kind === 'heading') {
    const level = Math.min(6, Math.max(1, block.level))
    const node = element(`h${level}` as 'h1', 'ghb-md-heading')
    appendInline(node, block.text)
    return node
  }
  if (block.kind === 'list') {
    const list = element(block.ordered ? 'ol' : 'ul', 'ghb-md-list')
    for (const item of block.items) {
      const li = element('li', 'ghb-md-item')
      if (item.task !== null) {
        const box = element('input', 'ghb-md-checkbox')
        box.type = 'checkbox'
        box.checked = item.checked
        box.disabled = true
        box.setAttribute('aria-label', item.checked ? '已勾选' : '未勾选')
        li.append(box)
      }
      appendInline(li, item.text)
      list.append(li)
    }
    return list
  }
  const paragraph = element('p', 'ghb-md-text')
  appendInline(paragraph, block.text)
  return paragraph
}

/** Inline spans: `code`, [text](url) links and bare https URLs. HTML stays escaped. */
function appendInline(parent: HTMLElement, text: string): void {
  const doc = parent.ownerDocument ?? document
  // Split on backtick code spans first so markup inside code stays literal.
  const parts = text.split(/(`[^`]*`)/g)
  for (const part of parts) {
    if (!part) continue
    if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
      const code = doc.createElement('code')
      code.className = 'ghb-md-inline-code'
      code.textContent = part.slice(1, -1)
      parent.append(code)
      continue
    }
    appendLinks(parent, part)
  }
}

const LINK_PATTERN = /\[([^\]]*)\]\(([^)\s]+)\)|(https?:\/\/[^\s<>()]+)/g

function appendLinks(parent: HTMLElement, text: string): void {
  const doc = parent.ownerDocument ?? document
  let last = 0
  LINK_PATTERN.lastIndex = 0
  let match: RegExpExecArray | null
  while ((match = LINK_PATTERN.exec(text)) !== null) {
    if (match.index > last) {
      parent.append(doc.createTextNode(text.slice(last, match.index)))
    }
    const label = match[1] ?? match[3]
    const href = match[2] ?? match[3]
    if (isSafeHttpUrl(href)) {
      const anchor = doc.createElement('a')
      anchor.className = 'ghb-md-link'
      anchor.textContent = label || href
      anchor.setAttribute('href', href)
      anchor.setAttribute('target', '_blank')
      anchor.setAttribute('rel', 'noopener noreferrer')
      anchor.addEventListener('click', (event) => {
        event.preventDefault()
        event.stopPropagation()
        void orca.shell?.openExternal(href)
      })
      parent.append(anchor)
    } else {
      parent.append(doc.createTextNode(match[0]))
    }
    last = match.index + match[0].length
  }
  if (last < text.length) {
    parent.append(doc.createTextNode(text.slice(last)))
  }
}

function isSafeHttpUrl(href: string): boolean {
  try {
    const parsed = new URL(href)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}
