import type { BoardModel, IssueNode, IssueWaveGroup, Wave } from '../worker/model.ts'
import type { BoardSurface } from './board.ts'
import { element } from './dom.ts'
import { ISSUE_WORK_STATE_LABELS, issueEmptyText } from './labels.ts'

export type WaveViewOptions = {
  surface: BoardSurface
  showClosed: boolean
  signal?: AbortSignal
  /** Called by a row's 聚焦 button; the board switches to the focus layout. */
  onFocus?: (number: number) => void
}

const NARROW_WIDTH = 480

type RenderContext = {
  model: BoardModel
  byNumber: Map<number, IssueNode>
  options: WaveViewOptions
  jump: (number: number) => void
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
    options,
    jump: createJump(view, model)
  }

  const container = element('div', 'ghb-wave-groups')
  const groups = model.issueWaveGroups ?? []
  for (const group of groups) {
    const section = renderWaveGroup(group, context)
    if (section) container.append(section)
  }

  if (model.issues.length === 0) {
    container.append(emptyState(model, options))
  } else if (container.childElementCount === 0) {
    container.append(
      element('div', 'ghb-issue-empty', '这个仓库还没有可以排进波次的 issue。')
    )
  }

  view.append(container)
  view.append(
    element(
      'p',
      'ghb-issue-legend',
      '红色 chip = 被 #x 阻塞 · 虚线 chip = 外部阻塞（不参与分波） · 环上的 issue 放在同一波'
    )
  )

  // Same narrow rule as the tree: watch the frame, never the box this render mutates.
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

function renderWaveGroup(
  group: IssueWaveGroup,
  context: RenderContext
): HTMLElement | null {
  const total = group.waves.reduce((sum, wave) => sum + wave.issueNumbers.length, 0)
  if (total === 0) return null

  const section = element('section', 'ghb-issue-group ghb-wave-group')
  section.dataset.kind = group.kind

  const root = epicRootOf(group.key)
  const marker = group.kind === 'epic' ? (root === null ? '#' : `#${root}`) : '⌂'
  const head = element('div', 'ghb-issue-group-head')
  head.append(
    element('span', 'ghb-group-marker', marker),
    element('span', 'ghb-group-title', group.title),
    element('span', 'ghb-group-count', `${total} 个 issue`)
  )
  section.append(head)

  const list = element('div', 'ghb-wave-list')
  for (const wave of group.waves) list.append(renderWave(wave, context))
  section.append(list)
  return section
}

function renderWave(wave: Wave, context: RenderContext): HTMLElement {
  const box = element('div', 'ghb-wave')
  if (wave.cycle) box.dataset.cycle = 'true'

  box.append(element('div', 'ghb-wave-head', `第 ${wave.index} 波 · 可并行`))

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
  const row = element('div', 'ghb-wave-row')
  row.dataset.issue = String(issue.number)
  row.dataset.state = issue.state
  row.setAttribute('role', 'button')
  row.tabIndex = 0
  row.title = issue.url
  row.setAttribute(
    'aria-label',
    `#${issue.number} ${issue.title}，${ISSUE_WORK_STATE_LABELS[issue.workState]}，第 ${wave.index} 波`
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

  row.append(element('span', 'ghb-issue-number', `#${issue.number}`))

  const main = element('div', 'ghb-wave-main')
  const titleLine = element('div', 'ghb-issue-title-line')
  titleLine.append(element('span', 'ghb-issue-title', issue.title))
  main.append(titleLine)

  const relations = relationChips(issue, context)
  if (relations) main.append(relations)
  row.append(main)

  row.append(
    element(
      'span',
      `ghb-work-state ghb-state-${issue.workState}`,
      ISSUE_WORK_STATE_LABELS[issue.workState]
    )
  )
  row.append(element('span', 'ghb-issue-people', peopleText(issue)))

  if (context.options.onFocus) {
    const focusButton = element('button', 'ghb-focus-btn', '聚焦')
    focusButton.type = 'button'
    focusButton.title = `在聚焦布局中查看 #${issue.number}`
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

/** The row's blocker chips: same-repo blockers first, then cross-repo externals. */
function relationChips(issue: IssueNode, context: RenderContext): HTMLElement | null {
  const line = element('span', 'ghb-issue-rel')

  const chip = (className: string, text: string, title: string, onClick: () => void): void => {
    const node = element('button', `ghb-rel-chip ${className}`, text)
    node.type = 'button'
    node.title = title
    node.setAttribute('aria-label', title)
    node.addEventListener('click', (event) => {
      event.stopPropagation()
      onClick()
    })
    node.addEventListener('keydown', (event) => {
      event.stopPropagation()
    })
    line.append(node)
  }

  for (const number of issue.blockedBy) {
    const blocker = context.byNumber.get(number)
    const satisfied = blocker === undefined || blocker.state === 'closed'
    chip(
      'ghb-rel-in',
      `被 #${number} 阻塞`,
      satisfied
        ? `#${number} 已关闭或不可见，不再阻塞本行`
        : `#${number} 阻塞了本行；点击跳到 #${number}`,
      () => context.jump(number)
    )
  }
  for (const reference of issue.crossRepoBlockedBy ?? []) {
    chip(
      'ghb-rel-in ghb-rel-cross',
      `外部阻塞 ${reference}`,
      `${reference} 是跨仓库阻塞，拿不到对方状态，不参与分波；点击在 GitHub 打开`,
      () => openReference(reference)
    )
  }

  return line.childElementCount > 0 ? line : null
}

/** Scrolls to another row in this layout and flashes it; a hidden row opens on GitHub. */
function createJump(view: HTMLElement, model: BoardModel): (number: number) => void {
  return (number: number): void => {
    const row = view.querySelector<HTMLElement>(`.ghb-wave-row[data-issue="${number}"]`)
    if (!row) {
      void orca.shell?.openExternal(`${model.repo.url}/issues/${number}`)
      return
    }
    row.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    row.classList.remove('ghb-flash')
    // Read a layout property so re-adding the class restarts the animation.
    void row.offsetWidth
    row.classList.add('ghb-flash')
    setTimeout(() => row.classList.remove('ghb-flash'), 1200)
    row.focus({ preventScroll: true })
  }
}

/** `owner/repo#N` → the issue URL in that repository. A malformed ref does nothing. */
function openReference(reference: string): void {
  const hash = reference.lastIndexOf('#')
  if (hash <= 0) return
  const repo = reference.slice(0, hash)
  const number = reference.slice(hash + 1)
  if (!/^\d+$/.test(number)) return
  void orca.shell?.openExternal(`https://github.com/${repo}/issues/${number}`)
}

function peopleText(issue: IssueNode): string {
  if (issue.assignees.length === 0) return '未分配'
  return issue.assignees.map((person) => person.name ?? person.login).join('、')
}

/** The epic root number stored in a group key such as `epic:18`. */
function epicRootOf(key: string): number | null {
  if (!key.startsWith('epic:')) return null
  const number = Number(key.slice('epic:'.length))
  return Number.isFinite(number) ? number : null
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
