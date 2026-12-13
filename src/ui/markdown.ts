import { element } from './dom.ts'

/**
 * Safe GitHub-Flavored Markdown renderer for issue/PR bodies and comments.
 * Supports headings, paragraphs, line breaks, fenced code blocks (``` / ~~~),
 * GFM tables with alignment, blockquotes (nested), horizontal rules,
 * nested ordered/unordered/task lists, bold, italic, strikethrough, inline
 * code, images, links, bare URLs, and backslash escapes.
 *
 * Every node is built via DOM APIs and `textContent` (never `innerHTML`),
 * so raw HTML in the source stays literal text.
 */
export function renderMarkdown(host: HTMLElement, source: string): void {
  host.replaceChildren()
  const text = String(source ?? '')
  if (!text.trim()) {
    host.append(element('p', 'ghb-md-empty', '暂无正文'))
    return
  }
  const doc = host.ownerDocument ?? document
  renderBlocks(host, splitBlocks(text), doc)
}

type TableAlign = 'left' | 'center' | 'right' | null

interface ListItem {
  indent: number
  task: boolean | null
  checked: boolean
  text: string
  children: Block[]
}

type Block =
  | { kind: 'code'; language: string; code: string }
  | { kind: 'heading'; level: number; text: string }
  | { kind: 'hr' }
  | { kind: 'blockquote'; blocks: Block[] }
  | { kind: 'table'; headers: string[]; aligns: TableAlign[]; rows: string[][] }
  | { kind: 'list'; ordered: boolean; start: number; items: ListItem[] }
  | { kind: 'paragraph'; lines: string[] }

function splitBlocks(text: string): Block[] {
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
  const blocks: Block[] = []
  let paragraph: string[] = []
  let index = 0

  const flushParagraph = (): void => {
    if (paragraph.length > 0) {
      blocks.push({ kind: 'paragraph', lines: paragraph })
      paragraph = []
    }
  }

  while (index < lines.length) {
    const line = lines[index]

    // Blank line
    if (/^\s*$/.test(line)) {
      flushParagraph()
      index += 1
      continue
    }

    // Fenced code block (``` or ~~~)
    const fence = matchFenceOpen(line)
    if (fence) {
      flushParagraph()
      const code: string[] = []
      index += 1
      while (index < lines.length && !isFenceClose(lines[index], fence.char, fence.len)) {
        code.push(lines[index])
        index += 1
      }
      if (index < lines.length) index += 1
      blocks.push({ kind: 'code', language: fence.language, code: code.join('\n') })
      continue
    }

    // ATX heading (# .. ######)
    const heading = line.match(/^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/)
    if (heading && heading[2]) {
      flushParagraph()
      blocks.push({ kind: 'heading', level: heading[1].length, text: heading[2] })
      index += 1
      continue
    }

    // Horizontal rule (---, ***, ___)
    if (isHorizontalRule(line)) {
      flushParagraph()
      blocks.push({ kind: 'hr' })
      index += 1
      continue
    }

    // Blockquote (> ...)
    if (/^\s{0,3}>/.test(line)) {
      flushParagraph()
      const quoted: string[] = []
      while (index < lines.length && /^\s{0,3}>/.test(lines[index])) {
        quoted.push(lines[index].replace(/^\s{0,3}>\s?/, ''))
        index += 1
      }
      blocks.push({ kind: 'blockquote', blocks: splitBlocks(quoted.join('\n')) })
      continue
    }

    // GFM Table (header row + delimiter row)
    if (index + 1 < lines.length && isTableStart(line, lines[index + 1])) {
      flushParagraph()
      const headers = splitTableRow(line)
      const aligns = parseTableAligns(lines[index + 1], headers.length)
      index += 2
      const rows: string[][] = []
      while (index < lines.length && isTableBodyRow(lines[index])) {
        const cells = splitTableRow(lines[index])
        while (cells.length < headers.length) cells.push('')
        rows.push(cells.slice(0, headers.length))
        index += 1
      }
      blocks.push({ kind: 'table', headers, aligns, rows })
      continue
    }

    // List (unordered or ordered, with nesting)
    const listMatch = matchListItem(line)
    if (listMatch) {
      flushParagraph()
      const parsed = parseList(lines, index, listMatch.indent, listMatch.ordered)
      blocks.push(parsed.block)
      index = parsed.nextIndex
      continue
    }

    paragraph.push(line)
    index += 1
  }

  flushParagraph()
  return blocks
}

function matchFenceOpen(line: string): { char: string; len: number; language: string } | null {
  const match = line.match(/^\s{0,3}(`{3,}|~{3,})\s*([^\s`~]*)\s*$/)
  if (!match) return null
  return { char: match[1][0], len: match[1].length, language: match[2] ?? '' }
}

function isFenceClose(line: string, char: string, minLen: number): boolean {
  const trimmed = line.trim()
  if (trimmed.length < minLen) return false
  for (let i = 0; i < trimmed.length; i += 1) {
    if (trimmed[i] !== char) return false
  }
  return true
}

function isHorizontalRule(line: string): boolean {
  return /^\s{0,3}(?:(?:\*\s*){3,}|(?:-\s*){3,}|(?:_\s*){3,})$/.test(line)
}

function isTableStart(headerLine: string, delimLine: string): boolean {
  if (!headerLine.includes('|')) return false
  if (!delimLine.includes('-')) return false
  const delimCells = splitTableRow(delimLine)
  if (delimCells.length === 0) return false
  const headerCells = splitTableRow(headerLine)
  if (headerCells.length !== delimCells.length) return false
  return delimCells.every((cell) => /^:?-{1,}:?$/.test(cell.trim()))
}

function isTableBodyRow(line: string): boolean {
  if (/^\s*$/.test(line)) return false
  if (!line.includes('|')) return false
  if (matchFenceOpen(line) || /^\s{0,3}(?:#{1,6}\s|>)/.test(line)) return false
  return true
}

function splitTableRow(line: string): string[] {
  let trimmed = line.trim()
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1)
  if (trimmed.endsWith('|') && !trimmed.endsWith('\\|')) trimmed = trimmed.slice(0, -1)

  const cells: string[] = []
  let current = ''
  let inCode = false
  for (let i = 0; i < trimmed.length; i += 1) {
    const ch = trimmed[i]
    if (ch === '\\' && i + 1 < trimmed.length && trimmed[i + 1] === '|') {
      current += '|'
      i += 1
      continue
    }
    if (ch === '`') {
      inCode = !inCode
      current += ch
      continue
    }
    if (ch === '|' && !inCode) {
      cells.push(current.trim())
      current = ''
      continue
    }
    current += ch
  }
  cells.push(current.trim())
  return cells
}

function parseTableAligns(delimLine: string, count: number): TableAlign[] {
  const cells = splitTableRow(delimLine)
  const aligns: TableAlign[] = []
  for (let i = 0; i < count; i += 1) {
    const cell = (cells[i] ?? '').trim()
    const left = cell.startsWith(':')
    const right = cell.endsWith(':')
    if (left && right) aligns.push('center')
    else if (right) aligns.push('right')
    else if (left) aligns.push('left')
    else aligns.push(null)
  }
  return aligns
}

interface RawListMatch {
  indent: number
  ordered: boolean
  start: number
  body: string
}

function matchListItem(line: string): RawListMatch | null {
  if (isHorizontalRule(line)) return null
  const match = line.match(/^(\s*)(?:([-*+])|(\d+)[.)])\s+(.*)$/)
  if (!match) return null
  const indent = countIndent(match[1])
  const ordered = match[3] !== undefined
  const start = ordered ? Number.parseInt(match[3], 10) : 1
  return { indent, ordered, start, body: match[4] }
}

function countIndent(ws: string): number {
  let width = 0
  for (let i = 0; i < ws.length; i += 1) {
    width += ws[i] === '\t' ? 2 : 1
  }
  return width
}

function parseList(
  lines: string[],
  startIndex: number,
  baseIndent: number,
  ordered: boolean
): { block: Block; nextIndex: number } {
  const items: ListItem[] = []
  let index = startIndex
  let start = 1
  let first = true

  while (index < lines.length) {
    const line = lines[index]
    if (/^\s*$/.test(line)) {
      // Allow a single blank line between list items if the next non-blank line continues this list.
      let look = index + 1
      while (look < lines.length && /^\s*$/.test(lines[look])) look += 1
      const nextMatch = look < lines.length ? matchListItem(lines[look]) : null
      if (nextMatch && nextMatch.indent === baseIndent && nextMatch.ordered === ordered) {
        index = look
        continue
      }
      break
    }

    const match = matchListItem(line)
    if (!match || match.indent < baseIndent) break
    if (match.indent === baseIndent && match.ordered !== ordered) break

    if (match.indent > baseIndent) {
      // Nested list belonging to the previous item
      const nested = parseList(lines, index, match.indent, match.ordered)
      if (items.length > 0) {
        items[items.length - 1].children.push(nested.block)
      }
      index = nested.nextIndex
      continue
    }

    if (first) {
      start = match.start
      first = false
    }

    const task = match.body.match(/^\[([ xX])\]\s+(.*)$/)
    const item: ListItem = task
      ? {
          indent: match.indent,
          task: true,
          checked: task[1].toLowerCase() === 'x',
          text: task[2],
          children: []
        }
      : {
          indent: match.indent,
          task: null,
          checked: false,
          text: match.body,
          children: []
        }
    index += 1

    // Gather indented continuation lines (non-list text belonging to this item)
    while (index < lines.length) {
      const nextLine = lines[index]
      if (/^\s*$/.test(nextLine)) break
      const nextIndent = countIndent(nextLine.match(/^(\s*)/)?.[1] ?? '')
      if (nextIndent <= baseIndent) break
      if (matchListItem(nextLine)) break
      if (matchFenceOpen(nextLine) || /^\s*>/.test(nextLine)) break
      item.text += `\n${nextLine.trim()}`
      index += 1
    }

    items.push(item)
  }

  return {
    block: { kind: 'list', ordered, start, items },
    nextIndex: index
  }
}

function renderBlocks(parent: HTMLElement, blocks: Block[], doc: Document): void {
  for (const block of blocks) {
    const node = renderBlock(block, doc)
    if (node) parent.append(node)
  }
}

function renderBlock(block: Block, doc: Document): HTMLElement | null {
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
    appendInline(node, block.text, doc)
    return node
  }

  if (block.kind === 'hr') {
    return element('hr', 'ghb-md-hr')
  }

  if (block.kind === 'blockquote') {
    const quote = element('blockquote', 'ghb-md-quote')
    renderBlocks(quote, block.blocks, doc)
    return quote
  }

  if (block.kind === 'table') {
    const wrap = element('div', 'ghb-md-table-wrap')
    const table = element('table', 'ghb-md-table')
    const thead = element('thead', '')
    const headRow = element('tr', '')
    for (let i = 0; i < block.headers.length; i += 1) {
      const th = element('th', 'ghb-md-th')
      const align = block.aligns[i]
      if (align) th.style.textAlign = align
      appendInline(th, block.headers[i], doc)
      headRow.append(th)
    }
    thead.append(headRow)
    table.append(thead)

    if (block.rows.length > 0) {
      const tbody = element('tbody', '')
      for (const row of block.rows) {
        const tr = element('tr', '')
        for (let i = 0; i < row.length; i += 1) {
          const td = element('td', 'ghb-md-td')
          const align = block.aligns[i]
          if (align) td.style.textAlign = align
          appendInline(td, row[i], doc)
          tr.append(td)
        }
        tbody.append(tr)
      }
      table.append(tbody)
    }

    wrap.append(table)
    return wrap
  }

  if (block.kind === 'list') {
    const list = element(block.ordered ? 'ol' : 'ul', 'ghb-md-list')
    if (block.ordered && block.start !== 1) {
      list.setAttribute('start', String(block.start))
    }
    for (const item of block.items) {
      const li = element('li', 'ghb-md-item')
      if (item.task !== null) {
        li.classList.add('ghb-md-task-item')
        const box = element('input', 'ghb-md-checkbox')
        box.type = 'checkbox'
        box.checked = item.checked
        box.disabled = true
        box.setAttribute('aria-label', item.checked ? '已勾选' : '未勾选')
        li.append(box)
      }
      appendMultilineInline(li, item.text.split('\n'), doc)
      if (item.children.length > 0) {
        renderBlocks(li, item.children, doc)
      }
      list.append(li)
    }
    return list
  }

  const paragraph = element('p', 'ghb-md-text')
  appendMultilineInline(paragraph, block.lines, doc)
  return paragraph
}

function appendMultilineInline(parent: HTMLElement, lines: string[], doc: Document): void {
  for (let i = 0; i < lines.length; i += 1) {
    let line = lines[i]
    const hardBreak = / {2,}$/.test(line) || /\\$/.test(line)
    if (hardBreak) {
      line = line.replace(/(?: {2,}|\\)$/, '')
    }
    appendInline(parent, line, doc)
    if (i < lines.length - 1) {
      if (hardBreak) {
        parent.append(doc.createElement('br'))
      } else {
        parent.append(doc.createTextNode('\n'))
      }
    }
  }
}

const ESCAPABLE = new Set(['\\', '`', '*', '_', '{', '}', '[', ']', '(', ')', '#', '+', '-', '.', '!', '|', '~'])

/**
 * Recursive inline parser:
 * backslash escapes, inline code spans (`...`), images (![alt](url)),
 * links ([label](url)), autolinks (<https://...>), bare URLs,
 * bold+italic (*** / ___), bold (** / __), italic (* / _), strikethrough (~~).
 */
function appendInline(parent: HTMLElement, text: string, doc: Document): void {
  let i = 0
  let buf = ''

  const flushBuf = (): void => {
    if (buf) {
      parent.append(doc.createTextNode(buf))
      buf = ''
    }
  }

  while (i < text.length) {
    const ch = text[i]

    // 1. Backslash escape
    if (ch === '\\' && i + 1 < text.length && ESCAPABLE.has(text[i + 1])) {
      buf += text[i + 1]
      i += 2
      continue
    }

    // 2. Inline code span (` or `` ...)
    if (ch === '`') {
      const code = matchCodeSpan(text, i)
      if (code) {
        flushBuf()
        const el = doc.createElement('code')
        el.className = 'ghb-md-inline-code'
        el.textContent = code.content
        parent.append(el)
        i = code.end
        continue
      }
    }

    // 3. Image ![alt](url)
    if (ch === '!' && text[i + 1] === '[') {
      const img = matchLinkOrImage(text, i + 1)
      if (img && isSafeHttpUrl(img.href)) {
        flushBuf()
        const el = doc.createElement('img')
        el.className = 'ghb-md-img'
        el.setAttribute('src', img.href)
        el.setAttribute('alt', img.label)
        el.setAttribute('loading', 'lazy')
        parent.append(el)
        i = img.end
        continue
      }
    }

    // 4. Markdown link [label](url)
    if (ch === '[') {
      const link = matchLinkOrImage(text, i)
      if (link && isSafeHttpUrl(link.href)) {
        flushBuf()
        const anchor = createSafeAnchor(doc, link.href)
        if (link.label) {
          appendInline(anchor, link.label, doc)
        } else {
          anchor.textContent = link.href
        }
        parent.append(anchor)
        i = link.end
        continue
      }
    }

    // 5. Autolink <https://...>
    if (ch === '<') {
      const auto = text.slice(i).match(/^<(https?:\/\/[^\s<>]+)>/)
      if (auto && isSafeHttpUrl(auto[1])) {
        flushBuf()
        const anchor = createSafeAnchor(doc, auto[1])
        anchor.textContent = auto[1]
        parent.append(anchor)
        i += auto[0].length
        continue
      }
    }

    // 6. Bare http(s):// URL
    if (ch === 'h' && (text.startsWith('https://', i) || text.startsWith('http://', i))) {
      const urlMatch = matchBareUrl(text, i)
      if (urlMatch && isSafeHttpUrl(urlMatch.href)) {
        flushBuf()
        const anchor = createSafeAnchor(doc, urlMatch.href)
        anchor.textContent = urlMatch.href
        parent.append(anchor)
        i = urlMatch.end
        continue
      }
    }

    // 7. Strikethrough ~~text~~
    if (ch === '~' && text[i + 1] === '~') {
      const del = matchDelimited(text, i, '~~', false)
      if (del) {
        flushBuf()
        const el = doc.createElement('del')
        el.className = 'ghb-md-del'
        appendInline(el, del.content, doc)
        parent.append(el)
        i = del.end
        continue
      }
    }

    // 8. Bold + Italic (***text*** or ___text___)
    if ((ch === '*' && text.startsWith('***', i)) || (ch === '_' && text.startsWith('___', i))) {
      const marker = ch === '*' ? '***' : '___'
      const matched = matchDelimited(text, i, marker, ch === '_')
      if (matched) {
        flushBuf()
        const strong = doc.createElement('strong')
        strong.className = 'ghb-md-strong'
        const em = doc.createElement('em')
        em.className = 'ghb-md-em'
        appendInline(em, matched.content, doc)
        strong.append(em)
        parent.append(strong)
        i = matched.end
        continue
      }
    }

    // 9. Bold (**text** or __text__)
    if ((ch === '*' && text[i + 1] === '*') || (ch === '_' && text[i + 1] === '_')) {
      const marker = ch === '*' ? '**' : '__'
      const matched = matchDelimited(text, i, marker, ch === '_')
      if (matched) {
        flushBuf()
        const strong = doc.createElement('strong')
        strong.className = 'ghb-md-strong'
        appendInline(strong, matched.content, doc)
        parent.append(strong)
        i = matched.end
        continue
      }
    }

    // 10. Italic (*text* or _text_)
    if (ch === '*' || ch === '_') {
      const matched = matchDelimited(text, i, ch, ch === '_')
      if (matched) {
        flushBuf()
        const em = doc.createElement('em')
        em.className = 'ghb-md-em'
        appendInline(em, matched.content, doc)
        parent.append(em)
        i = matched.end
        continue
      }
    }

    buf += ch
    i += 1
  }

  flushBuf()
}

function matchCodeSpan(text: string, start: number): { content: string; end: number } | null {
  let ticks = 0
  while (start + ticks < text.length && text[start + ticks] === '`') ticks += 1
  const delim = '`'.repeat(ticks)
  let pos = start + ticks
  while (pos < text.length) {
    const found = text.indexOf(delim, pos)
    if (found < 0) return null
    // Make sure it's an exact match of `ticks` backticks, not part of a longer run.
    const beforeOk = found === start + ticks || text[found - 1] !== '`'
    const afterOk = found + ticks >= text.length || text[found + ticks] !== '`'
    if (beforeOk && afterOk) {
      let content = text.slice(start + ticks, found)
      if (content.length >= 2 && content.startsWith(' ') && content.endsWith(' ') && /[^ ]/.test(content)) {
        content = content.slice(1, -1)
      }
      return { content, end: found + ticks }
    }
    pos = found + 1
  }
  return null
}

function matchLinkOrImage(text: string, openBracket: number): { label: string; href: string; end: number } | null {
  // Find matching ] allowing nested [] (e.g. badges) and inline code.
  let depth = 0
  let i = openBracket
  while (i < text.length) {
    const ch = text[i]
    if (ch === '\\' && i + 1 < text.length) {
      i += 2
      continue
    }
    if (ch === '`') {
      const code = matchCodeSpan(text, i)
      if (code) {
        i = code.end
        continue
      }
    }
    if (ch === '[') depth += 1
    else if (ch === ']') {
      depth -= 1
      if (depth === 0) break
    }
    i += 1
  }
  if (depth !== 0 || text[i + 1] !== '(') return null
  const label = text.slice(openBracket + 1, i)

  // Find matching ) allowing balanced () in URLs and optional title.
  let urlStart = i + 2
  let parenDepth = 1
  let j = urlStart
  while (j < text.length && parenDepth > 0) {
    const ch = text[j]
    if (ch === '\\' && j + 1 < text.length) {
      j += 2
      continue
    }
    if (ch === '(') parenDepth += 1
    else if (ch === ')') parenDepth -= 1
    if (parenDepth > 0) j += 1
  }
  if (parenDepth !== 0) return null

  const rawTarget = text.slice(urlStart, j).trim()
  if (!rawTarget) return null
  // Strip optional title after whitespace (e.g. `https://example.com "title"`)
  let href = rawTarget.split(/\s+/)[0]
  if (href.startsWith('<') && href.endsWith('>')) href = href.slice(1, -1)
  return { label, href, end: j + 1 }
}

function matchBareUrl(text: string, start: number): { href: string; end: number } | null {
  // Avoid matching inside a word like `foohttps://...`
  if (start > 0 && /[A-Za-z0-9_]/.test(text[start - 1])) return null
  const match = text.slice(start).match(/^https?:\/\/[^\s<>]+/)
  if (!match) return null
  let href = match[0]
  // Trim trailing sentence punctuation commonly attached to URLs in Chinese/English text.
  while (href.length > 0 && /[.,;:!?。，；：！？、》」）】'"`]/.test(href[href.length - 1])) {
    href = href.slice(0, -1)
  }
  // Trim unbalanced trailing ')'
  while (href.endsWith(')') && countChar(href, ')') > countChar(href, '(')) {
    href = href.slice(0, -1)
  }
  if (!href) return null
  return { href, end: start + href.length }
}

function countChar(str: string, target: string): number {
  let n = 0
  for (let i = 0; i < str.length; i += 1) if (str[i] === target) n += 1
  return n
}

function matchDelimited(
  text: string,
  start: number,
  marker: string,
  wordBoundary: boolean
): { content: string; end: number } | null {
  const len = marker.length
  const firstInner = text[start + len]
  if (!firstInner || /\s/.test(firstInner)) return null
  if (wordBoundary && start > 0 && /[A-Za-z0-9]/.test(text[start - 1])) return null

  let i = start + len
  while (i <= text.length - len) {
    const ch = text[i]
    if (ch === '\\' && i + 1 < text.length) {
      i += 2
      continue
    }
    if (ch === '`') {
      const code = matchCodeSpan(text, i)
      if (code) {
        i = code.end
        continue
      }
    }
    if (text.startsWith(marker, i)) {
      const prev = text[i - 1]
      const after = text[i + len]
      const notSpaceBefore = prev !== undefined && !/\s/.test(prev)
      // For single-char markers (* / _), don't match the start of a double marker (** / __)
      const notLongerRun = len > 1 || (after !== marker && prev !== marker)
      const boundaryOk = !wordBoundary || after === undefined || !/[A-Za-z0-9]/.test(after)
      if (notSpaceBefore && notLongerRun && boundaryOk) {
        const content = text.slice(start + len, i)
        if (content.length > 0) {
          return { content, end: i + len }
        }
      }
    }
    i += 1
  }
  return null
}

function createSafeAnchor(doc: Document, href: string): HTMLAnchorElement {
  const anchor = doc.createElement('a')
  anchor.className = 'ghb-md-link'
  anchor.setAttribute('href', href)
  anchor.setAttribute('target', '_blank')
  anchor.setAttribute('rel', 'noopener noreferrer')
  anchor.addEventListener('click', (event) => {
    event.preventDefault()
    event.stopPropagation()
    void orca.shell?.openExternal(href)
  })
  return anchor
}

function isSafeHttpUrl(href: string): boolean {
  try {
    const parsed = new URL(href)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}
