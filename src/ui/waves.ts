import type { BoardModel, IssueGroup, IssueNode, IssueWaveGroup, Wave } from '../worker/model.ts'
import type { BoardSurface } from './board.ts'
import { element } from './dom.ts'
import {
  addRelationChip,
  appendIssuePeople,
  appendIssueProgress,
  epicRoot,
  groupDocButton,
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

export type WaveViewOptions = {
  surface: BoardSurface
  showClosed: boolean
  signal?: AbortSignal
  /** Called by a row's 聚焦 button; the board switches to the focus layout. */
  onFocus?: (number: number) => void
  /** Called by a row click/keyboard in GitHub mode; the board opens the 详情抽屉. */
  onIssueOpen?: (issue: IssueNode) => void
  /** Groups the user collapsed; keys are `epic:<root>` or `orphan`. Default: all expanded. */
  collapsedGroups?: Set<string>
  /** Called when a group head toggles; the board persists it per workspace. */
  onToggleGroup?: (key: string) => void
}

/**
 * Stepped indentation for the execution order (#49, ADR-0009): wave N sits one
 * step further right than wave N-1, so sequence reads from position. The
 * numbered circle is positioned against the wave's own left edge, so it steps
 * with it; the old continuous vertical spine is gone.
 */
export const WAVE_STEP_PX = 18
export const WAVE_STEP_MAX = 4
export const WAVE_STEP_NARROW_PX = 12
export const WAVE_STEP_NARROW_MAX = 3
export const WAVE_INDENT_MAX_PX = WAVE_STEP_PX * WAVE_STEP_MAX
export const WAVE_INDENT_NARROW_MAX_PX = WAVE_STEP_NARROW_PX * WAVE_STEP_NARROW_MAX

/** Zero-based indent step for a global wave index (wave 1 sits at the base). */
export function waveStepForIndex(index: number): number {
  if (!Number.isFinite(index)) return 0
  return Math.max(0, Math.floor(index) - 1)
}

/** Capped horizontal indent in px; narrow caps earlier so titles stay readable. */
export function waveIndentPx(step: number, narrow: boolean): number {
  const safe = Number.isFinite(step) ? Math.max(0, Math.floor(step)) : 0
  if (narrow) return Math.min(safe * WAVE_STEP_NARROW_PX, WAVE_INDENT_NARROW_MAX_PX)
  return Math.min(safe * WAVE_STEP_PX, WAVE_INDENT_MAX_PX)
}

type RenderContext = {
  model: BoardModel
  byNumber: Map<number, IssueNode>
  options: WaveViewOptions
}

/**
 * Renders the Issue view's execution-order layout: one block per epic, and inside
 * each block the global waves top to bottom. A wave is a batch that can run in
 * parallel; its issue rows are sorted by number.
 */
export function renderWaveView(model: BoardModel, options: WaveViewOptions): HTMLElement {
  const view = element('div', 'ghb-issue-view ghb-wave-view')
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

  const context: RenderContext = {
    model,
    byNumber: new Map(model.issues.map((issue) => [issue.number, issue])),
    options
  }

  const container = element('div', 'ghb-wave-groups')
  const groups = model.issueWaveGroups ?? []
  if (model.source === 'local' && model.issueGroups.length > 0) {
    const waveByKey = new Map(groups.map((group) => [group.key, group]))
    const renderedKeys = new Set<string>()
    for (const group of model.issueGroups) {
      renderedKeys.add(group.key)
      const waveGroup = waveByKey.get(group.key)
      const section = waveGroup ? renderWaveGroup(waveGroup, context) : null
      container.append(section ?? renderEmptyLocalWaveGroup(group, context))
    }
    for (const group of groups) {
      if (renderedKeys.has(group.key)) continue
      const section = renderWaveGroup(group, context)
      if (section) container.append(section)
    }
  } else {
    for (const group of groups) {
      const section = renderWaveGroup(group, context)
      if (section) container.append(section)
    }
  }

  if (model.issues.length === 0 && container.childElementCount === 0) {
    container.append(emptyState(model, options))
  } else if (container.childElementCount === 0) {
    container.append(
      element('div', 'ghb-issue-empty', '这个仓库还没有可以排进波次的 issue。')
    )
  }

  view.append(container)

  // Same narrow rule as the tree: watch the frame, never the box this render mutates.
  const narrow = (): void => {
    if (!view.isConnected || view.clientWidth <= 0) return
    const value = view.clientWidth < NARROW_WIDTH ? 'true' : 'false'
    if (view.dataset.narrow !== value) view.dataset.narrow = value
  }
  watchBodyWidth(narrow, options.signal)

  return view
}

function renderWaveGroup(
  group: IssueWaveGroup,
  context: RenderContext
): HTMLElement | null {
  const total = group.waves.reduce((sum, wave) => sum + wave.issueNumbers.length, 0)
  if (total === 0) return null

  const section = element('section', 'ghb-wave-group')
  section.dataset.kind = group.kind
  section.dataset.key = group.key

  const collapsed = context.options.collapsedGroups?.has(group.key) === true
  if (collapsed) section.dataset.collapsed = 'true'

  const root = epicRoot(group.key)
  const marker = group.kind === 'epic' ? (root === null ? '#' : `#${root}`) : '⌂'
  const head = element('div', 'ghb-wave-group-head')
  head.setAttribute('role', 'button')
  head.tabIndex = 0
  head.setAttribute('aria-expanded', collapsed ? 'false' : 'true')
  head.title = collapsed ? '展开该分组' : '折叠该分组'
  head.append(
    element('span', 'ghb-group-chevron', collapsed ? '▸' : '▾'),
    element('span', 'ghb-group-marker', marker),
    element('span', 'ghb-group-title', group.title),
    element('span', 'ghb-wave-summary', `${group.waves.length} 波 / ${total} 项`)
  )
  const docButton = groupDocButton(group.docPath, group.docLabel, context.model.workspaceId)
  if (docButton) head.append(docButton)
  const toggle = (): void => {
    context.options.onToggleGroup?.(group.key)
  }
  head.addEventListener('click', toggle)
  head.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return
    event.preventDefault()
    toggle()
  })
  section.append(head)

  const list = element('div', 'ghb-wave-list')
  list.hidden = collapsed
  for (const wave of group.waves) list.append(renderWave(wave, context))
  section.append(list)
  return section
}

function renderEmptyLocalWaveGroup(group: IssueGroup, context: RenderContext): HTMLElement {
  const section = element('section', 'ghb-wave-group')
  section.dataset.kind = group.kind
  section.dataset.key = group.key

  const collapsed = context.options.collapsedGroups?.has(group.key) === true
  if (collapsed) section.dataset.collapsed = 'true'

  const head = element('div', 'ghb-wave-group-head')
  head.setAttribute('role', 'button')
  head.tabIndex = 0
  head.setAttribute('aria-expanded', collapsed ? 'false' : 'true')
  head.title = collapsed ? '展开该分组' : '折叠该分组'
  head.append(
    element('span', 'ghb-group-chevron', collapsed ? '▸' : '▾'),
    element('span', 'ghb-group-marker', group.kind === 'epic' ? '#' : '⌂'),
    element('span', 'ghb-group-title', group.title),
    element('span', 'ghb-wave-summary', '0 波 / 0 项')
  )
  const docButton = groupDocButton(group.docPath, group.docLabel, context.model.workspaceId)
  if (docButton) head.append(docButton)
  const toggle = (): void => {
    context.options.onToggleGroup?.(group.key)
  }
  head.addEventListener('click', toggle)
  head.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return
    event.preventDefault()
    toggle()
  })
  section.append(head)
  const empty = element('div', 'ghb-group-empty', localGroupEmptyText(group.hiddenCount))
  empty.hidden = collapsed
  section.append(empty)
  return section
}

function renderWave(wave: Wave, context: RenderContext): HTMLElement {
  const box = element('div', 'ghb-wave')
  if (wave.cycle) box.dataset.cycle = 'true'
  // Stepped indent (#49): the step derives from the global wave index, so a
  // group whose first visible wave is #2 already starts one step in. The
  // stylesheet caps the px value; the raw step stays on the node for tests.
  const step = waveStepForIndex(wave.index)
  box.dataset.step = String(step)
  box.style.setProperty('--wave-step', String(step))

  // The number starts the wave's rule line; sequence comes from position, not a heading.
  box.append(element('span', 'ghb-wave-num', String(wave.index)))

  if (wave.cycle) {
    box.append(
      element(
        'p',
        'ghb-wave-hint',
        '检测到阻塞环：无法排出先后的 issue 已放进同一波。'
      )
    )
  }

  const rows = element('div', 'ghb-wave-rows')
  for (const number of wave.issueNumbers) {
    const issue = context.byNumber.get(number)
    if (!issue) continue
    rows.append(renderWaveRow(issue, wave, context))
  }
  box.append(rows)
  return box
}

function renderWaveRow(
  issue: IssueNode,
  wave: Wave,
  context: RenderContext
): HTMLElement {
  const displayId = issueDisplayId(issue)
  const row = element('div', 'ghb-wave-row')
  row.dataset.issue = String(issue.number)
  row.dataset.state = issue.state
  row.setAttribute('role', 'button')
  row.tabIndex = 0
  row.title = issueTooltip(issue)
  row.setAttribute(
    'aria-label',
    `${displayId} ${issue.title}，${ISSUE_WORK_STATE_LABELS[issue.workState]}，第 ${wave.index} 波`
  )

  const open = (): void => {
    if (issue.localPath) {
      openIssueTarget(issue, context.model.workspaceId)
      return
    }
    if (context.options.onIssueOpen) {
      context.options.onIssueOpen(issue)
      return
    }
    openIssueTarget(issue, context.model.workspaceId)
  }
  row.addEventListener('click', open)
  row.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' && event.key !== ' ') return
    event.preventDefault()
    open()
  })

  row.append(element('span', 'ghb-issue-number', displayId))

  const main = element('div', 'ghb-wave-main')
  const titleLine = element('div', 'ghb-issue-title-line')
  titleLine.append(element('span', 'ghb-issue-title', issue.title))
  main.append(titleLine)

  // Second line: what blocks it from outside, then the labels that classify it.
  const meta = element('div', 'ghb-wave-meta')
  const relations = externalChips(issue)
  if (relations) meta.append(relations)
  if (issue.labels.length > 0) {
    const labels = element('span', 'ghb-issue-labels')
    for (const label of issue.labels) labels.append(labelChip(label.name, label.color))
    meta.append(labels)
  }
  if (meta.childElementCount > 0) main.append(meta)
  row.append(main)

  // 待办 is the default; only a state that carries information earns a pill.
  if (issue.workState !== 'todo') {
    row.append(
      element(
        'span',
        `ghb-work-state ghb-state-${issue.workState}`,
        ISSUE_WORK_STATE_LABELS[issue.workState]
      )
    )
  }
  appendIssuePeople(row, context.model, issue)
  if (context.model.source === 'local') {
    appendIssueProgress(row, context.model, issue)
  }

  if (context.options.onFocus) {
    const focusButton = element('button', 'ghb-focus-btn', '聚焦')
    focusButton.type = 'button'
    focusButton.title = `在聚焦布局中查看 ${displayId}`
    focusButton.addEventListener('click', (event) => {
      event.stopPropagation()
      context.options.onFocus?.(issue.number)
    })
    focusButton.addEventListener('keydown', (event) => {
      event.stopPropagation()
    })
    row.append(focusButton)
  }

  return row
}

/**
 * Only cross-repo blockers get a chip: a same-repo blocker is the wave above, which
 * the rule line already shows. The external one has no position to read it from.
 */
function externalChips(issue: IssueNode): HTMLElement | null {
  const external = issue.crossRepoBlockedBy ?? []
  if (external.length === 0) return null

  const line = element('span', 'ghb-issue-rel')
  for (const reference of external) {
    addRelationChip(
      line,
      'ghb-rel-in ghb-rel-cross',
      `外部阻塞 ${reference}`,
      `${reference} 是跨仓库阻塞，拿不到对方状态，不参与分波；点击在 GitHub 打开`,
      () => openReference(reference)
    )
  }
  return line
}

function emptyState(model: BoardModel, options: WaveViewOptions): HTMLElement {
  const copy = issueEmptyText(model, options.showClosed)
  const box = element('div', 'ghb-issue-empty')
  box.append(
    element('p', 'ghb-empty-title', copy.title),
    element('p', 'ghb-empty-text', copy.text)
  )
  return box
}
