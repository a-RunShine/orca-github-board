import type { BoardModel, IssueNode, IssueWorkState, PrNode } from '../worker/model.ts'
import type { BoardSurface } from './board.ts'
import { element, round, svgElement } from './dom.ts'
import { issueRelations } from './issue-relations.ts'
import {
  groupTitleByIssue,
  issueDisplayId,
  labelChip,
  openIssueTarget,
  peopleText
} from './issue-shared.ts'
import { ISSUE_WORK_STATE_LABELS, PR_STATUS_LABELS } from './labels.ts'

/**
 * Where the issue focus view is looking. `history` is the breadcrumb trail: the
 * last entry is always the current focus, and going back drops the last entry.
 */
export type IssueFocusState = { focus: number | null; history: number[] }

/** The most recently updated open issue; falls back to the newest issue of any state. */
export function defaultIssueFocus(model: BoardModel): number | null {
  let best: IssueNode | null = null
  for (const issue of model.issues) {
    if (issue.state !== 'open') continue
    if (!best || isNewer(issue, best)) best = issue
  }
  if (!best) {
    for (const issue of model.issues) {
      if (!best || isNewer(issue, best)) best = issue
    }
  }
  return best ? best.number : null
}

/** A focus state for a freshly opened layout: the preferred issue when visible. */
export function createIssueFocusState(
  model: BoardModel,
  preferred: number | null = null
): IssueFocusState {
  const focus =
    preferred !== null && hasIssue(model, preferred) ? preferred : defaultIssueFocus(model)
  return { focus, history: focus === null ? [] : [focus] }
}

/** Moves the focus to another visible issue and appends it to the breadcrumb trail. */
export function focusIssue(
  state: IssueFocusState,
  model: BoardModel,
  number: number
): IssueFocusState {
  if (!hasIssue(model, number)) return state
  if (state.focus === number) return state
  return { focus: number, history: [...state.history, number] }
}

/** Returns to the previous focus, dropping the last breadcrumb. */
export function focusBack(state: IssueFocusState): IssueFocusState {
  if (!canGoBack(state)) return state
  const history = state.history.slice(0, -1)
  return { focus: history[history.length - 1], history }
}

export function canGoBack(state: IssueFocusState): boolean {
  return state.history.length > 1
}

/**
 * Repairs a state whose focus disappeared after a refresh (for example a newly
 * closed issue while closed items are hidden) by falling back to the default.
 */
export function normalizeIssueFocus(model: BoardModel, state: IssueFocusState): IssueFocusState {
  if (state.focus !== null && hasIssue(model, state.focus)) return state
  return createIssueFocusState(model)
}

export function hasIssue(model: BoardModel, number: number): boolean {
  return model.issues.some((issue) => issue.number === number)
}

function isNewer(candidate: IssueNode, current: IssueNode): boolean {
  const byTime = candidate.updatedAt.localeCompare(current.updatedAt)
  if (byTime !== 0) return byTime > 0
  return candidate.number < current.number
}

// --- rendering ---

const NARROW_WIDTH = 480

const RELATION_COLORS = {
  parent: '#5f7d9b',
  blocks: '#b4573a',
  closes: '#7a5fa8'
} as const

export type IssueFocusOptions = {
  surface: BoardSurface
  showClosed: boolean
  signal?: AbortSignal
  /** Fires after the focus changes, so a host can persist the state (T7). */
  onStateChange?: (state: IssueFocusState) => void
  /** Shows the "退出聚焦" action when the host can switch back to the tree layout. */
  onExit?: () => void
  /** Lets the host own the back step, so history stays in the shared view state. */
  onBack?: () => void
  /** Called by a tail PR card; the board switches to the PR view and focuses it. */
  onPrChip?: (number: number) => void
}

/**
 * The issue focus layout: the focused issue in the middle, its upstream issues on
 * one side, downstream issues on the other, and the PRs that close it in a
 * separate tail strip. Every card opens GitHub; only a card's 聚焦 button moves
 * the focus. Breadcrumbs walk back through the focus history.
 */
export function renderIssueFocus(
  model: BoardModel,
  state: IssueFocusState,
  options: IssueFocusOptions
): HTMLElement {
  const root = element('div', 'ghb-focus ghb-issue-focus')
  root.dataset.surface = options.surface
  root.dataset.narrow = options.surface === 'panel' ? 'true' : 'false'

  if (state.focus === null || !hasIssue(model, state.focus)) {
    const repaired = createIssueFocusState(model)
    state.focus = repaired.focus
    state.history = repaired.history
  }

  const byNumber = new Map(model.issues.map((issue) => [issue.number, issue]))
  const prByNumber = new Map(model.prs.map((pr) => [pr.number, pr]))
  const featureByIssue = groupTitleByIssue(model)

  const apply = (next: IssueFocusState): void => {
    const valid =
      next.focus !== null && byNumber.has(next.focus) ? next : createIssueFocusState(model)
    const changed = valid.focus !== state.focus
    state.focus = valid.focus
    state.history = valid.history
    if (changed) options.onStateChange?.(state)
    paint()
  }

  const moveTo = (number: number): void => {
    apply(focusIssue(state, model, number))
  }

  const paint = (): void => {
    root.replaceChildren()
    const focused = state.focus === null ? undefined : byNumber.get(state.focus)
    if (!focused) {
      root.append(emptyView(options))
      return
    }
    root.append(crumbs(model, state, byNumber, featureByIssue, apply, options))
    root.append(mainColumns(model, focused, byNumber, featureByIssue, moveTo))
    if (model.source !== 'local' || model.prs.length > 0) {
      root.append(tailStrip(model, focused, prByNumber, options))
    }
    root.append(minimap(model, focused.number, featureByIssue, moveTo))
  }

  paint()

  // Resize callbacks are deferred to a frame so a layout change they cause cannot
  // feed straight back into the observer (the browser reports that as a loop).
  const applyNarrow = (): void => {
    if (!root.isConnected || root.clientWidth <= 0) return
    const value = root.clientWidth < NARROW_WIDTH ? 'true' : 'false'
    if (root.dataset.narrow !== value) root.dataset.narrow = value
  }
  let narrowScheduled = false
  const scheduleNarrow = (): void => {
    if (narrowScheduled) return
    narrowScheduled = true
    const run = (): void => {
      narrowScheduled = false
      applyNarrow()
    }
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run)
    else queueMicrotask(run)
  }

  if (typeof ResizeObserver === 'function') {
    // Watch the frame, not this render's own root: the layout flip resizes the
    // root (one grid column instead of three) and must not feed its observer.
    const observer = new ResizeObserver(scheduleNarrow)
    observer.observe(document.body)
    options.signal?.addEventListener('abort', () => observer.disconnect())
  }
  queueMicrotask(applyNarrow)

  return root
}

function emptyView(options: IssueFocusOptions): HTMLElement {
  const box = element('div', 'ghb-focus-empty-view')
  box.append(
    element('p', 'ghb-empty-title', '没有可聚焦的 issue'),
    element(
      'p',
      'ghb-empty-text',
      options.showClosed
        ? '这个仓库目前还没有 issue。'
        : '还没有 open issue；打开顶部的「显示已关闭」可以查看已关闭的 issue。'
    )
  )
  return box
}

function crumbs(
  model: BoardModel,
  state: IssueFocusState,
  byNumber: Map<number, IssueNode>,
  featureByIssue: Map<number, string>,
  apply: (state: IssueFocusState) => void,
  options: IssueFocusOptions
): HTMLElement {
  const bar = element('div', 'ghb-focus-crumbs')

  const back = element('button', 'ghb-focus-back ghb-action', '← 返回')
  back.type = 'button'
  back.disabled = !canGoBack(state)
  back.title = canGoBack(state) ? '回到上一个焦点' : '已经在起点'
  back.addEventListener('click', () => {
    if (options.onBack) options.onBack()
    else apply(focusBack(state))
  })
  bar.append(back)

  const trail = element('nav', 'ghb-focus-trail')
  trail.setAttribute('aria-label', '焦点历史')
  let first = true
  state.history.forEach((number, index) => {
    const issue = byNumber.get(number)
    if (!issue) return
    if (!first) trail.append(element('span', 'ghb-crumb-sep', '›'))
    first = false
    const current = number === state.focus
    const displayId = issueDisplayId(issue)
    const feature = featureLabel(model, featureByIssue, number)
    const label = feature ? `${displayId} (${feature})` : displayId
    const button = element('button', `ghb-crumb${current ? ' here' : ''}`, label)
    button.type = 'button'
    button.title = feature ? `[${feature}] ${displayId} ${issue.title}` : issue.title
    if (current) button.setAttribute('aria-current', 'page')
    button.addEventListener('click', () => {
      const history = state.history.slice(0, index + 1)
      apply({ focus: history[history.length - 1] ?? null, history })
    })
    trail.append(button)
  })
  bar.append(trail)

  if (options.onExit) {
    const exit = element('button', 'ghb-focus-exit ghb-action', '退出聚焦')
    exit.type = 'button'
    exit.title = '回到 Issue 依赖树'
    exit.addEventListener('click', () => options.onExit?.())
    bar.append(exit)
  }
  return bar
}

function mainColumns(
  model: BoardModel,
  focused: IssueNode,
  byNumber: Map<number, IssueNode>,
  featureByIssue: Map<number, string>,
  moveTo: (number: number) => void
): HTMLElement {
  const grid = element('div', 'ghb-focus-main')
  const neighbourhood = model.issueFocus[String(focused.number)]
  const roles = relationRoles(model, focused.number)

  grid.append(
    relationColumn(
      model,
      'up',
      '上游',
      neighbourhood?.upstream ?? [],
      roles.up,
      byNumber,
      featureByIssue,
      moveTo
    ),
    centerColumn(model, focused, featureByIssue.get(focused.number)),
    relationColumn(
      model,
      'down',
      '下游',
      neighbourhood?.downstream ?? [],
      roles.down,
      byNumber,
      featureByIssue,
      moveTo
    )
  )
  return grid
}

function relationRoles(model: BoardModel, number: number): {
  up: Map<number, string[]>
  down: Map<number, string[]>
} {
  const up = new Map<number, string[]>()
  const down = new Map<number, string[]>()
  const add = (map: Map<number, string[]>, target: number, role: string): void => {
    const list = map.get(target) ?? []
    if (!list.includes(role)) list.push(role)
    map.set(target, list)
  }
  const relations = issueRelations(model, number)

  if (relations.parent !== null) add(up, relations.parent, '父 issue')
  for (const blocker of relations.blockedBy) add(up, blocker, '阻塞它的 issue')
  for (const child of relations.children) add(down, child, '子 issue')
  for (const blocked of relations.blocking) add(down, blocked, '被它阻塞')
  return { up, down }
}

function relationColumn(
  model: BoardModel,
  side: 'up' | 'down',
  title: string,
  numbers: number[],
  roles: Map<number, string[]>,
  byNumber: Map<number, IssueNode>,
  featureByIssue: Map<number, string>,
  moveTo: (number: number) => void
): HTMLElement {
  const column = element('section', 'ghb-focus-col')
  column.dataset.side = side

  const visible = numbers.filter((number) => byNumber.has(number))
  const hidden = numbers.length - visible.length

  const head = element('header', 'ghb-focus-col-head')
  head.append(
    element('span', '', title),
    element('span', 'ghb-focus-count', String(visible.length))
  )
  column.append(head)

  const list = element('div', 'ghb-focus-list')
  if (visible.length === 0) {
    list.append(
      element(
        'p',
        'ghb-focus-empty',
        hidden > 0
          ? `${title}的 issue 已隐藏；打开「显示已关闭」查看`
          : `没有${title} issue`
      )
    )
  } else {
    for (const number of visible) {
      const issue = byNumber.get(number)
      if (!issue) continue
      list.append(issueCard(model, issue, roles.get(number) ?? [], featureByIssue, moveTo))
    }
  }
  column.append(list)
  return column
}

/** A card click moves the focus (spec 46); GitHub or local file stays reachable through this action. */
function openButton(issue: IssueNode, workspaceId?: string): HTMLButtonElement {
  const isLocal = Boolean(issue.localPath)
  const button = element('button', 'ghb-focus-open', isLocal ? '打开文件' : '在 GitHub 打开')
  button.type = 'button'
  button.title = issue.localPath || issue.url
  button.addEventListener('click', (event) => {
    event.stopPropagation()
    openIssueTarget(issue, workspaceId)
  })
  button.addEventListener('keydown', (event) => {
    event.stopPropagation()
  })
  return button
}

function issueCard(
  model: BoardModel,
  issue: IssueNode,
  roles: string[],
  featureByIssue: Map<number, string>,
  moveTo: (number: number) => void
): HTMLElement {
  const displayId = issueDisplayId(issue)
  const feature = featureLabel(model, featureByIssue, issue.number)
  const card = element('div', 'ghb-focus-node')
  card.dataset.issue = String(issue.number)
  card.setAttribute('role', 'button')
  card.tabIndex = 0
  card.title = `把 ${feature ? `[${feature}] ` : ''}${displayId} 移到中间`
  card.setAttribute(
    'aria-label',
    `把 ${displayId} ${issue.title} 移到中间，${ISSUE_WORK_STATE_LABELS[issue.workState]}`
  )
  card.style.boxShadow = `inset 2px 0 0 ${roleColor(roles)}`

  const move = (): void => moveTo(issue.number)
  card.addEventListener('click', move)
  card.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return
    event.preventDefault()
    move()
  })

  const tag = element('div', 'ghb-focus-node-tag')
  tag.append(element('span', 'ghb-focus-num', displayId))
  if (roles.length > 0) {
    tag.append(element('span', 'ghb-crumb-sep', '·'))
    tag.append(element('span', '', roles.join(' · ')))
  }
  card.append(tag, element('div', 'ghb-focus-node-title', issue.title))

  const meta = element('div', 'ghb-focus-node-meta')
  meta.append(workStateBadge(issue.workState))
  if (model.source !== 'local' || issue.assignees.length > 0) {
    meta.append(element('span', 'ghb-focus-people', peopleText(issue.assignees)))
  }
  meta.append(openButton(issue, model.workspaceId))
  card.append(meta)
  return card
}

function centerColumn(model: BoardModel, issue: IssueNode, feature?: string): HTMLElement {
  const isLocal = model.source === 'local'
  const displayId = issueDisplayId(issue)
  const column = element('section', 'ghb-focus-col')
  column.dataset.side = 'center'

  const head = element('header', 'ghb-focus-col-head')
  head.append(element('span', '', '焦点'), element('span', 'ghb-focus-count', '1'))
  column.append(head)

  const card = element('article', 'ghb-focus-card')
  card.dataset.issue = String(issue.number)
  card.setAttribute('aria-label', `焦点 issue ${displayId} ${issue.title}`)

  const tag = element('div', 'ghb-focus-card-tag')
  tag.append(
    element('span', 'ghb-focus-num', displayId),
    element('span', '', isLocal && feature ? feature : 'Issue')
  )
  const title = element('h2', 'ghb-focus-card-title', issue.title)

  const labels = element('div', 'ghb-focus-card-labels')
  for (const label of issue.labels.slice(0, 3)) labels.append(labelChip(label.name, label.color))
  if (issue.labels.length > 3) {
    labels.append(element('span', 'ghb-label-more', `+${issue.labels.length - 3}`))
  }

  const meta = element('div', 'ghb-focus-card-meta')
  meta.append(workStateBadge(issue.workState))
  if (!isLocal || issue.assignees.length > 0) {
    meta.append(element('span', 'ghb-focus-people', peopleText(issue.assignees)))
  }
  const progress = issue.subIssueProgress
  if (progress && progress.total > 0) {
    meta.append(
      element(
        'span',
        'ghb-focus-progress',
        isLocal ? `验收 ${progress.done}/${progress.total}` : `子 issue ${progress.done}/${progress.total}`
      )
    )
  }

  card.append(tag, title, labels, meta, openButton(issue, model.workspaceId))
  column.append(card)
  return column
}

function tailStrip(
  model: BoardModel,
  focused: IssueNode,
  prByNumber: Map<number, PrNode>,
  options: IssueFocusOptions
): HTMLElement {
  const numbers = model.issueFocus[String(focused.number)]?.tail ?? []
  const prs = numbers
    .map((number) => prByNumber.get(number))
    .filter((pr): pr is PrNode => pr !== undefined)
  const hidden = numbers.length - prs.length

  const section = element('section', 'ghb-focus-tail')
  const head = element('header', 'ghb-focus-col-head')
  head.append(
    element('span', '', '尾部关联'),
    element('span', 'ghb-focus-count', String(prs.length))
  )
  section.append(head)

  const list = element('div', 'ghb-focus-tail-list')
  if (prs.length === 0) {
    list.append(
      element(
        'p',
        'ghb-focus-empty',
        hidden > 0
          ? '会关闭它的 PR 已关闭或已合并并隐藏；打开「显示已关闭」查看'
          : options.showClosed
            ? '没有会关闭它的 PR'
            : '没有会关闭它的 open PR'
      )
    )
  } else {
    for (const pr of prs) list.append(prCard(pr, options.onPrChip))
  }
  section.append(list)
  return section
}

function prCard(pr: PrNode, onPrChip?: (number: number) => void): HTMLElement {
  const card = element('div', 'ghb-focus-node ghb-focus-pr')
  card.dataset.pr = String(pr.number)
  card.setAttribute('role', 'button')
  card.tabIndex = 0
  card.title = onPrChip ? `在抽屉内打开 PR #${pr.number}` : pr.url
  card.setAttribute(
    'aria-label',
    `PR #${pr.number} ${pr.title}，${PR_STATUS_LABELS[pr.status]}`
  )
  card.style.boxShadow = `inset 2px 0 0 ${RELATION_COLORS.closes}`

  const open = (): void => {
    if (onPrChip) onPrChip(pr.number)
    else void orca.shell?.openExternal(pr.url)
  }
  card.addEventListener('click', open)
  card.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return
    event.preventDefault()
    open()
  })

  const tag = element('div', 'ghb-focus-node-tag')
  tag.append(
    element('span', 'ghb-focus-num', `#${pr.number}`),
    element('span', 'ghb-crumb-sep', '·'),
    element('span', '', '会关闭它')
  )
  const meta = element('div', 'ghb-focus-node-meta')
  meta.append(
    prStatusBadge(pr.status),
    element('span', 'ghb-focus-people', pr.author ? personName(pr.author) : '未知作者')
  )
  card.append(tag, element('div', 'ghb-focus-node-title', pr.title), meta)
  return card
}

function minimap(
  model: BoardModel,
  focusNumber: number,
  featureByIssue: Map<number, string>,
  moveTo: (number: number) => void
): HTMLElement {
  const width = 640
  const height = 100
  const states: IssueWorkState[] = ['todo', 'in_progress', 'in_review', 'closed']
  const positions = new Map<number, { x: number; y: number }>()

  states.forEach((state, columnIndex) => {
    const issues = model.issues.filter((issue) => issue.workState === state)
    if (issues.length === 0) return
    const x = 60 + columnIndex * ((width - 120) / (states.length - 1))
    const gap = issues.length === 1 ? 0 : Math.min(16, (height - 30) / (issues.length - 1))
    issues.forEach((issue, row) => {
      positions.set(issue.number, {
        x,
        y: issues.length === 1 ? height / 2 : 15 + row * gap
      })
    })
  })

  const svg = svgElement('svg')
  svg.setAttribute('class', 'ghb-minimap-svg')
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`)
  svg.setAttribute('preserveAspectRatio', 'xMidYMid meet')
  svg.setAttribute('role', 'img')
  svg.setAttribute('aria-label', '所有 issue 的缩略位置，标出当前焦点')

  for (const edge of model.edges) {
    if (edge.kind !== 'parent' && edge.kind !== 'blocks') continue
    const from = positions.get(edge.from)
    const to = positions.get(edge.to)
    if (!from || !to) continue
    const path = svgElement('path')
    path.setAttribute('class', `ghb-mm-edge ghb-mm-edge--${edge.kind}`)
    path.setAttribute('d', `M ${round(from.x)} ${round(from.y)} L ${round(to.x)} ${round(to.y)}`)
    svg.append(path)
  }

  for (const issue of model.issues) {
    const point = positions.get(issue.number)
    if (!point) continue
    const displayId = issueDisplayId(issue)
    const feature = featureLabel(model, featureByIssue, issue.number)
    const group = svgElement('g')
    group.setAttribute('class', `ghb-mm-node${issue.number === focusNumber ? ' focus' : ''}`)
    group.setAttribute('role', 'button')
    group.setAttribute('tabindex', '0')
    group.setAttribute('aria-label', `把 ${displayId} ${issue.title} 移到中间`)
    const title = svgElement('title')
    title.textContent = `${feature ? `[${feature}] ` : ''}${displayId} ${issue.title}`
    group.append(title)

    if (issue.number === focusNumber) {
      const ring = svgElement('circle')
      ring.setAttribute('class', 'ghb-mm-ring')
      ring.setAttribute('cx', String(round(point.x)))
      ring.setAttribute('cy', String(round(point.y)))
      ring.setAttribute('r', '7.6')
      group.append(ring)
    }

    const dot = svgElement('circle')
    dot.setAttribute('cx', String(round(point.x)))
    dot.setAttribute('cy', String(round(point.y)))
    dot.setAttribute('r', '4.2')
    group.append(dot)

    const text = svgElement('text')
    text.setAttribute('x', String(round(point.x + 7)))
    text.setAttribute('y', String(round(point.y + 2)))
    text.textContent = displayId.startsWith('#') ? displayId.slice(1) : displayId
    group.append(text)

    const go = (): void => moveTo(issue.number)
    group.addEventListener('click', go)
    group.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return
      event.preventDefault()
      go()
    })
    svg.append(group)
  }

  const box = element('div', 'ghb-minimap')
  const label = element('div', 'ghb-minimap-label')
  label.append(element('b', '', '小地图'), document.createTextNode(`${positions.size} 个节点`))
  box.append(label, svg)
  return box
}

function workStateBadge(state: IssueWorkState): HTMLElement {
  return element('span', `ghb-work-state ghb-state-${state}`, ISSUE_WORK_STATE_LABELS[state])
}

function prStatusBadge(status: PrNode['status']): HTMLElement {
  const badge = element('span', 'ghb-pr-state', PR_STATUS_LABELS[status])
  badge.dataset.value = status
  return badge
}

function featureLabel(
  model: BoardModel,
  featureByIssue: Map<number, string>,
  issueNumber: number
): string | undefined {
  return model.source === 'local' && model.issueGroups.length > 1
    ? featureByIssue.get(issueNumber)
    : undefined
}

function roleColor(roles: string[]): string {
  if (roles.some((role) => role.includes('阻塞'))) return RELATION_COLORS.blocks
  return RELATION_COLORS.parent
}

function personName(person: { login: string; name: string | null }): string {
  return person.name ?? person.login
}
