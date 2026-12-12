import type { BoardModel, IssueGroup, IssueNode } from '../worker/model.ts'
import type { BoardSurface } from './board.ts'
import { element, round, svgElement, svgPath } from './dom.ts'
import {
  addRelationChip,
  appendIssuePeople,
  appendIssueProgress,
  epicRoot,
  groupDocButton,
  isWidePage,
  issueDisplayId,
  issueTooltip,
  labelChip,
  localGroupEmptyText,
  NARROW_WIDTH,
  openIssueTarget,
  openReference,
  watchBodyWidth
} from './issue-shared.ts'
import { ISSUE_WORK_STATE_LABELS, issueEmptyText } from './labels.ts'
import {
  laneX,
  orthoPath,
  planRail,
  RAIL_LABEL_X,
  RAIL_NODE_X,
  RAIL_START_X,
  RAIL_WIDTH,
  visibleBlocks,
  type RailBlock,
  type RailPlacement
} from './rail.ts'

export type IssueViewOptions = {
  surface: BoardSurface
  showClosed: boolean
  signal?: AbortSignal
  /** Wide Issue tree: draw only the active row's blocking edges (原型 B). */
  lines?: boolean
  /** Wide Issue tree: draw every blocking edge in the right-hand rail (原型 C). */
  rail?: boolean
  /** The row whose lines stay visible while scrolling, restored from storage. */
  pinned?: number | null
  /** Called by the row's 钉住 button; the board remembers the choice, without a repaint. */
  onPinChange?: (number: number | null) => void
  /** Called by a row's 聚焦 button; the board switches to the focus layout. */
  onFocus?: (number: number) => void
  /** Called by a row click/keyboard in GitHub mode; the board opens the 详情抽屉. */
  onIssueOpen?: (issue: IssueNode) => void
  /** Called by a row's PR chip; the board switches to the PR view and focuses it. */
  onPrChip?: (number: number) => void
  /** Groups the user collapsed; keys are `epic:<root>`, feature keys, or `orphan`. Default: all expanded. */
  collapsedGroups?: Set<string>
  /** Called when a group head toggles; the board persists it per workspace. */
  onToggleGroup?: (key: string) => void
}

/**
 * Where a curve meets a row. The stylesheet reserves 76px of left padding on a
 * wide, lines-on row (12px base + 64px gutter), so 68px stays inside it.
 */
const LINE_END_X = 68
/** Per-edge control x in the incoming and outgoing bands, so edges don't share one curve. */
const IN_BAND = [34, 46] as const
const OUT_BAND = [50, 60] as const

/** A direct relation from one issue to another, as shown by the inline chips. */
type RelationKind = 'in' | 'out' | 'duplicate' | 'related'

type RelationIndex = Map<number, Map<number, RelationKind>>

type RowInteractions = {
  hover(number: number | null): void
  focus(number: number | null): void
  /** Scrolls to a row and highlights it; a hidden target opens on GitHub instead. */
  jump(number: number): void
  /** The row the lines belong to: the pinned row wins over hover / focus. */
  active(): number | null
  pinned(): number | null
  /** Pins this row, or unpins it when it is already the pinned one. */
  togglePin(number: number): void
  /** Esc clears the pin without moving focus. */
  clearPin(): void
  /** Paints the current row state; setup calls it once to restore a stored pin. */
  apply(): void
}

type InteractionOptions = {
  pinned: number | null
  onPinChange?: (number: number | null) => void
  /** Schedules a line repaint; hover, focus and pin changes call it. */
  repaint(): void
}

/**
 * Renders the issue dependency tree: grouped by epic / parent issue, children
 * indented. Relations stay local to each row as chips; the only lines are the
 * optional wide-page ones around a hovered or pinned row (原型 B), never global.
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

  // The line layer is always present but stays empty unless the toggle is on and
  // the page is wide; an empty SVG paints nothing.
  const layer = svgElement('svg')
  layer.setAttribute('class', 'ghb-tree-layer')
  layer.setAttribute('aria-hidden', 'true')

  // The rail is a separate right-hand column, not part of any row. It only
  // appears when the toggle is on, the page is wide, and there is at least one
  // visible blocking edge; a rail with no edges would just reserve dead space.
  const railBlocks = options.rail === true ? visibleBlocks(model.edges, byNumber.keys()) : []
  const railWanted = railBlocks.length > 0
  let railOn = railWanted && isWidePage()
  const rail = element('div', 'ghb-rail')
  rail.hidden = !railOn
  const railSvg = svgElement('svg', 'ghb-rail-svg')
  railSvg.setAttribute('aria-hidden', 'true')
  rail.append(railSvg)

  // `paint` is assigned once the layer and rows exist; the interactions only
  // schedule through this indirection, so they can be created first.
  let paint = (): void => {}
  const interactions = createRowInteractions(content, model, {
    // A stored pin is only meaningful while the lines it belongs to are on.
    pinned: options.lines === true ? (options.pinned ?? null) : null,
    onPinChange: options.onPinChange,
    repaint: () => paint()
  })

  const grouped = new Set<number>()
  for (const group of model.issueGroups) {
    content.append(renderGroup(group, byNumber, model, grouped, options, interactions))
  }

  const leftovers = model.issues.filter((issue) => !grouped.has(issue.number))
  if (leftovers.length > 0) {
    content.append(renderLeftovers(leftovers, byNumber, model, grouped, options, interactions))
  }

  if (model.issues.length === 0 && model.issueGroups.length === 0) {
    content.append(emptyState(model, options))
  }

  content.append(layer)
  // The rail stays in the DOM when its toggle is on, so resizing from narrow to
  // wide can reveal it; `hidden` and the wide flag do the actual gating.
  if (railWanted) content.append(rail)
  tree.append(content)
  view.append(tree)
  view.dataset.lines = options.lines === true ? 'true' : 'false'
  view.dataset.rail = railOn ? 'true' : 'false'

  // The legend describes what is actually drawn: a persisted toggle on a narrow
  // page must not advertise lines or a rail the layout is not showing.
  const legend = element('p', 'ghb-issue-legend')
  const updateLegend = (): void => {
    const linesOn = options.lines === true && isWidePage()
    const text = linesOn
      ? '红色线 = 谁阻塞它 · 蓝色线 = 它阻塞谁 · 每次只画悬停或钉住的那一行 · 钉住后滚动时线不消失'
      : '红色 chip = 被 #x 阻塞 · 蓝色 chip = 阻塞 #x · 灰色 chip = 重复 / 相关 · 悬停或聚焦一行高亮相关行'
    legend.textContent = railOn
      ? `${text} · 依赖轨道 = 所有阻塞边，悬停一行高亮它的边`
      : text
  }
  updateLegend()
  view.append(legend)

  const deferred = (run: () => void): (() => void) => {
    let queued = false
    return () => {
      if (queued) return
      queued = true
      const fire = (): void => {
        queued = false
        run()
      }
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(fire)
      else queueMicrotask(fire)
    }
  }

  paint = deferred(() => {
    paintActiveLines(layer, content, byNumber, interactions.active(), options.lines === true)
    if (railOn) paintRail(railSvg, content, railBlocks, interactions.active())
  })

  // Rows change height when the window reflows; repaint after layout, from a
  // frame, so the layer itself cannot feed back into the observation.
  if (typeof ResizeObserver === 'function') {
    const contentObserver = new ResizeObserver(() => paint())
    contentObserver.observe(content)
    options.signal?.addEventListener('abort', () => contentObserver.disconnect())
  }

  // A restored pin paints its lines, and also needs its row state: apply() sets
  // data-pinned / data-active / data-dim once the rows exist, before the paint.
  if (options.lines === true) interactions.apply()

  // The width check watches the frame, the one box this render never mutates,
  // so flipping the layout cannot feed back into its own observation.
  const measure = (): void => {
    if (!view.isConnected || view.clientWidth <= 0) return
    const narrowValue = view.clientWidth < NARROW_WIDTH ? 'true' : 'false'
    if (view.dataset.narrow !== narrowValue) view.dataset.narrow = narrowValue
    const wide = isWidePage()
    const nextRailOn = railWanted && wide
    if (nextRailOn !== railOn) {
      railOn = nextRailOn
      rail.hidden = !railOn
      view.dataset.rail = railOn ? 'true' : 'false'
      if (!railOn) railSvg.replaceChildren()
    }
    const wideValue = wide ? 'true' : 'false'
    if (view.dataset.wide !== wideValue) view.dataset.wide = wideValue
    // The legend and the gutter both follow the effective wide mode.
    updateLegend()
    paint()
  }
  // Measure first, so the gutter flag is set before the first paint frame.
  watchBodyWidth(measure, options.signal)
  paint()

  // Esc releases the pin while this tree is mounted; a fresh render adds a new one.
  if (options.lines === true) {
    const onKeydown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') interactions.clearPin()
    }
    document.addEventListener('keydown', onKeydown)
    options.signal?.addEventListener('abort', () =>
      document.removeEventListener('keydown', onKeydown)
    )
  }

  return view
}

function renderGroup(
  group: IssueGroup,
  byNumber: Map<number, IssueNode>,
  model: BoardModel,
  grouped: Set<number>,
  options: IssueViewOptions,
  interactions: RowInteractions
): HTMLElement {
  const section = element('section', 'ghb-issue-group')
  section.dataset.kind = group.kind
  section.dataset.key = group.key

  const collapsed = options.collapsedGroups?.has(group.key) === true
  if (collapsed) section.dataset.collapsed = 'true'
  const toggle = (): void => {
    options.onToggleGroup?.(group.key)
  }

  const head = element('div', 'ghb-issue-group-head')
  const rootNumber = group.kind === 'epic' ? epicRoot(group.key) : null
  const rootIssue = rootNumber === null ? undefined : byNumber.get(rootNumber)
  let rowNumbers = group.issueNumbers

  if (rootIssue) {
    // The head doubles as the epic's own row: keep its open behaviour and hang
    // the collapse toggle on a dedicated chevron button, so opening the epic
    // and collapsing its children stay separate actions.
    const chevron = element('button', 'ghb-group-chevron', collapsed ? '▸' : '▾')
    chevron.type = 'button'
    chevron.title = collapsed ? '展开该分组' : '折叠该分组'
    chevron.setAttribute('aria-label', collapsed ? `展开 ${group.title}` : `折叠 ${group.title}`)
    chevron.setAttribute('aria-expanded', collapsed ? 'false' : 'true')
    chevron.addEventListener('click', (event) => {
      event.stopPropagation()
      toggle()
    })
    chevron.addEventListener('keydown', (event) => {
      event.stopPropagation()
    })
    head.classList.add('ghb-issue-row', 'ghb-group-root')
    // Chevron first so it stays at the head's start; the row fill appends after it.
    head.append(chevron)
    fillIssueRow(head, rootIssue, 0, model, byNumber, options, interactions)
    rowNumbers = group.issueNumbers.filter((number) => number !== rootIssue.number)
  } else {
    head.setAttribute('role', 'button')
    head.tabIndex = 0
    head.setAttribute('aria-expanded', collapsed ? 'false' : 'true')
    head.title = collapsed ? '展开该分组' : '折叠该分组'
    head.append(
      element('span', 'ghb-group-chevron', collapsed ? '▸' : '▾'),
      element('span', 'ghb-group-marker', group.kind === 'epic' ? '#' : '⌂'),
      element('span', 'ghb-group-title', group.title)
    )
    head.append(element('span', 'ghb-group-count', `${group.issueNumbers.length} 个 issue`))
    const docButton = groupDocButton(group.docPath, group.docLabel, model.workspaceId)
    if (docButton) head.append(docButton)
    head.addEventListener('click', toggle)
    head.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' && event.key !== ' ') return
      event.preventDefault()
      toggle()
    })
  }
  section.append(head)

  const rows = element('div', 'ghb-issue-group-rows')
  rows.hidden = collapsed
  for (const number of rowNumbers) {
    const issue = byNumber.get(number)
    if (!issue) continue
    const row = element('div', 'ghb-issue-row')
    fillIssueRow(row, issue, depthOf(issue, byNumber), model, byNumber, options, interactions)
    rows.append(row)
  }
  if (rows.childElementCount > 0) {
    section.append(rows)
  } else if (group.issueNumbers.length === 0 && model.source === 'local') {
    const empty = element('div', 'ghb-group-empty', localGroupEmptyText(group.hiddenCount))
    empty.hidden = collapsed
    section.append(empty)
  }
  for (const number of group.issueNumbers) grouped.add(number)
  return section
}

function renderLeftovers(
  issues: IssueNode[],
  byNumber: Map<number, IssueNode>,
  model: BoardModel,
  grouped: Set<number>,
  options: IssueViewOptions,
  interactions: RowInteractions
): HTMLElement {
  const section = element('section', 'ghb-issue-group')
  section.dataset.kind = 'orphan'
  section.dataset.key = 'orphan'
  const collapsed = options.collapsedGroups?.has('orphan') === true
  if (collapsed) section.dataset.collapsed = 'true'
  const head = element('div', 'ghb-issue-group-head')
  head.setAttribute('role', 'button')
  head.tabIndex = 0
  head.setAttribute('aria-expanded', collapsed ? 'false' : 'true')
  head.title = collapsed ? '展开该分组' : '折叠该分组'
  head.append(
    element('span', 'ghb-group-chevron', collapsed ? '▸' : '▾'),
    element('span', 'ghb-group-marker', '⌂'),
    element('span', 'ghb-group-title', '其他 issue'),
    element('span', 'ghb-group-count', `${issues.length} 个 issue`)
  )
  const toggle = (): void => {
    options.onToggleGroup?.('orphan')
  }
  head.addEventListener('click', toggle)
  head.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return
    event.preventDefault()
    toggle()
  })
  section.append(head)
  const rows = element('div', 'ghb-issue-group-rows')
  rows.hidden = collapsed
  for (const issue of issues) {
    const row = element('div', 'ghb-issue-row')
    fillIssueRow(row, issue, depthOf(issue, byNumber), model, byNumber, options, interactions)
    rows.append(row)
    grouped.add(issue.number)
  }
  section.append(rows)
  return section
}

function emptyState(model: BoardModel, options: IssueViewOptions): HTMLElement {
  const copy = issueEmptyText(model, options.showClosed)
  const box = element('div', 'ghb-issue-empty')
  box.append(
    element('p', 'ghb-empty-title', copy.title),
    element('p', 'ghb-empty-text', copy.text)
  )
  return box
}

function fillIssueRow(
  row: HTMLElement,
  issue: IssueNode,
  depth: number,
  model: BoardModel,
  byNumber: Map<number, IssueNode>,
  options: IssueViewOptions,
  interactions: RowInteractions
): void {
  const displayId = issueDisplayId(issue)
  row.dataset.issue = String(issue.number)
  // 已关闭行降透明度（样式表 `.ghb-issue-row[data-state="closed"]`），与波次行一致。
  row.dataset.state = issue.state
  row.style.setProperty('--depth', String(depth))
  row.setAttribute('role', 'button')
  row.tabIndex = 0
  row.title = issueTooltip(issue)
  row.setAttribute(
    'aria-label',
    `${displayId} ${issue.title}，${ISSUE_WORK_STATE_LABELS[issue.workState]}`
  )

  const open = (): void => {
    // Local issues live in the workspace: keep opening the file in the editor.
    if (issue.localPath) {
      openIssueTarget(issue, model.workspaceId)
      return
    }
    // GitHub rows open the in-app 详情抽屉; without a drawer (tests), fall back out.
    if (options.onIssueOpen) {
      options.onIssueOpen(issue)
      return
    }
    openIssueTarget(issue, model.workspaceId)
  }
  row.addEventListener('click', open)
  row.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return
    event.preventDefault()
    open()
  })
  row.addEventListener('mouseenter', () => interactions.hover(issue.number))
  row.addEventListener('mouseleave', () => interactions.hover(null))
  row.addEventListener('focus', () => interactions.focus(issue.number))
  row.addEventListener('blur', () => interactions.focus(null))

  row.append(element('span', 'ghb-issue-number', displayId))

  const main = element('div', 'ghb-issue-main')
  const titleLine = element('div', 'ghb-issue-title-line')
  titleLine.append(element('span', 'ghb-issue-title', issue.title))

  const buildLabels = (): HTMLElement | null => {
    const labels = element('span', 'ghb-issue-labels')
    for (const label of issue.labels.slice(0, 3)) labels.append(labelChip(label.name, label.color))
    if (issue.labels.length > 3) {
      labels.append(element('span', 'ghb-label-more', `+${issue.labels.length - 3}`))
    }
    return labels.childElementCount > 0 ? labels : null
  }
  const inlineLabels = buildLabels()
  if (inlineLabels) titleLine.append(inlineLabels)
  main.append(titleLine)

  const relations = relationChips(issue, interactions, byNumber)
  if (relations) main.append(relations)
  // Narrow panels hide the labels beside the title; this copy gets its own
  // line under the relation chips so a long cross-repo chip cannot squeeze it.
  const secondaryLabels = buildLabels()
  if (secondaryLabels) {
    const labelLine = element('div', 'ghb-issue-label-line')
    labelLine.append(secondaryLabels)
    main.append(labelLine)
  }
  row.append(main)

  const state = element(
    'span',
    `ghb-work-state ghb-state-${issue.workState}`,
    ISSUE_WORK_STATE_LABELS[issue.workState]
  )
  row.append(state)

  appendIssuePeople(row, model, issue)
  appendIssueProgress(row, model, issue)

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
  // Cross-repository blockers were already rendered as relation chips above;
  // the tail keeps the remaining cross-repository associations.
  const relationCrossRefs = new Set([
    ...(issue.crossRepoBlockedBy ?? []),
    ...(issue.crossRepoBlocking ?? [])
  ])
  for (const reference of issue.crossRepoRefs) {
    if (relationCrossRefs.has(reference)) continue
    const chip = element('span', 'ghb-cross-chip', reference)
    chip.title = '跨仓库关联；不在本看板拉取或展开'
    tail.append(chip)
  }
  if (tail.childElementCount > 0) row.append(tail)

  // Wide-page relation lines: a keyboard-reachable pin that keeps this row's
  // edges on screen while scrolling. CSS hides it below the wide breakpoint.
  if (options.lines === true) {
    const pinned = interactions.pinned() === issue.number
    const pin = element('button', 'ghb-pin-btn', pinned ? '已钉住' : '钉住')
    pin.type = 'button'
    pin.dataset.pin = String(issue.number)
    pin.setAttribute('aria-pressed', pinned ? 'true' : 'false')
    pin.setAttribute('aria-label', `钉住 ${displayId} 的关系线`)
    pin.title = pinned
      ? `取消钉住 ${displayId} 的关系线（Esc）`
      : `钉住 ${displayId} 的关系线，滚动时保留`
    pin.addEventListener('click', (event) => {
      event.stopPropagation()
      interactions.togglePin(issue.number)
    })
    pin.addEventListener('keydown', (event) => {
      event.stopPropagation()
    })
    row.append(pin)
  }

  if (options.onFocus) {
    const focusButton = element('button', 'ghb-focus-btn', '聚焦')
    focusButton.type = 'button'
    focusButton.title = `在聚焦布局中查看 ${displayId}`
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

/**
 * The row's inline relation line: blockers, blocked issues, cross-repository
 * blockers, then duplicate / related. Returns null when there is nothing to show.
 */
function relationChips(
  issue: IssueNode,
  interactions: RowInteractions,
  byNumber: Map<number, IssueNode>
): HTMLElement | null {
  const line = element('span', 'ghb-issue-rel')
  const labelOf = (number: number): string => {
    const target = byNumber.get(number)
    return target ? issueDisplayId(target) : `#${number}`
  }

  const chip = (
    className: string,
    text: string,
    title: string,
    onClick: () => void
  ): void => {
    addRelationChip(line, className, text, title, onClick)
  }

  for (const number of issue.blockedBy) {
    const label = labelOf(number)
    chip('ghb-rel-in', `被 ${label} 阻塞`, `${label} 阻塞了本行；点击跳到 ${label}`, () =>
      interactions.jump(number)
    )
  }
  for (const number of issue.blocking) {
    const label = labelOf(number)
    chip('ghb-rel-out', `阻塞 ${label}`, `本行阻塞 ${label}；点击跳到 ${label}`, () =>
      interactions.jump(number)
    )
  }
  for (const reference of issue.crossRepoBlockedBy ?? []) {
    chip(
      'ghb-rel-in ghb-rel-cross',
      reference,
      `被 ${reference} 阻塞（跨仓库）；点击在 GitHub 打开`,
      () => openReference(reference)
    )
  }
  for (const reference of issue.crossRepoBlocking ?? []) {
    chip(
      'ghb-rel-out ghb-rel-cross',
      reference,
      `本行阻塞 ${reference}（跨仓库）；点击在 GitHub 打开`,
      () => openReference(reference)
    )
  }
  if (issue.duplicateOf !== null) {
    const number = issue.duplicateOf
    const label = labelOf(number)
    chip('ghb-rel-soft', `重复 ${label}`, `与 ${label} 重复；点击跳到 ${label}`, () =>
      interactions.jump(number)
    )
  }
  for (const number of issue.relatesTo) {
    const label = labelOf(number)
    chip('ghb-rel-soft', `相关 ${label}`, `与 ${label} 相关；点击跳到 ${label}`, () =>
      interactions.jump(number)
    )
  }

  return line.childElementCount > 0 ? line : null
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

// --- local relation highlighting ---

/**
 * Builds the symmetric neighbourhood of every visible issue: `in` / `out` for
 * blocking either way, and `duplicate` / `related` for soft links. Structure
 * (parent / children) is already visible as indentation and stays out of this.
 */
function buildRelationIndex(model: BoardModel): RelationIndex {
  const visible = new Set(model.issues.map((issue) => issue.number))
  const index: RelationIndex = new Map()

  const set = (from: number, to: number, kind: RelationKind): void => {
    if (from === to || !visible.has(from) || !visible.has(to)) return
    let links = index.get(from)
    if (!links) {
      links = new Map()
      index.set(from, links)
    }
    setRelation(links, to, kind)
  }
  const link = (from: number, to: number, kind: RelationKind): void => {
    set(from, to, kind)
    set(to, from, opposite(kind))
  }

  // Blocking first, so a hard relation wins over a soft link on the same pair.
  for (const issue of model.issues) {
    for (const number of issue.blockedBy) link(issue.number, number, 'in')
    for (const number of issue.blocking) link(issue.number, number, 'out')
  }
  for (const issue of model.issues) {
    if (issue.duplicateOf !== null) link(issue.number, issue.duplicateOf, 'duplicate')
    for (const number of issue.relatesTo) link(issue.number, number, 'related')
  }
  return index
}

function setRelation(
  links: Map<number, RelationKind>,
  to: number,
  kind: RelationKind
): void {
  const existing = links.get(to)
  if (existing === undefined) {
    links.set(to, kind)
    return
  }
  const hard = (value: RelationKind): boolean => value === 'in' || value === 'out'
  if (hard(existing) && !hard(kind)) return
  links.set(to, kind)
}

function opposite(kind: RelationKind): RelationKind {
  if (kind === 'in') return 'out'
  if (kind === 'out') return 'in'
  return kind
}

function createRowInteractions(
  content: HTMLElement,
  model: BoardModel,
  options: InteractionOptions
): RowInteractions {
  const index = buildRelationIndex(model)
  let hovered: number | null = null
  let focused: number | null = null
  let pinned: number | null = options.pinned

  const activeNumber = (): number | null => pinned ?? hovered ?? focused

  const syncPinButtons = (): void => {
    content.querySelectorAll<HTMLButtonElement>('.ghb-pin-btn').forEach((button) => {
      const number = Number(button.dataset.pin)
      const on = Number.isFinite(number) && number === pinned
      button.setAttribute('aria-pressed', on ? 'true' : 'false')
      button.textContent = on ? '已钉住' : '钉住'
      button.title = on
        ? `取消钉住 #${number} 的关系线（Esc）`
        : `钉住 #${number} 的关系线，滚动时保留`
    })
  }

  const apply = (): void => {
    const active = activeNumber()
    content.querySelectorAll<HTMLElement>('.ghb-issue-row').forEach((row) => {
      const number = Number(row.dataset.issue)
      if (pinned !== null && number === pinned) row.dataset.pinned = 'true'
      else delete row.dataset.pinned
      if (active === null || !Number.isFinite(number)) {
        delete row.dataset.active
        delete row.dataset.related
        delete row.dataset.relation
        delete row.dataset.dim
        return
      }
      if (number === active) {
        row.dataset.active = 'true'
        delete row.dataset.related
        delete row.dataset.relation
        delete row.dataset.dim
        return
      }
      delete row.dataset.active
      const relation = index.get(active)?.get(number)
      if (relation) {
        row.dataset.related = 'true'
        row.dataset.relation = relation
        delete row.dataset.dim
      } else {
        row.dataset.dim = 'true'
        delete row.dataset.related
        delete row.dataset.relation
      }
    })
    syncPinButtons()
    options.repaint()
  }

  const jump = (number: number): void => {
    const row = content.querySelector<HTMLElement>(`.ghb-issue-row[data-issue="${number}"]`)
    if (!row) {
      if (model.source === 'local') return
      // Filtered out of this view: the chip still opens the issue on GitHub.
      void orca.shell?.openExternal(`${model.repo.url}/issues/${number}`)
      return
    }
    // The pointer often stays over the source row; drop its hover so the target wins.
    hovered = null
    row.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    row.classList.remove('ghb-flash')
    // Read a layout property so the class re-add restarts the animation.
    void row.offsetWidth
    row.classList.add('ghb-flash')
    setTimeout(() => row.classList.remove('ghb-flash'), 1200)
    focused = number
    row.focus({ preventScroll: true })
    apply()
  }

  const setPinned = (number: number | null): void => {
    if (pinned === number) return
    pinned = number
    options.onPinChange?.(number)
    apply()
  }

  return {
    hover(number) {
      if (hovered === number) return
      hovered = number
      apply()
    },
    focus(number) {
      if (focused === number) return
      focused = number
      apply()
    },
    jump,
    active: activeNumber,
    pinned: () => pinned,
    togglePin(number) {
      setPinned(pinned === number ? null : number)
    },
    clearPin() {
      setPinned(null)
    },
    apply
  }
}

// --- relation lines (原型 B, wide page only) ---

let markerSequence = 0

/**
 * Draws only the active row's neighbourhood: red curves from each blocker into
 * the row, blue curves from the row out to what it blocks, and a `#N` badge on
 * every participating row. Curves stay in the reserved left gutter, so they
 * never run over a title. Anything else leaves the layer empty.
 */
function paintActiveLines(
  layer: SVGSVGElement,
  content: HTMLElement,
  byNumber: Map<number, IssueNode>,
  active: number | null,
  enabled: boolean
): void {
  layer.replaceChildren()
  if (!enabled || active === null || !isWidePage()) return

  const issue = byNumber.get(active)
  if (!issue) return

  // Row centres relative to the content box, the layer's coordinate space.
  const origin = content.getBoundingClientRect()
  const rows = new Map<number, number>()
  content.querySelectorAll<HTMLElement>('[data-issue]').forEach((row) => {
    const number = Number(row.dataset.issue)
    if (!Number.isFinite(number)) return
    const rect = row.getBoundingClientRect()
    rows.set(number, rect.top - origin.top + rect.height / 2)
  })

  const width = Math.max(content.scrollWidth, content.clientWidth)
  const height = Math.max(content.scrollHeight, content.clientHeight)
  if (width <= 0 || height <= 0) return
  layer.setAttribute('viewBox', `0 0 ${width} ${height}`)
  layer.setAttribute('width', String(width))
  layer.setAttribute('height', String(height))

  const incoming = issue.blockedBy.filter((number) => rows.has(number))
  const outgoing = issue.blocking.filter((number) => rows.has(number))

  const sequence = (markerSequence += 1)
  const defs = svgElement('defs')
  defs.append(
    lineMarker(`ghb-lines-${sequence}-in`, 'ghb-line-arrow-in'),
    lineMarker(`ghb-lines-${sequence}-out`, 'ghb-line-arrow-out')
  )

  const anchor = rows.get(active) ?? 0
  const byDistance = (a: number, b: number): number =>
    Math.abs((rows.get(a) ?? anchor) - anchor) - Math.abs((rows.get(b) ?? anchor) - anchor)
  incoming.sort(byDistance)
  outgoing.sort(byDistance)

  const spread = (index: number, count: number, band: readonly [number, number]): number => {
    if (count <= 1) return (band[0] + band[1]) / 2
    // Nearer rows get the inner control point, so curves fan out instead of bundling.
    return band[1] - ((band[1] - band[0]) * index) / (count - 1)
  }

  const pieces: SVGElement[] = [defs]
  const draw = (from: number, to: number, kind: 'in' | 'out', ctrl: number): void => {
    const a = rows.get(from)
    const b = rows.get(to)
    if (a === undefined || b === undefined) return
    const path = svgPath(
      `M ${LINE_END_X} ${round(a)} C ${round(ctrl)} ${round(a)}, ${round(ctrl)} ${round(b)}, ${LINE_END_X} ${round(b)}`,
      `ghb-line-edge ghb-line-${kind}`
    )
    path.setAttribute('marker-end', `url(#ghb-lines-${sequence}-${kind})`)
    pieces.push(path)
  }

  incoming.forEach((number, index) =>
    draw(number, active, 'in', spread(index, incoming.length, IN_BAND))
  )
  outgoing.forEach((number, index) =>
    draw(active, number, 'out', spread(index, outgoing.length, OUT_BAND))
  )

  // The active row keeps a neutral badge even when it has no edges, so hovering
  // an isolated row still shows which row the mode is pointing at.
  const roles = new Map<number, 'in' | 'out' | 'self'>()
  for (const number of incoming) roles.set(number, 'in')
  roles.set(active, 'self')
  for (const number of outgoing) roles.set(number, 'out')
  for (const [number, role] of roles) {
    const center = rows.get(number)
    if (center === undefined) continue
    pieces.push(lineBadge(number, role, center))
  }

  layer.replaceChildren(...pieces)
}

// --- dependency rail (原型 C, wide page only) ---

/**
 * Draws the right-hand rail: a node per visible row, every blocking edge as a
 * lane-separated orthogonal line from blocker to blocked, `#N` start labels,
 * chain colours, and arrowheads painted last so no line covers them. An active
 * row keeps its incident edges hot and dims the rest, matching the row
 * highlight the tree already applies on hover / focus.
 */
function paintRail(
  svg: SVGSVGElement,
  content: HTMLElement,
  blocks: RailBlock[],
  active: number | null
): void {
  svg.replaceChildren()
  const origin = content.getBoundingClientRect()
  const placements: RailPlacement[] = []
  content.querySelectorAll<HTMLElement>('[data-issue]').forEach((row) => {
    const number = Number(row.dataset.issue)
    if (!Number.isFinite(number)) return
    const rect = row.getBoundingClientRect()
    placements.push({ number, y: rect.top - origin.top + rect.height / 2 })
  })
  if (placements.length === 0) return

  const height = Math.max(content.scrollHeight, content.clientHeight)
  if (height <= 0) return
  svg.setAttribute('viewBox', `0 0 ${RAIL_WIDTH} ${height}`)
  svg.setAttribute('preserveAspectRatio', 'none')

  const plan = planRail(placements, blocks)
  if (plan.edges.length === 0) return

  const hotEdge = (from: number, to: number): boolean =>
    active !== null && (from === active || to === active)

  // The related set keeps start labels readable while an unrelated row is dimmed.
  const related = new Set<number>()
  if (active === null) {
    for (const placement of placements) related.add(placement.number)
  } else {
    related.add(active)
    for (const edge of plan.edges) {
      if (edge.from === active) related.add(edge.to)
      if (edge.to === active) related.add(edge.from)
    }
  }

  const centers = placements.map((placement) => placement.y).sort((a, b) => a - b)
  const spine = svgElement('line', 'ghb-rail-spine')
  spine.setAttribute('x1', String(RAIL_NODE_X))
  spine.setAttribute('x2', String(RAIL_NODE_X))
  spine.setAttribute('y1', String(round(centers[0] ?? 0)))
  spine.setAttribute('y2', String(round(centers[centers.length - 1] ?? 0)))
  svg.append(spine)

  for (const edge of plan.edges) {
    const x = laneX(edge.lane, plan.laneCount)
    const d = orthoPath(RAIL_START_X, x, edge.fromY, edge.toY)
    if (!d) continue
    let className = `ghb-rail-edge ghb-rail-chain-${edge.chain}`
    if (active !== null) className += hotEdge(edge.from, edge.to) ? ' ghb-rail-hot' : ' ghb-rail-dim'
    svg.append(svgPath(d, className))
  }

  // Start labels sit left of the node in their chain colour.
  const sources = [...new Set(plan.edges.map((edge) => edge.from))].sort((a, b) => a - b)
  const yOf = new Map(placements.map((placement) => [placement.number, placement.y]))
  for (const number of sources) {
    const y = yOf.get(number)
    if (y === undefined) continue
    const chain = plan.chainOfNode.get(number) ?? 1
    const label = svgElement('text', 'ghb-rail-label')
    label.setAttribute('x', String(RAIL_LABEL_X))
    label.setAttribute('y', String(round(y)))
    label.textContent = `#${number}`
    label.style.fill = `var(--ghb-chain-${chain})`
    if (!related.has(number)) label.style.opacity = '0.2'
    svg.append(label)
  }

  const outgoing = new Set(plan.edges.map((edge) => edge.from))
  for (const placement of placements) {
    const chain = plan.chainOfNode.get(placement.number)
    let className = 'ghb-rail-node'
    if (chain === undefined) className += ' ghb-rail-node-plain'
    if (active === placement.number) className += ' ghb-rail-hot'
    const node = svgElement('circle', className)
    node.setAttribute('cx', String(RAIL_NODE_X))
    node.setAttribute('cy', String(round(placement.y)))
    node.setAttribute('r', outgoing.has(placement.number) ? '3.6' : '3')
    if (chain !== undefined) node.style.stroke = `var(--ghb-chain-${chain})`
    svg.append(node)
  }

  // Arrowheads last: a fan of edges from one node must not bury them. The tip
  // sits at the node end of the line so each arrow points into the blocked row.
  for (const edge of plan.edges) {
    const arrow = svgPath(
      `M ${RAIL_START_X + 5} ${round(edge.toY - 2.4)} L ${RAIL_START_X + 5} ${round(edge.toY + 2.4)} L ${RAIL_START_X} ${round(edge.toY)} Z`,
      'ghb-rail-arrow'
    )
    arrow.setAttribute('fill', `var(--ghb-chain-${edge.chain})`)
    if (active !== null && !hotEdge(edge.from, edge.to)) arrow.style.opacity = '0.15'
    svg.append(arrow)
  }
}

function lineMarker(id: string, arrowClass: string): SVGMarkerElement {
  const marker = svgElement('marker')
  marker.setAttribute('id', id)
  marker.setAttribute('viewBox', '0 0 8 8')
  marker.setAttribute('refX', '7')
  marker.setAttribute('refY', '4')
  marker.setAttribute('markerWidth', '6')
  marker.setAttribute('markerHeight', '6')
  marker.setAttribute('markerUnits', 'userSpaceOnUse')
  marker.setAttribute('orient', 'auto')
  const arrow = svgElement('path', arrowClass)
  arrow.setAttribute('d', 'M 0.5 0.5 L 7.5 4 L 0.5 7.5 z')
  marker.append(arrow)
  return marker
}

/** `#N` on the row's centre line, at the start of the gutter; the role sets its colour. */
function lineBadge(number: number, role: 'in' | 'out' | 'self', center: number): SVGGElement {
  const width = 27
  const height = 14
  const x = 2
  const group = svgElement('g', `ghb-line-badge ghb-line-badge-${role}`)
  const rect = svgElement('rect')
  rect.setAttribute('x', String(x))
  rect.setAttribute('y', String(round(center - height / 2)))
  rect.setAttribute('width', String(width))
  rect.setAttribute('height', String(height))
  rect.setAttribute('rx', '3')
  const text = svgElement('text')
  text.setAttribute('x', String(round(x + width / 2)))
  text.setAttribute('y', String(round(center + 0.5)))
  text.textContent = `#${number}`
  group.append(rect, text)
  return group
}
