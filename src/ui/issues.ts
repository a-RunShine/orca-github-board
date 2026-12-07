import type { BoardModel, IssueGroup, IssueNode } from '../worker/model.ts'
import type { BoardSurface } from './board.ts'
import { element } from './dom.ts'
import { ISSUE_WORK_STATE_LABELS, issueEmptyText } from './labels.ts'

export type IssueViewOptions = {
  surface: BoardSurface
  showClosed: boolean
  signal?: AbortSignal
  /** Called by a row's 聚焦 button; the board switches to the focus layout. */
  onFocus?: (number: number) => void
  /** Called by a row's PR chip; the board switches to the PR view and focuses it. */
  onPrChip?: (number: number) => void
}

const NARROW_WIDTH = 480

/** A direct relation from one issue to another, as shown by the inline chips. */
type RelationKind = 'in' | 'out' | 'duplicate' | 'related'

type RelationIndex = Map<number, Map<number, RelationKind>>

type RowInteractions = {
  hover(number: number | null): void
  focus(number: number | null): void
  /** Scrolls to a row and highlights it; a hidden target opens on GitHub instead. */
  jump(number: number): void
}

/**
 * Renders the issue dependency tree: grouped by epic / parent issue, children
 * indented. Relations stay local to each row as chips; there are no global lines.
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
  const interactions = createRowInteractions(content, model)

  const byNumber = new Map(model.issues.map((issue) => [issue.number, issue]))
  const grouped = new Set<number>()
  for (const group of model.issueGroups) {
    content.append(renderGroup(group, byNumber, model, grouped, options, interactions))
  }

  const leftovers = model.issues.filter((issue) => !grouped.has(issue.number))
  if (leftovers.length > 0) {
    content.append(renderLeftovers(leftovers, byNumber, model, grouped, options, interactions))
  }

  if (model.issues.length === 0) {
    content.append(emptyState(model, options))
  }

  tree.append(content)
  view.append(tree)
  view.append(
    element(
      'p',
      'ghb-issue-legend',
      '红色 chip = 被 #x 阻塞 · 蓝色 chip = 阻塞 #x · 灰色 chip = 重复 / 相关 · 悬停或聚焦一行高亮相关行'
    )
  )

  // The narrow check watches the frame, the one box this render never mutates,
  // so flipping the layout cannot feed back into its own observation.
  let scheduled = false
  const narrow = (): void => {
    if (scheduled) return
    scheduled = true
    const fire = (): void => {
      scheduled = false
      if (!view.isConnected || view.clientWidth <= 0) return
      const value = view.clientWidth < NARROW_WIDTH ? 'true' : 'false'
      if (view.dataset.narrow !== value) view.dataset.narrow = value
    }
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(fire)
    else queueMicrotask(fire)
  }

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
  options: IssueViewOptions,
  interactions: RowInteractions
): HTMLElement {
  const section = element('section', 'ghb-issue-group')
  section.dataset.kind = group.kind

  const head = element('div', 'ghb-issue-group-head')
  const rootNumber = group.kind === 'epic' ? epicRoot(group.key) : null
  const rootIssue = rootNumber === null ? undefined : byNumber.get(rootNumber)
  let rowNumbers = group.issueNumbers

  if (rootIssue) {
    head.classList.add('ghb-issue-row', 'ghb-group-root')
    fillIssueRow(head, rootIssue, 0, model, options, interactions)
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
    fillIssueRow(row, issue, depthOf(issue, byNumber), model, options, interactions)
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
  options: IssueViewOptions,
  interactions: RowInteractions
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
    fillIssueRow(row, issue, depthOf(issue, byNumber), model, options, interactions)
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
  options: IssueViewOptions,
  interactions: RowInteractions
): void {
  row.dataset.issue = String(issue.number)
  row.style.setProperty('--depth', String(depth))
  row.setAttribute('role', 'button')
  row.tabIndex = 0
  row.title = issue.url
  row.setAttribute(
    'aria-label',
    `#${issue.number} ${issue.title}，${ISSUE_WORK_STATE_LABELS[issue.workState]}`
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
  row.addEventListener('mouseenter', () => interactions.hover(issue.number))
  row.addEventListener('mouseleave', () => interactions.hover(null))
  row.addEventListener('focus', () => interactions.focus(issue.number))
  row.addEventListener('blur', () => interactions.focus(null))

  row.append(element('span', 'ghb-issue-number', `#${issue.number}`))

  const main = element('div', 'ghb-issue-main')
  const titleLine = element('div', 'ghb-issue-title-line')
  titleLine.append(element('span', 'ghb-issue-title', issue.title))

  const labels = element('span', 'ghb-issue-labels')
  for (const label of issue.labels.slice(0, 3)) labels.append(labelChip(label.name, label.color))
  if (issue.labels.length > 3) {
    labels.append(element('span', 'ghb-label-more', `+${issue.labels.length - 3}`))
  }
  if (labels.childElementCount > 0) titleLine.append(labels)
  main.append(titleLine)

  const relations = relationChips(issue, model, interactions)
  if (relations) main.append(relations)
  row.append(main)

  const state = element(
    'span',
    `ghb-work-state ghb-state-${issue.workState}`,
    ISSUE_WORK_STATE_LABELS[issue.workState]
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

/**
 * The row's inline relation line: blockers, blocked issues, cross-repository
 * blockers, then duplicate / related. Returns null when there is nothing to show.
 */
function relationChips(
  issue: IssueNode,
  model: BoardModel,
  interactions: RowInteractions
): HTMLElement | null {
  const line = element('span', 'ghb-issue-rel')

  const chip = (
    className: string,
    text: string,
    title: string,
    onClick: () => void
  ): void => {
    const node = element('button', `ghb-rel-chip ${className}`, text)
    node.type = 'button'
    node.title = title
    node.setAttribute('aria-label', title)
    node.addEventListener('click', (event) => {
      event.stopPropagation()
      onClick()
    })
    // Keep Enter / Space on the chip from also activating the row's open action.
    node.addEventListener('keydown', (event) => {
      event.stopPropagation()
    })
    line.append(node)
  }

  for (const number of issue.blockedBy) {
    chip('ghb-rel-in', `被 #${number} 阻塞`, `#${number} 阻塞了本行；点击跳到 #${number}`, () =>
      interactions.jump(number)
    )
  }
  for (const number of issue.blocking) {
    chip('ghb-rel-out', `阻塞 #${number}`, `本行阻塞 #${number}；点击跳到 #${number}`, () =>
      interactions.jump(number)
    )
  }
  for (const reference of issue.crossRepoBlockedBy ?? []) {
    chip(
      'ghb-rel-in ghb-rel-cross',
      reference,
      `被 ${reference} 阻塞（跨仓库）；点击在 GitHub 打开`,
      () => openReference(reference, model)
    )
  }
  for (const reference of issue.crossRepoBlocking ?? []) {
    chip(
      'ghb-rel-out ghb-rel-cross',
      reference,
      `本行阻塞 ${reference}（跨仓库）；点击在 GitHub 打开`,
      () => openReference(reference, model)
    )
  }
  if (issue.duplicateOf !== null) {
    const number = issue.duplicateOf
    chip('ghb-rel-soft', `重复 #${number}`, `与 #${number} 重复；点击跳到 #${number}`, () =>
      interactions.jump(number)
    )
  }
  for (const number of issue.relatesTo) {
    chip('ghb-rel-soft', `相关 #${number}`, `与 #${number} 相关；点击跳到 #${number}`, () =>
      interactions.jump(number)
    )
  }

  return line.childElementCount > 0 ? line : null
}

/** `owner/repo#N` → the issue URL in that repository. A malformed ref does nothing. */
function openReference(reference: string, model: BoardModel): void {
  const hash = reference.lastIndexOf('#')
  if (hash <= 0) return
  const repo = reference.slice(0, hash)
  const number = reference.slice(hash + 1)
  if (!/^\d+$/.test(number)) return
  void orca.shell?.openExternal(`https://github.com/${repo}/issues/${number}`)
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

function createRowInteractions(content: HTMLElement, model: BoardModel): RowInteractions {
  const index = buildRelationIndex(model)
  let hovered: number | null = null
  let focused: number | null = null

  const apply = (): void => {
    const active = hovered ?? focused
    content.querySelectorAll<HTMLElement>('.ghb-issue-row').forEach((row) => {
      const number = Number(row.dataset.issue)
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
  }

  const jump = (number: number): void => {
    const row = content.querySelector<HTMLElement>(`.ghb-issue-row[data-issue="${number}"]`)
    if (!row) {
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
    jump
  }
}
