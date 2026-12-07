import type { BoardModel, IssueGroup, IssueNode, IssueWorkState, RelationEdge } from '../worker/model.ts'
import type { BoardSurface } from './board.ts'

export type IssueViewOptions = {
  surface: BoardSurface
  showClosed: boolean
  signal?: AbortSignal
  /** Called by a row's 聚焦 button; the board switches to the focus layout. */
  onFocus?: (number: number) => void
  /** Called by a row's PR chip; the board switches to the PR view and focuses it. */
  onPrChip?: (number: number) => void
}

const SVG_NS = 'http://www.w3.org/2000/svg'
const NARROW_WIDTH = 480

const WORK_STATE_LABELS: Record<IssueWorkState, string> = {
  todo: '待办',
  in_progress: '进行中',
  in_review: '待评审',
  closed: '已关闭'
}

let markerSequence = 0

/**
 * Renders the issue dependency tree: grouped by epic / parent issue, children
 * indented, blocking arrows between rows, dashed duplicate / related links.
 */
export function renderIssueView(model: BoardModel, options: IssueViewOptions): HTMLElement {
  const view = element('div', 'ghb-issue-view')
  view.dataset.narrow = options.surface === 'panel' ? 'true' : 'false'
  const toolbar = element('div', 'ghb-issue-toolbar')
  const hidden = model.counts.hiddenIssues
  toolbar.append(
    element(
      'span',
      'ghb-issue-scope',
      hidden > 0
        ? `共 ${model.issues.length} 个 issue · 已隐藏 ${hidden} 个`
        : `共 ${model.issues.length} 个 issue`
    )
  )
  view.append(toolbar)

  const tree = element('div', 'ghb-tree')
  const content = element('div', 'ghb-tree-content')

  const byNumber = new Map(model.issues.map((issue) => [issue.number, issue]))
  const grouped = new Set<number>()
  for (const group of model.issueGroups) {
    content.append(renderGroup(group, byNumber, model, grouped, options))
  }

  const leftovers = model.issues.filter((issue) => !grouped.has(issue.number))
  if (leftovers.length > 0) {
    content.append(renderLeftovers(leftovers, byNumber, model, grouped, options))
  }

  if (model.issues.length === 0) {
    content.append(emptyState(options))
  }

  const layer = svgElement('svg')
  layer.classList.add('ghb-tree-layer')
  layer.setAttribute('aria-hidden', 'true')
  content.append(layer)
  tree.append(content)
  view.append(tree)
  view.append(
    element(
      'p',
      'ghb-issue-legend',
      '实线箭头 = 阻塞（从阻塞方指向被阻塞方）· 虚线 = 重复 / 相关'
    )
  )

  // Resize work runs in a frame, so a layout change it causes cannot feed back
  // into the observer (the browser reports that as a ResizeObserver loop).
  const deferred = (run: () => void): (() => void) => {
    let scheduled = false
    return () => {
      if (scheduled) return
      scheduled = true
      const fire = (): void => {
        scheduled = false
        run()
      }
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(fire)
      else queueMicrotask(fire)
    }
  }

  const paint = deferred(() => paintEdges(layer, content, model))
  paint()

  if (typeof ResizeObserver === 'function') {
    const observer = new ResizeObserver(paint)
    observer.observe(content)
    options.signal?.addEventListener('abort', () => observer.disconnect())
  }

  // The narrow check watches the frame, the one box this render never mutates,
  // so flipping the layout cannot feed back into its own observation.
  const narrow = deferred(() => {
    if (!view.isConnected || view.clientWidth <= 0) return
    const value = view.clientWidth < NARROW_WIDTH ? 'true' : 'false'
    if (view.dataset.narrow !== value) view.dataset.narrow = value
  })
  if (typeof ResizeObserver === 'function') {
    const widthObserver = new ResizeObserver(narrow)
    widthObserver.observe(document.body)
    options.signal?.addEventListener('abort', () => widthObserver.disconnect())
  }
  narrow()

  return view
}

function renderGroup(
  group: IssueGroup,
  byNumber: Map<number, IssueNode>,
  model: BoardModel,
  grouped: Set<number>,
  options: IssueViewOptions
): HTMLElement {
  const section = element('section', 'ghb-issue-group')
  section.dataset.kind = group.kind

  const head = element('div', 'ghb-issue-group-head')
  const rootNumber = group.kind === 'epic' ? epicRoot(group.key) : null
  const rootIssue = rootNumber === null ? undefined : byNumber.get(rootNumber)
  let rowNumbers = group.issueNumbers

  if (rootIssue) {
    head.classList.add('ghb-issue-row', 'ghb-group-root')
    fillIssueRow(head, rootIssue, 0, model, options)
    rowNumbers = group.issueNumbers.filter((number) => number !== rootIssue.number)
  } else {
    head.append(
      element('span', 'ghb-group-marker', group.kind === 'epic' ? '#' : '⌂'),
      element('span', 'ghb-group-title', group.title)
    )
    head.append(element('span', 'ghb-group-count', `${group.issueNumbers.length} 个 issue`))
  }
  section.append(head)

  const rows = element('div', 'ghb-issue-group-rows')
  for (const number of rowNumbers) {
    const issue = byNumber.get(number)
    if (!issue) continue
    const row = element('div', 'ghb-issue-row')
    fillIssueRow(row, issue, depthOf(issue, byNumber), model, options)
    rows.append(row)
  }
  if (rows.childElementCount > 0) section.append(rows)
  for (const number of group.issueNumbers) grouped.add(number)
  return section
}

function renderLeftovers(
  issues: IssueNode[],
  byNumber: Map<number, IssueNode>,
  model: BoardModel,
  grouped: Set<number>,
  options: IssueViewOptions
): HTMLElement {
  const section = element('section', 'ghb-issue-group')
  section.dataset.kind = 'orphan'
  const head = element('div', 'ghb-issue-group-head')
  head.append(
    element('span', 'ghb-group-marker', '⌂'),
    element('span', 'ghb-group-title', '其他 issue'),
    element('span', 'ghb-group-count', `${issues.length} 个 issue`)
  )
  section.append(head)
  const rows = element('div', 'ghb-issue-group-rows')
  for (const issue of issues) {
    const row = element('div', 'ghb-issue-row')
    fillIssueRow(row, issue, depthOf(issue, byNumber), model, options)
    rows.append(row)
    grouped.add(issue.number)
  }
  section.append(rows)
  return section
}

function emptyState(options: IssueViewOptions): HTMLElement {
  const box = element('div', 'ghb-issue-empty')
  box.append(
    element(
      'p',
      'ghb-empty-title',
      options.showClosed ? '这个仓库还没有 issue' : '还没有 open issue'
    ),
    element(
      'p',
      'ghb-empty-text',
      options.showClosed
        ? '这个仓库目前没有 issue。'
        : '已关闭的 issue 默认隐藏；打开上面的「显示已关闭」可以查看。'
    )
  )
  return box
}

function fillIssueRow(
  row: HTMLElement,
  issue: IssueNode,
  depth: number,
  model: BoardModel,
  options: IssueViewOptions
): void {
  row.dataset.issue = String(issue.number)
  row.style.setProperty('--depth', String(depth))
  row.setAttribute('role', 'button')
  row.tabIndex = 0
  row.title = issue.url
  row.setAttribute(
    'aria-label',
    `#${issue.number} ${issue.title}，${WORK_STATE_LABELS[issue.workState]}`
  )

  const open = (): void => {
    void orca.shell?.openExternal(issue.url)
  }
  row.addEventListener('click', open)
  row.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return
    event.preventDefault()
    open()
  })

  row.append(
    element('span', 'ghb-issue-number', `#${issue.number}`),
    element('span', 'ghb-issue-title', issue.title)
  )

  const labels = element('span', 'ghb-issue-labels')
  for (const label of issue.labels.slice(0, 3)) labels.append(labelChip(label.name, label.color))
  if (issue.labels.length > 3) {
    labels.append(element('span', 'ghb-label-more', `+${issue.labels.length - 3}`))
  }
  row.append(labels)

  const state = element(
    'span',
    `ghb-work-state ghb-state-${issue.workState}`,
    WORK_STATE_LABELS[issue.workState]
  )
  row.append(state)

  row.append(
    element('span', 'ghb-issue-people', peopleText(issue.assignees.map(personName)))
  )

  const progress = issue.subIssueProgress
  if (progress && progress.total > 0) {
    const box = element('span', 'ghb-issue-progress')
    const bar = element('span', 'ghb-progress-bar')
    const fill = element('i', '')
    fill.style.width = `${Math.round((progress.done / progress.total) * 100)}%`
    bar.append(fill)
    box.title = `子 issue 完成 ${progress.done}/${progress.total}`
    box.append(bar, element('span', '', `子 ${progress.done}/${progress.total}`))
    row.append(box)
  }

  const tail = element('span', 'ghb-issue-tail')
  for (const number of issue.closedByPrs) {
    const pr = model.prs.find((candidate) => candidate.number === number)
    const chip = element('button', `ghb-pr-chip${pr ? ` ghb-pr-${pr.state}` : ''}`, `#${number}`)
    chip.type = 'button'
    chip.title = pr ? `PR #${number}：${pr.title}` : `PR #${number}`
    chip.addEventListener('click', (event) => {
      event.stopPropagation()
      if (options.onPrChip) {
        options.onPrChip(number)
        return
      }
      void orca.shell?.openExternal(pr?.url ?? `${model.repo.url}/pull/${number}`)
    })
    tail.append(chip)
  }
  for (const reference of issue.crossRepoRefs) {
    const chip = element('span', 'ghb-cross-chip', reference)
    chip.title = '跨仓库关联；不在本看板拉取或展开'
    tail.append(chip)
  }
  if (tail.childElementCount > 0) row.append(tail)

  if (options.onFocus) {
    const focusButton = element('button', 'ghb-focus-btn', '聚焦')
    focusButton.type = 'button'
    focusButton.title = `在聚焦布局中查看 #${issue.number}`
    focusButton.addEventListener('click', (event) => {
      event.stopPropagation()
      options.onFocus?.(issue.number)
    })
    focusButton.addEventListener('keydown', (event) => {
      event.stopPropagation()
    })
    row.append(focusButton)
  }
}

function labelChip(name: string, color: string): HTMLElement {
  const chip = element('span', 'ghb-label')
  const dot = element('i', 'ghb-label-dot')
  dot.style.background = /^[0-9a-f]{6}$/i.test(color) ? `#${color}` : 'currentColor'
  chip.append(dot, document.createTextNode(name))
  return chip
}

function peopleText(names: string[]): string {
  return names.length > 0 ? names.join('、') : '未分配'
}

function personName(person: { login: string; name: string | null }): string {
  return person.name ?? person.login
}

function epicRoot(key: string): number | null {
  if (!key.startsWith('epic:')) return null
  const number = Number(key.slice('epic:'.length))
  return Number.isFinite(number) ? number : null
}

/** Counts only visible ancestors, so a hidden middle issue does not leave a gap. */
function depthOf(issue: IssueNode, byNumber: Map<number, IssueNode>): number {
  let depth = 0
  let current: IssueNode | undefined = issue
  const seen = new Set<number>([issue.number])
  while (current.parent !== null && !seen.has(current.parent)) {
    const parent = byNumber.get(current.parent)
    if (!parent) break
    seen.add(parent.number)
    depth += 1
    current = parent
  }
  return depth
}

// --- relation lines ---

function paintEdges(layer: SVGSVGElement, content: HTMLElement, model: BoardModel): void {
  const origin = content.getBoundingClientRect()
  const width = Math.max(content.scrollWidth, content.clientWidth)
  const height = Math.max(content.scrollHeight, content.clientHeight)
  layer.setAttribute('viewBox', `0 0 ${width} ${height}`)
  layer.setAttribute('width', String(width))
  layer.setAttribute('height', String(height))

  const rows = new Map<number, { top: number; height: number }>()
  content.querySelectorAll<HTMLElement>('[data-issue]').forEach((row) => {
    const number = Number(row.dataset.issue)
    if (!Number.isFinite(number)) return
    const rect = row.getBoundingClientRect()
    rows.set(number, { top: rect.top - origin.top, height: rect.height })
  })

  const markerId = `ghb-arrow-${(markerSequence += 1)}`
  const defs = svgElement('defs')
  const marker = svgElement('marker')
  marker.setAttribute('id', markerId)
  marker.setAttribute('viewBox', '0 0 8 8')
  marker.setAttribute('refX', '7')
  marker.setAttribute('refY', '4')
  marker.setAttribute('markerWidth', '6')
  marker.setAttribute('markerHeight', '6')
  marker.setAttribute('markerUnits', 'userSpaceOnUse')
  marker.setAttribute('orient', 'auto')
  const arrow = svgElement('path')
  arrow.setAttribute('d', 'M 0.5 0.5 L 7.5 4 L 0.5 7.5 z')
  arrow.setAttribute('class', 'ghb-arrow-head')
  marker.append(arrow)
  defs.append(marker)

  const paths: SVGElement[] = [defs]
  const blocks = model.edges.filter((edge) => edge.kind === 'blocks')
  const soft = model.edges.filter(
    (edge) => edge.kind === 'duplicate' || edge.kind === 'relates'
  )

  for (const edge of blocks) {
    const path = relationPath(edge, rows, width, 'blocks')
    if (!path) continue
    path.setAttribute('marker-end', `url(#${markerId})`)
    paths.push(path)
  }
  for (const edge of soft) {
    const path = relationPath(edge, rows, width, 'soft')
    if (!path) continue
    const title = svgElement('title')
    title.textContent = edge.kind === 'duplicate' ? '重复' : '相关'
    path.append(title)
    paths.push(path)
  }

  layer.replaceChildren(...paths)
}

function relationPath(
  edge: RelationEdge,
  rows: Map<number, { top: number; height: number }>,
  width: number,
  style: 'blocks' | 'soft'
): SVGPathElement | null {
  const from = rows.get(edge.from)
  const to = rows.get(edge.to)
  if (!from || !to || edge.from === edge.to) return null
  const start = from.top + from.height / 2
  const end = to.top + to.height / 2
  if (Math.abs(end - start) < 2) return null

  const path = svgElement('path')
  path.setAttribute('fill', 'none')
  if (style === 'blocks') {
    // Runs down the left gutter, pointing at the blocked issue.
    path.setAttribute('class', 'ghb-edge-blocks')
    path.setAttribute(
      'd',
      `M 20 ${round(start)} C 4 ${round(start)}, 4 ${round(end)}, 20 ${round(end)}`
    )
  } else {
    // Dashed bracket on the right edge for duplicate / related links.
    const x = Math.max(24, width - 12)
    path.setAttribute('class', 'ghb-edge-soft')
    path.setAttribute(
      'd',
      `M ${round(x)} ${round(start)} C ${round(width - 1)} ${round(start)}, ${round(width - 1)} ${round(end)}, ${round(x)} ${round(end)}`
    )
  }
  return path
}

function round(value: number): number {
  return Math.round(value * 10) / 10
}

function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

function svgElement<K extends keyof SVGElementTagNameMap>(tag: K): SVGElementTagNameMap[K] {
  return document.createElementNS(SVG_NS, tag)
}
