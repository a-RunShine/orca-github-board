import type { BoardModel, Person, PrGroup, PrNode, PrStatus } from '../worker/model.ts'
import {
  ensurePrFocus,
  focusPr,
  initialPrFocus,
  renderPrFocus,
  type PrFocusState
} from './pr-focus.ts'

/** Layout and focus the PR view keeps between renders. */
export type PrViewState = {
  layout: 'focus' | 'tree'
  focus: PrFocusState
}

export function createPrViewState(model: BoardModel): PrViewState {
  return { layout: 'focus', focus: initialPrFocus(model) }
}

export type PrViewOptions = {
  surface?: 'panel' | 'editor'
  state?: PrViewState
  /** Aborted when the caller repaints the body; disconnects the media observers. */
  signal?: AbortSignal
  /** Called after the view changed its own state; the caller repaints it. */
  onChange?: () => void
  /** Called by a row's issue chip; the board switches to the Issue view and focuses it. */
  onIssueChip?: (number: number) => void
}

const STATUS_LABELS: Record<PrStatus, string> = {
  draft: '草稿',
  open: '开放',
  review: '待评审',
  merged: '已合并',
  closed: '已关闭'
}

const REVIEW_LABELS: Record<PrNode['reviewState'], string> = {
  none: '未评审',
  pending: '等待评审',
  approved: '已通过',
  changes_requested: '需修改'
}

const GROUP_KIND_LABELS: Record<PrGroup['kind'], string> = {
  stack: '栈',
  issue: 'issue',
  standalone: '独立'
}

const AVATAR_COLORS = ['#5f7d9b', '#8a7a5f', '#6f8a78', '#8a6f8a', '#9b6b5f', '#5f8a8a']

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  className: string
): SVGElementTagNameMap[K] {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag)
  node.setAttribute('class', className)
  return node
}

function openExternal(url: string): void {
  void orca.shell?.openExternal(url)
}

/**
 * The PR view: focus layout by default, dependency tree when the breadcrumb asks
 * for it. The state lives with the caller so a reload keeps the focus.
 */
export function renderPrView(model: BoardModel, options: PrViewOptions = {}): HTMLElement {
  const view = el('section', 'ghb-pr-view')
  view.dataset.surface = options.surface ?? 'editor'

  const state = options.state ?? createPrViewState(model)
  ensurePrFocus(state.focus, model)

  const paint = (): void => {
    if (state.layout === 'focus') {
      view.replaceChildren(
        renderPrFocus(model, state.focus, {
          surface: options.surface,
          signal: options.signal,
          onFocusChange: repaint,
          onShowTree: () => {
            state.layout = 'tree'
            repaint()
          }
        })
      )
      return
    }
    view.replaceChildren(
      renderPrTree(model, {
        surface: options.surface,
        signal: options.signal,
        onIssueChip: options.onIssueChip,
        onFocus: (number) => {
          state.layout = 'focus'
          focusPr(state.focus, number)
          repaint()
        }
      })
    )
  }

  const repaint = (): void => {
    if (options.onChange) options.onChange()
    else paint()
  }

  paint()
  return view
}

/**
 * PR dependency tree: stacks first, then PRs grouped by the issue they close, then
 * standalone PRs. Each row can hand its PR to the focus layout.
 */
function renderPrTree(
  model: BoardModel,
  options: {
    surface?: 'panel' | 'editor'
    signal?: AbortSignal
    onFocus?: (number: number) => void
    onIssueChip?: (number: number) => void
  }
): HTMLElement {
  const view = el('div', 'ghb-pr-tree-view')
  view.dataset.surface = options.surface ?? 'editor'

  if (model.prs.length === 0) {
    view.append(emptyState(model))
    return view
  }

  const tree = el('div', 'ghb-pr-tree')
  const groups = el('div', 'ghb-pr-groups')
  const byNumber = new Map(model.prs.map((node) => [node.number, node]))

  for (const group of model.prGroups) {
    groups.append(renderGroup(group, byNumber, model, options))
  }

  if (groups.childElementCount === 0) {
    view.append(emptyState(model))
    return view
  }

  const lines = svgEl('svg', 'ghb-pr-lines')
  lines.setAttribute('aria-hidden', 'true')
  tree.append(groups, lines)
  view.append(tree)

  scheduleLines(view, lines, model, options.signal)
  return view
}

function emptyState(model: BoardModel): HTMLElement {
  const box = el('div', 'ghb-pr-empty')
  const hidden = model.counts.hiddenPrs
  box.append(
    el('p', 'ghb-pr-empty-title', hidden > 0 ? '没有打开的 PR' : '还没有 PR'),
    el(
      'p',
      'ghb-pr-empty-text',
      hidden > 0
        ? `有 ${hidden} 个已关闭或已合并的 PR 被隐藏，打开顶部的「显示已关闭」查看。`
        : '这个仓库目前没有 pull request。'
    )
  )
  return box
}

function renderGroup(
  group: PrGroup,
  byNumber: Map<number, PrNode>,
  model: BoardModel,
  options: { onFocus?: (number: number) => void; onIssueChip?: (number: number) => void }
): HTMLElement {
  const section = el('section', 'ghb-pr-group')
  section.dataset.kind = group.kind
  if (group.kind !== 'stack' && group.prNumbers.length > 1) {
    section.classList.add('ghb-pr-group--multi')
  }

  const head = el('header', 'ghb-pr-group-head')
  head.append(
    el('span', 'ghb-pr-group-kind', GROUP_KIND_LABELS[group.kind]),
    el('h3', 'ghb-pr-group-title', group.title),
    el('span', 'ghb-pr-group-meta', `${group.prNumbers.length} 个 PR`)
  )
  section.append(head)

  const rows = el('div', 'ghb-pr-rows')
  const showDepth = group.kind === 'stack'
  group.prNumbers.forEach((number, index) => {
    const node = byNumber.get(number)
    if (!node) return
    rows.append(
      prRow(node, {
        depth: showDepth ? index : 0,
        model,
        onFocus: options.onFocus,
        onIssueChip: options.onIssueChip
      })
    )
  })
  section.append(rows)
  return section
}

function prRow(
  node: PrNode,
  options: {
    depth: number
    model: BoardModel
    onFocus?: (number: number) => void
    onIssueChip?: (number: number) => void
  }
): HTMLElement {
  const row = el('div', 'ghb-pr-row')
  row.dataset.pr = String(node.number)
  row.dataset.depth = String(options.depth)
  row.setAttribute('role', 'button')
  row.tabIndex = 0
  row.title = node.url
  row.setAttribute(
    'aria-label',
    `#${node.number} ${node.title}，${STATUS_LABELS[node.status]}，${REVIEW_LABELS[node.reviewState]}`
  )
  if (options.depth > 0) row.style.setProperty('--ghb-depth', String(options.depth))

  const open = () => openExternal(node.url)
  row.addEventListener('click', open)
  row.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault()
      open()
    }
  })

  row.append(
    el('span', 'ghb-pr-number', `#${node.number}`),
    el('span', 'ghb-pr-title', node.title),
    badge('ghb-pr-state', node.status, STATUS_LABELS[node.status]),
    badge('ghb-pr-review', node.reviewState, REVIEW_LABELS[node.reviewState])
  )
  row.append(personChip(node.author))
  row.append(chips(node, options.model, options.onIssueChip))

  if (options.onFocus) {
    const focus = el('button', 'ghb-pr-focus-btn', '聚焦')
    focus.type = 'button'
    focus.title = `在聚焦视图中查看 #${node.number}`
    focus.addEventListener('click', (event) => {
      event.stopPropagation()
      options.onFocus?.(node.number)
    })
    row.append(focus)
  }

  return row
}

function badge(className: string, value: string, text: string): HTMLElement {
  const node = el('span', className, text)
  node.dataset.value = value
  return node
}

function personChip(person: Person | null): HTMLElement {
  const wrap = el('span', 'ghb-pr-person')
  if (!person) {
    wrap.append(el('span', 'ghb-pr-person-name', '未指派'))
    return wrap
  }
  const label = person.name ?? person.login
  const avatar = el('span', 'ghb-pr-avatar', initialOf(label))
  avatar.style.setProperty('--ghb-avatar', avatarColor(person.login))
  wrap.append(avatar, el('span', 'ghb-pr-person-name', label))
  return wrap
}

function initialOf(label: string): string {
  const trimmed = label.trim()
  return trimmed.length > 0 ? trimmed.slice(0, 1).toUpperCase() : '?'
}

function avatarColor(seed: string): string {
  let hash = 0
  for (let index = 0; index < seed.length; index += 1) {
    hash = (hash * 31 + seed.charCodeAt(index)) >>> 0
  }
  return AVATAR_COLORS[hash % AVATAR_COLORS.length]
}

function chips(
  node: PrNode,
  model: BoardModel,
  onIssueChip?: (number: number) => void
): HTMLElement {
  const wrap = el('span', 'ghb-pr-chips')

  for (const issue of node.closesIssues) {
    const url = `${model.repo.url}/issues/${issue}`
    const chip = el('button', 'ghb-pr-chip ghb-pr-chip--issue', `关闭 #${issue}`)
    chip.type = 'button'
    chip.title = onIssueChip
      ? `跳到 Issue 视图并聚焦 #${issue}`
      : `在 GitHub 打开 issue #${issue}`
    chip.addEventListener('click', (event) => {
      event.stopPropagation()
      if (onIssueChip) {
        onIssueChip(issue)
        return
      }
      openExternal(url)
    })
    wrap.append(chip)
  }

  for (const ref of node.crossRepoRefs) {
    const chip = el('span', 'ghb-pr-chip ghb-pr-chip--cross', ref)
    chip.title = '另一个仓库的关联，只显示不展开'
    wrap.append(chip)
  }

  return wrap
}

type RowBox = { top: number; bottom: number; left: number; right: number; depth: number }

/** Measures the rendered rows and draws stack (solid) and same-issue (dashed) lines. */
function scheduleLines(
  view: HTMLElement,
  svg: SVGSVGElement,
  model: BoardModel,
  signal?: AbortSignal
): void {
  const tree = view.querySelector<HTMLElement>('.ghb-pr-tree')
  if (!tree) return

  let observer: ResizeObserver | null = null
  let scheduled = false

  const draw = (): void => {
    if (!tree.isConnected) {
      observer?.disconnect()
      return
    }
    drawLines(tree, svg, model)
  }

  // One frame of delay keeps the SVG writes from re-triggering the observer in a loop.
  const schedule = (): void => {
    if (scheduled) return
    scheduled = true
    const run = (): void => {
      scheduled = false
      draw()
    }
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run)
    else queueMicrotask(run)
  }

  schedule()

  if (typeof ResizeObserver === 'function') {
    observer = new ResizeObserver(schedule)
    observer.observe(tree)
    signal?.addEventListener('abort', () => observer?.disconnect())
  }
}

function drawLines(tree: HTMLElement, svg: SVGSVGElement, model: BoardModel): void {
  const width = tree.clientWidth
  const height = tree.offsetHeight
  svg.replaceChildren()
  if (width <= 0 || height <= 0) return
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`)
  svg.setAttribute('width', String(width))
  svg.setAttribute('height', String(height))

  // Narrow surfaces keep the grouping/indent cues and drop the measured lines.
  if (width < 480) return

  const treeRect = tree.getBoundingClientRect()
  const boxes = new Map<number, RowBox>()
  for (const row of tree.querySelectorAll<HTMLElement>('.ghb-pr-row')) {
    const number = Number(row.dataset.pr)
    if (!Number.isFinite(number)) continue
    const rect = row.getBoundingClientRect()
    boxes.set(number, {
      top: rect.top - treeRect.top,
      bottom: rect.bottom - treeRect.top,
      left: rect.left - treeRect.left,
      right: rect.right - treeRect.left,
      depth: Number(row.dataset.depth ?? 0)
    })
  }

  const visible = new Set(model.prs.map((node) => node.number))
  for (const edge of model.edges) {
    if (edge.kind !== 'stack' && edge.kind !== 'same_issue') continue
    if (!visible.has(edge.from) || !visible.has(edge.to)) continue
    const from = boxes.get(edge.from)
    const to = boxes.get(edge.to)
    if (!from || !to) continue

    if (edge.kind === 'stack') {
      const x = to.left + to.depth * 18 - 6
      const y1 = (from.top + from.bottom) / 2
      const y2 = (to.top + to.bottom) / 2
      svg.append(linePath(`M ${round(x)} ${round(y1)} L ${round(x)} ${round(y2)}`, 'ghb-pr-line ghb-pr-line--stack'))
      continue
    }

    const startX = from.right - 4
    const endX = to.right - 4
    const control = Math.max(startX, endX) + 16
    const y1 = (from.top + from.bottom) / 2
    const y2 = (to.top + to.bottom) / 2
    svg.append(
      linePath(
        `M ${round(startX)} ${round(y1)} C ${round(control)} ${round(y1)}, ${round(control)} ${round(y2)}, ${round(endX)} ${round(y2)}`,
        'ghb-pr-line ghb-pr-line--soft'
      )
    )
  }
}

function linePath(d: string, className: string): SVGPathElement {
  const path = svgEl('path', className)
  path.setAttribute('d', d)
  path.setAttribute('fill', 'none')
  return path
}

function round(value: number): number {
  return Math.round(value * 10) / 10
}
