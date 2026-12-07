import type { BoardModel, FocusNeighborhood, PrNode, PrStatus } from '../worker/model.ts'

export type PrFocusState = {
  /** The PR in the middle, or null when there is nothing to focus. */
  focus: number | null
  /** Breadcrumb trail, oldest first; the last entry is the current focus. */
  history: number[]
}

export type PrFocusRenderOptions = {
  surface?: 'panel' | 'editor'
  signal?: AbortSignal
  /** Called after a node, crumb or the reset action changed the state. */
  onFocusChange?: () => void
  /** Called when the breadcrumb asks to leave the focus layout for the tree. */
  onShowTree?: () => void
  /** Called by a tail issue chip; the board switches to the Issue view and focuses it. */
  onIssueChip?: (number: number) => void
}

const MAX_HISTORY = 20
const NARROW_WIDTH = 480
const SVG_NS = 'http://www.w3.org/2000/svg'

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

/** First focus: the current branch's PR, then the newest open PR, else nothing. */
export function resolvePrFocus(model: BoardModel): number | null {
  const prs = model.prs
  if (prs.length === 0) return null

  const branch = model.currentBranch
  if (branch) {
    const onBranch = prs.filter((node) => node.headRef === branch)
    if (onBranch.length > 0) return newestByUpdated(onBranch).number
  }

  const open = prs.filter((node) => node.state === 'open')
  return open.length > 0 ? newestByUpdated(open).number : null
}

export function initialPrFocus(model: BoardModel): PrFocusState {
  const focus = resolvePrFocus(model)
  return { focus, history: focus === null ? [] : [focus] }
}

/** Keeps a stored focus valid after a refresh; falls back when its PR disappeared. */
export function ensurePrFocus(state: PrFocusState, model: BoardModel): void {
  const exists =
    state.focus !== null && model.prs.some((node) => node.number === state.focus)
  if (exists) return
  const focus = resolvePrFocus(model)
  state.focus = focus
  state.history = focus === null ? [] : [focus]
}

/** Moves the focus to a PR and appends it to the breadcrumb trail. */
export function focusPr(state: PrFocusState, number: number): void {
  if (state.focus === number) return
  state.focus = number
  state.history.push(number)
  if (state.history.length > MAX_HISTORY) state.history.shift()
}

/** Rewinds the trail to a crumb, which becomes the focus. */
export function jumpToCrumb(state: PrFocusState, index: number): void {
  const number = state.history[index]
  if (number === undefined) return
  state.history = state.history.slice(0, index + 1)
  state.focus = number
}

/** Clears the trail but stays on the current PR. */
export function resetPrFocus(state: PrFocusState, model: BoardModel): void {
  ensurePrFocus(state, model)
  state.history = state.focus === null ? [] : [state.focus]
}

function newestByUpdated(prs: PrNode[]): PrNode {
  return [...prs].sort((a, b) => {
    const byTime = b.updatedAt.localeCompare(a.updatedAt)
    return byTime !== 0 ? byTime : b.number - a.number
  })[0]
}

/**
 * The PR focus layout: crumbs on top, upstream / current / downstream side by
 * side, the closed issues as a separate tail group, and the minimap at the bottom.
 */
export function renderPrFocus(
  model: BoardModel,
  state: PrFocusState,
  options: PrFocusRenderOptions = {}
): HTMLElement {
  ensurePrFocus(state, model)

  const view = element('div', 'ghb-focus')
  view.dataset.surface = options.surface ?? 'editor'
  view.dataset.narrow = options.surface === 'panel' ? 'true' : 'false'

  const repaint = (): void => options.onFocusChange?.()
  const focused = state.focus === null ? undefined : byNumber(model).get(state.focus)

  view.append(crumbs(model, state, options, repaint))

  if (!focused) {
    view.append(focusEmpty(model, state, repaint))
    view.append(minimap(model, state, repaint))
    observeWidth(view, options.signal)
    return view
  }

  const neighbourhood = model.prFocus[String(focused.number)] ?? emptyNeighbourhood(focused.number)
  const main = element('div', 'ghb-focus-main')

  main.append(
    focusColumn('上游', neighbourhood.upstream, model, state, repaint, '没有上游 PR'),
    centerCard(focused),
    focusColumn('下游', neighbourhood.downstream, model, state, repaint, '没有下游 PR')
  )

  view.append(main)
  view.append(tailGroup(neighbourhood.tail, model, options.onIssueChip))
  view.append(minimap(model, state, repaint))
  observeWidth(view, options.signal)
  return view
}

function crumbs(
  model: BoardModel,
  state: PrFocusState,
  options: PrFocusRenderOptions,
  repaint: () => void
): HTMLElement {
  const bar = element('div', 'ghb-focus-crumbs')

  if (options.onShowTree) {
    const root = element('button', 'ghb-crumb', '关系图')
    root.type = 'button'
    root.title = '回到 PR 依赖树'
    root.addEventListener('click', () => options.onShowTree?.())
    bar.append(root)
  }

  const byNumberMap = byNumber(model)
  state.history.forEach((number, index) => {
    const node = byNumberMap.get(number)
    if (!node) return
    bar.append(element('span', 'ghb-crumb-sep', '›'))
    const crumb = element(
      'button',
      `ghb-crumb${index === state.history.length - 1 ? ' ghb-crumb--here' : ''}`,
      `#${number}`
    )
    crumb.type = 'button'
    crumb.title = node.title
    crumb.addEventListener('click', () => {
      jumpToCrumb(state, index)
      repaint()
    })
    bar.append(crumb)
  })

  const reset = element('button', 'ghb-focus-reset', '重置焦点')
  reset.type = 'button'
  reset.addEventListener('click', () => {
    resetPrFocus(state, model)
    repaint()
  })
  bar.append(reset)
  return bar
}

function focusEmpty(
  model: BoardModel,
  state: PrFocusState,
  repaint: () => void
): HTMLElement {
  const box = element('div', 'ghb-focus-empty')

  if (model.prs.length === 0) {
    box.append(
      element('p', 'ghb-focus-empty-title', '没有可以聚焦的 PR'),
      element(
        'p',
        'ghb-focus-empty-text',
        model.counts.hiddenPrs > 0
          ? `有 ${model.counts.hiddenPrs} 个已关闭或已合并的 PR 被隐藏，打开顶部的「显示已关闭」查看。`
          : '这个仓库目前没有 pull request。'
      )
    )
    return box
  }

  box.append(
    element('p', 'ghb-focus-empty-title', '没有打开的 PR 可作焦点'),
    element('p', 'ghb-focus-empty-text', '可以从下面的列表里挑一个 PR 作为焦点。')
  )

  const list = element('div', 'ghb-focus-picks')
  for (const node of model.prs) {
    const pick = element('button', 'ghb-focus-pick')
    pick.type = 'button'
    pick.append(
      element('span', 'ghb-focus-pick-number', `#${node.number}`),
      element('span', 'ghb-focus-pick-title', node.title),
      stateBadge(node)
    )
    pick.addEventListener('click', () => {
      focusPr(state, node.number)
      repaint()
    })
    list.append(pick)
  }
  box.append(list)
  return box
}

function focusColumn(
  label: string,
  numbers: number[],
  model: BoardModel,
  state: PrFocusState,
  repaint: () => void,
  emptyText: string
): HTMLElement {
  const column = element('div', 'ghb-focus-col')
  const head = element('div', 'ghb-focus-col-head')
  head.append(element('span', '', label), element('span', 'ghb-focus-count', String(numbers.length)))
  column.append(head)

  const byNumberMap = byNumber(model)
  const list = element('div', 'ghb-focus-list')
  for (const number of numbers) {
    const node = byNumberMap.get(number)
    if (!node) continue
    list.append(neighbourCard(node, state, repaint))
  }
  if (list.childElementCount === 0) list.append(element('div', 'ghb-focus-col-empty', emptyText))
  column.append(list)
  return column
}

function neighbourCard(node: PrNode, state: PrFocusState, repaint: () => void): HTMLElement {
  const card = element('button', 'ghb-focus-node')
  card.type = 'button'
  card.title = `把 #${node.number} 移到中间`

  const tag = element('div', 'ghb-focus-node-tag')
  tag.append(
    element('span', 'ghb-focus-node-number', `#${node.number}`),
    stateBadge(node)
  )

  card.append(
    tag,
    element('div', 'ghb-focus-node-title', node.title),
    element('div', 'ghb-focus-node-meta', `${node.baseRef} ← ${node.headRef}`)
  )
  card.addEventListener('click', () => {
    focusPr(state, node.number)
    repaint()
  })
  return card
}

function centerCard(node: PrNode): HTMLElement {
  const card = element('div', 'ghb-focus-center')
  card.setAttribute('role', 'button')
  card.tabIndex = 0
  card.title = `${node.url}（点击在 GitHub 打开）`
  card.setAttribute(
    'aria-label',
    `焦点 PR #${node.number} ${node.title}，${STATUS_LABELS[node.status]}`
  )

  const tag = element('div', 'ghb-focus-center-tag')
  tag.append(
    element('span', 'ghb-focus-center-number', `#${node.number}`),
    element('span', '', 'Pull Request'),
    stateBadge(node),
    reviewBadge(node)
  )

  const open = (): void => {
    void orca.shell?.openExternal(node.url)
  }

  const openLink = element('span', 'ghb-focus-open', '在 GitHub 打开')
  openLink.setAttribute('role', 'link')
  openLink.tabIndex = 0
  openLink.addEventListener('click', (event) => {
    event.stopPropagation()
    open()
  })
  openLink.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return
    event.preventDefault()
    open()
  })

  const meta = element('div', 'ghb-focus-center-meta')
  meta.append(
    element('span', 'ghb-focus-branch', `${node.baseRef} ← ${node.headRef}`),
    element('span', '', node.author ? node.author.name ?? node.author.login : '未指派'),
    element('span', '', `更新于 ${formatDate(node.updatedAt)}`),
    openLink
  )

  card.append(tag, element('h2', 'ghb-focus-center-title', node.title), meta)

  card.addEventListener('click', open)
  card.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return
    event.preventDefault()
    open()
  })

  return card
}

function tailGroup(
  issueNumbers: number[],
  model: BoardModel,
  onIssueChip?: (number: number) => void
): HTMLElement {
  const section = element('section', 'ghb-focus-tail')
  const head = element('div', 'ghb-focus-col-head')
  head.append(
    element('span', '', '尾部关联'),
    element('span', 'ghb-focus-count', String(issueNumbers.length))
  )
  section.append(head)

  const list = element('div', 'ghb-focus-tail-list')
  for (const number of issueNumbers) {
    const issue = model.issues.find((candidate) => candidate.number === number)
    const chip = element('button', 'ghb-focus-tail-chip')
    chip.type = 'button'
    chip.title = issue ? issue.title : `issue #${number}`
    chip.append(
      element('span', 'ghb-focus-tail-number', `#${number}`),
      element('span', 'ghb-focus-tail-title', issue?.title ?? '关联 issue'),
      element(
        'span',
        'ghb-focus-tail-kind',
        issue ? issueLabels(issue.workState) : 'issue'
      )
    )
    chip.addEventListener('click', () => {
      if (onIssueChip) {
        onIssueChip(number)
        return
      }
      void orca.shell?.openExternal(issue?.url ?? `${model.repo.url}/issues/${number}`)
    })
    list.append(chip)
  }
  if (list.childElementCount === 0) list.append(element('div', 'ghb-focus-col-empty', '没有关联 issue'))
  section.append(list)
  return section
}

function issueLabels(workState: 'todo' | 'in_progress' | 'in_review' | 'closed'): string {
  switch (workState) {
    case 'in_progress':
      return '进行中'
    case 'in_review':
      return '待评审'
    case 'closed':
      return '已关闭'
    default:
      return '待办'
  }
}

function minimap(model: BoardModel, state: PrFocusState, repaint: () => void): HTMLElement {
  const box = element('div', 'ghb-focus-minimap')
  const label = element('div', 'ghb-focus-minimap-label')
  label.append(
    element('b', '', '小地图'),
    element('span', '', `${model.prs.length} 个 PR`)
  )
  box.append(label)

  const svg = svgElement('svg')
  svg.setAttribute('role', 'img')
  svg.setAttribute('aria-label', '全部 PR 的小地图')

  const nodes = [...model.prs].sort((a, b) => a.number - b.number)
  const columns = Math.max(1, Math.min(6, Math.ceil(Math.sqrt(nodes.length || 1))))
  const rows = Math.max(1, Math.ceil(nodes.length / columns))
  const width = 640
  const rowHeight = 20
  const height = Math.max(64, 18 + rows * rowHeight)
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`)
  svg.setAttribute('preserveAspectRatio', 'xMidYMid meet')

  const positions = new Map<number, { x: number; y: number }>()
  const columnWidth = width / columns
  nodes.forEach((node, index) => {
    const column = index % columns
    const row = Math.floor(index / columns)
    positions.set(node.number, {
      x: columnWidth * column + columnWidth / 2,
      y: 14 + row * rowHeight
    })
  })

  const visible = new Set(nodes.map((node) => node.number))
  for (const edge of model.edges) {
    if (edge.kind !== 'stack' && edge.kind !== 'same_issue') continue
    if (!visible.has(edge.from) || !visible.has(edge.to)) continue
    const from = positions.get(edge.from)
    const to = positions.get(edge.to)
    if (!from || !to) continue
    const path = svgElement('path')
    path.setAttribute('class', `ghb-focus-mm-edge ghb-focus-mm-edge--${edge.kind}`)
    path.setAttribute('fill', 'none')
    path.setAttribute('d', `M ${from.x} ${from.y} Q ${(from.x + to.x) / 2} ${(from.y + to.y) / 2} ${to.x} ${to.y}`)
    svg.append(path)
  }

  for (const node of nodes) {
    const position = positions.get(node.number)
    if (!position) continue
    const group = svgElement('g')
    group.setAttribute('class', 'ghb-focus-mm-node')
    group.setAttribute('role', 'button')
    group.setAttribute('tabindex', '0')
    group.setAttribute('aria-label', `把 PR #${node.number} ${node.title} 移到中间`)
    group.dataset.pr = String(node.number)
    if (node.number === state.focus) group.classList.add('ghb-focus-mm-node--here')

    if (node.number === state.focus) {
      const ring = svgElement('circle')
      ring.setAttribute('class', 'ghb-focus-mm-ring')
      ring.setAttribute('cx', String(position.x))
      ring.setAttribute('cy', String(position.y))
      ring.setAttribute('r', '7')
      group.append(ring)
    }

    const dot = svgElement('circle')
    dot.setAttribute('class', 'ghb-focus-mm-dot')
    dot.setAttribute('cx', String(position.x))
    dot.setAttribute('cy', String(position.y))
    dot.setAttribute('r', '4')
    group.append(dot)

    const text = svgElement('text')
    text.setAttribute('x', String(position.x + 8))
    text.setAttribute('y', String(position.y + 2.5))
    text.textContent = `#${node.number}`
    group.append(text)

    const go = (): void => {
      focusPr(state, node.number)
      repaint()
    }
    group.addEventListener('click', go)
    group.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return
      event.preventDefault()
      go()
    })
    svg.append(group)
  }

  box.append(svg)
  return box
}

function stateBadge(node: PrNode): HTMLElement {
  const badge = element('span', 'ghb-focus-state', STATUS_LABELS[node.status])
  badge.dataset.value = node.status
  return badge
}

function reviewBadge(node: PrNode): HTMLElement {
  const badge = element('span', 'ghb-focus-state', REVIEW_LABELS[node.reviewState])
  badge.dataset.value = node.reviewState
  return badge
}

function emptyNeighbourhood(focus: number): FocusNeighborhood {
  return { focus, upstream: [], downstream: [], tail: [] }
}

function byNumber(model: BoardModel): Map<number, PrNode> {
  return new Map(model.prs.map((node) => [node.number, node]))
}

function formatDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '未知时间'
  return date.toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' })
}

function observeWidth(view: HTMLElement, signal?: AbortSignal): void {
  const apply = (): void => {
    if (!view.isConnected || view.clientWidth <= 0) return
    const value = view.clientWidth < NARROW_WIDTH ? 'true' : 'false'
    if (view.dataset.narrow !== value) view.dataset.narrow = value
  }
  // Deferred to a frame so the layout change does not loop back into the observer.
  let scheduled = false
  const schedule = (): void => {
    if (scheduled) return
    scheduled = true
    const run = (): void => {
      scheduled = false
      apply()
    }
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run)
    else queueMicrotask(run)
  }
  if (typeof ResizeObserver === 'function') {
    // Watch the frame; the focus root itself changes height when it reflows.
    const observer = new ResizeObserver(schedule)
    observer.observe(document.body)
    signal?.addEventListener('abort', () => observer.disconnect())
  }
  apply()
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
