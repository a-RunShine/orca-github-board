import '../protocol.ts'
import { readStoredDataSource } from '../storage-keys.ts'
import type { BoardError, BoardModel, BoardResult, DataSource, IssueNode, PrNode } from '../worker/model.ts'
import { element as el } from './dom.ts'
import { createDetailDrawer, type DetailDrawer } from './drawer.ts'
import type { SubmittedBadgeState } from './drawer-mutations.ts'
import { messageOf, renderErrorState } from './errors.ts'
import {
  ALL_FEATURES_KEY,
  extractFeatureOptions,
  filterBoardByFeature,
  resolveFeatureFilter
} from './feature-filter.ts'
import {
  applyBoardFilters,
  boardFilterEmptyText,
  CLOSED_RANGE_OPTIONS,
  closedRangeNeedsFetch,
  isBoardFilterActive,
  normalizeSearchQuery
} from './board-filter.ts'
import { formatWait } from './labels.ts'
import {
  normalizeIssueFocus,
  renderIssueFocus
} from './issue-focus.ts'
import { isWidePage } from './issue-shared.ts'
import { renderIssueView } from './issues.ts'
import { renderPrView, type PrViewState } from './prs.ts'
import { renderWaveView } from './waves.ts'
import { followTheme, installFrameStyles } from './styles.ts'
import { BOARD_TITLE } from './title.ts'
import { shouldFollowWorkspace } from './workspace-follow.ts'
import {
  closedRangeFromShowClosed,
  createWorkspaceSessionStore,
  type ClosedRange
} from './workspace-session.ts'
import {
  currentLayout,
  emptyViewState,
  focusItem,
  goBack,
  isLayoutFor,
  jumpToIssue,
  jumpToPr,
  loadStoredViewState,
  saveActiveView,
  saveIssueLines,
  saveIssuePinned,
  saveIssueRail,
  saveLayout,
  setIssueLines,
  setIssuePinned,
  setIssueRail,
  switchLayout,
  switchView,
  type BoardLayout,
  type BoardView,
  type BoardViewState
} from './view-state.ts'

export type BoardSurface = 'panel' | 'editor'

/** Used when the setting is unreadable; the setting itself is clamped to at least one minute. */
const DEFAULT_REFRESH_MS = 5 * 60 * 1000
const MIN_REFRESH_MS = 60 * 1000

type Elements = {
  root: HTMLElement
  repo: HTMLElement
  pinned: HTMLElement
  follow: HTMLButtonElement
  demo: HTMLElement
  refresh: HTMLButtonElement
  search: HTMLInputElement
  searchClear: HTMLButtonElement
  closedRangeRoot: HTMLElement
  closedRangeButtons: Record<ClosedRange, HTMLButtonElement>
  issueLinesLabel: HTMLLabelElement
  issueLines: HTMLInputElement
  issueRailLabel: HTMLLabelElement
  issueRail: HTMLInputElement
  body: HTMLElement
  sourceRoot: HTMLElement
  sourceButtons: Record<DataSource, HTMLButtonElement>
  featureFilter: HTMLSelectElement
  viewButtons: Record<BoardView, HTMLButtonElement>
  layoutButtons: Record<BoardLayout, HTMLButtonElement>
}

/** `reset` drops the current model so a new workspace's failure shows its own state. */
type LoadRequest = { refresh?: boolean; reset?: boolean; source?: DataSource }

/** The "not in the current model" hint after a cross-view jump. */
type JumpNotice = { kind: BoardView; number: number; url: string }

/**
 * Patches a PR node's review badge after a drawer review lands. Approve / Request Changes flip it.
 * Plain comments (`commented`) leave the badge as-is and return false so the caller skips repainting.
 * Returns true only when the node exists and the badge changed.
 */
export function applyPrReviewBadge(
  model: BoardModel | null,
  number: number,
  reviewState: SubmittedBadgeState
): boolean {
  const node = model?.prs.find((candidate) => candidate.number === number)
  if (!node) return false
  if (reviewState === 'approved') node.reviewState = 'approved'
  else if (reviewState === 'changes_requested') node.reviewState = 'changes_requested'
  else return false
  return true
}

function segmented<T extends string>(
  label: string,
  items: { value: T; text: string }[]
): { root: HTMLElement; buttons: Record<T, HTMLButtonElement> } {
  const root = el('div', 'ghb-seg')
  root.setAttribute('role', 'group')
  root.setAttribute('aria-label', label)

  const buttons = {} as Record<T, HTMLButtonElement>
  for (const item of items) {
    const button = el('button', 'ghb-seg-btn', item.text)
    button.type = 'button'
    button.dataset.value = item.value
    buttons[item.value] = button
    root.append(button)
  }
  return { root, buttons }
}

function buildShell(root: HTMLElement, surface: BoardSurface): Elements {
  root.replaceChildren()
  root.classList.add('ghb-root')
  root.dataset.surface = surface
  root.style.color = 'var(--orca-foreground, #1f2328)'

  const header = el('header', 'ghb-header')
  const heading = el('div', 'ghb-heading')
  heading.append(
    el('h1', 'ghb-title', BOARD_TITLE),
    el('p', 'ghb-subtitle', 'issue 与 PR 的显式关系')
  )

  const source = segmented<DataSource>('数据源', [
    { value: 'github', text: 'GitHub' },
    { value: 'local', text: '本地 .scratch/' }
  ])
  const view = segmented<BoardView>('视图', [
    { value: 'issue', text: 'Issue' },
    { value: 'pr', text: 'PR' }
  ])
  const layout = segmented<BoardLayout>('布局', [
    { value: 'tree', text: '依赖树' },
    { value: 'focus', text: '聚焦' },
    { value: 'order', text: '执行顺序' }
  ])
  const featureFilter = el('select', 'ghb-feature-filter')
  featureFilter.setAttribute('aria-label', '筛选功能目录')
  featureFilter.hidden = true

  const switches = el('div', 'ghb-switches')
  switches.append(source.root, view.root, layout.root, featureFilter)

  const demo = el('span', 'ghb-badge', '示例数据')
  demo.hidden = true
  const repo = el('span', 'ghb-repo', '读取中…')
  repo.title = '当前工作区仓库'

  const pinned = el('span', 'ghb-pinned', '已固定仓库')
  pinned.hidden = true
  pinned.title = '设置里的仓库覆盖正在生效'
  const follow = el('button', 'ghb-follow', '跟随工作区')
  follow.type = 'button'
  follow.hidden = true
  follow.title = '清空仓库覆盖，回到当前工作区'

  const linesLabel = el('label', 'ghb-toggle ghb-lines-toggle')
  const issueLines = el('input', 'ghb-toggle-input')
  issueLines.type = 'checkbox'
  issueLines.setAttribute('aria-label', '显示关系线')
  linesLabel.append(issueLines, el('span', '', '显示关系线'))
  linesLabel.title = '宽页依赖树：只画悬停或钉住那一行的入边和出边'
  linesLabel.hidden = true

  const railLabel = el('label', 'ghb-toggle ghb-rail-toggle')
  const issueRail = el('input', 'ghb-toggle-input')
  issueRail.type = 'checkbox'
  issueRail.setAttribute('aria-label', '依赖轨道')
  railLabel.append(issueRail, el('span', '', '依赖轨道'))
  railLabel.title = '宽页依赖树：右侧轨道同时画出所有阻塞边，悬停一行时高亮它的边'
  railLabel.hidden = true

  const searchWrap = el('span', 'ghb-search')
  const search = el('input', 'ghb-search-input')
  search.type = 'search'
  search.placeholder = '搜索 #编号 / 标题'
  search.setAttribute('aria-label', '按编号或标题筛选')
  const searchClear = el('button', 'ghb-search-clear', '×')
  searchClear.type = 'button'
  searchClear.title = '清空搜索'
  searchClear.setAttribute('aria-label', '清空搜索')
  searchClear.hidden = true
  searchWrap.append(search, searchClear)

  const closedRangeControl = segmented<ClosedRange>(
    '已关闭范围',
    CLOSED_RANGE_OPTIONS.map((option) => ({ value: option.value, text: option.short }))
  )
  closedRangeControl.root.classList.add('ghb-closed-range')
  for (const option of CLOSED_RANGE_OPTIONS) {
    const btn = closedRangeControl.buttons[option.value]
    btn.title = option.title
    btn.setAttribute('aria-pressed', option.value === 'open' ? 'true' : 'false')
  }

  const refresh = el('button', 'ghb-refresh', '刷新')
  refresh.type = 'button'
  refresh.setAttribute('aria-label', '刷新')

  const headTop = el('div', 'ghb-head-top')
  headTop.append(heading, demo, repo, pinned, follow, refresh)

  const headFilter = el('div', 'ghb-head-filter')
  headFilter.append(searchWrap, closedRangeControl.root, linesLabel, railLabel)

  header.append(headTop, switches, headFilter)

  const body = el('main', 'ghb-body')
  body.setAttribute('aria-live', 'polite')

  root.append(header, body)
  return {
    root,
    repo,
    pinned,
    follow,
    demo,
    refresh,
    search,
    searchClear,
    closedRangeRoot: closedRangeControl.root,
    closedRangeButtons: closedRangeControl.buttons,
    issueLinesLabel: linesLabel,
    issueLines,
    issueRailLabel: railLabel,
    issueRail,
    body,
    sourceRoot: source.root,
    sourceButtons: source.buttons,
    featureFilter,
    viewButtons: view.buttons,
    layoutButtons: layout.buttons
  }
}

/** `wide` decides whether the wide-only Issue tree option is offered at all. */
function renderControls(
  elements: Elements,
  state: BoardViewState,
  wide: boolean,
  source: DataSource
): void {
  for (const kind of ['github', 'local'] as const) {
    elements.sourceButtons[kind].setAttribute(
      'aria-pressed',
      source === kind ? 'true' : 'false'
    )
  }
  elements.viewButtons.pr.hidden = source === 'local'
  if (source !== 'local') elements.featureFilter.hidden = true
  for (const view of ['issue', 'pr'] as const) {
    elements.viewButtons[view].setAttribute(
      'aria-pressed',
      state.view === view ? 'true' : 'false'
    )
  }
  const layout = currentLayout(state)
  for (const name of ['tree', 'focus', 'order'] as const) {
    const button = elements.layoutButtons[name]
    // The execution-order layout belongs to the Issue view only.
    button.hidden = !isLayoutFor(state.view, name)
    button.setAttribute('aria-pressed', layout === name ? 'true' : 'false')
  }

  // The relation-line toggle only exists on the wide Issue dependency tree;
  // narrow columns and the other views stay chip-only.
  const offered = wide && state.view === 'issue' && state.layouts.issue === 'tree'
  elements.issueLinesLabel.hidden = !offered
  elements.issueLines.checked = state.issueLines
  // The dependency rail is the second wide-only tree option; same visibility rule.
  elements.issueRailLabel.hidden = !offered
  elements.issueRail.checked = state.issueRail
}

function showLoading(elements: Elements): void {
  elements.body.replaceChildren(el('p', 'ghb-status', '正在读取工作区…'))
}

function formatTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '未知时间'
  const sameDay = date.toDateString() === new Date().toDateString()
  return date.toLocaleString(
    'zh-CN',
    sameDay
      ? { hour: '2-digit', minute: '2-digit' }
      : { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }
  )
}

function errorSummary(error: BoardError): string {
  if (error.code === 'rate_limited' && error.retryAfterMs !== undefined) {
    return `${error.message}约 ${formatWait(error.retryAfterMs)}后重试。`
  }
  return error.message
}

function markStale(model: BoardModel, error: BoardError): BoardModel {
  return {
    ...model,
    stale: true,
    lastError: { code: error.code, message: errorSummary(error) }
  }
}

/** The last good model, kept on screen after a failed refresh. */
function staleBanner(model: BoardModel, onRetry: () => void): HTMLElement {
  const box = el('div', 'ghb-stale')
  box.setAttribute('role', 'status')

  const head = el('div', 'ghb-stale-head')
  const detail = model.lastError
    ? `刷新失败：${model.lastError.message}`
    : '显示的是上一次成功刷新的数据。'
  head.append(el('span', 'ghb-stale-badge', '已过期'), el('span', 'ghb-stale-text', detail))

  const retry = el('button', 'ghb-retry', '重试')
  retry.type = 'button'
  retry.addEventListener('click', onRetry)
  head.append(retry)

  box.append(head, el('p', 'ghb-stale-time', `最后刷新于 ${formatTime(model.fetchedAt)}`))
  return box
}

function showError(elements: Elements, error: BoardError, reload: () => void): void {
  if (error.code !== 'empty_repo') {
    elements.repo.textContent = '未绑定仓库'
    elements.repo.title = error.message
  }
  elements.demo.hidden = true
  elements.sourceRoot.hidden = false
  elements.featureFilter.hidden = true
  elements.featureFilter.replaceChildren()
  renderErrorState(elements.body, error, { reload })
}

/**
 * Mounts the one board both entries render. Subscriptions are collected so closing the
 * panel or editor tab (a `pagehide` in the frame) releases the timer and listeners.
 */
export function mountBoard(root: HTMLElement, options: { surface: BoardSurface }): void {
  installFrameStyles()
  followTheme()
  const elements = buildShell(root, options.surface)
  showLoading(elements)

  // Wide-page measurement for the line toggle; the issue tree reads the same
  // helper, so both agree on the 900px breakpoint.
  let wide = isWidePage()
  let state = emptyViewState()
  let activeSource: DataSource = 'github'
  renderControls(elements, state, wide, activeSource)

  let current: BoardModel | null = null
  // The Issue/PR 详情抽屉: github rows open it, local rows never reach it.
  // A successful drawer review patches the board's PR badge and repaints the view.
  const drawer: DetailDrawer = createDetailDrawer(
    () => (current ? `${current.repo.owner}/${current.repo.name}` : 'unknown/unknown'),
    {
      getModel: () => current,
      onPrReviewSynced: (number, reviewState) => {
        if (applyPrReviewBadge(current, number, reviewState) && current) paintBody()
      }
    },
    { surface: options.surface }
  )
  root.append(drawer.element)
  let selectedFeature = ALL_FEATURES_KEY
  let closedRange: ClosedRange = 'open'
  // 按工作区隔离的会话状态（#48）：抽屉快照、搜索词、已关闭范围与分组折叠。
  const sessions = createWorkspaceSessionStore()
  let searchQuery = ''
  let collapsedGroups = new Set<string>()
  let jumpNotice: JumpNotice | null = null
  let busy = false
  let timer: ReturnType<typeof setInterval> | null = null
  let refreshMs = DEFAULT_REFRESH_MS
  let paintAbort: AbortController | null = null
  // Focus pinned by `board.setUiState` (screenshots) or the last session; applied once.
  let pinnedFocus: Record<BoardView, number | null> = { issue: null, pr: null }
  // Workspace following: the panel re-resolves its repo when the focused workspace changes.
  const followsWorkspace = options.surface === 'panel'
  let overrideRepo = ''
  let currentWorkspaceId: string | null = null
  // The editor keeps the workspace it opened in; only the panel moves with focus.
  let boundWorkspaceId: string | null = null
  // The first `workspace.changed` payload is the current context, not a switch.
  let workspaceCalibrated = false
  let workspaceSeq = 0
  let pendingLoad: LoadRequest | null = null
  const subscriptions: { dispose(): void }[] = []
  let cleaned = false

  const retry = (): void => {
    void load({ refresh: true })
  }

  elements.refresh.addEventListener('click', retry)
  // 快搜只筛已加载的数据：输入即重画，不请求远端；范围变化才重新拉取。
  elements.search.addEventListener('input', () => {
    searchQuery = elements.search.value
    elements.searchClear.hidden = normalizeSearchQuery(searchQuery) === ''
    persistWorkspaceUiState()
    if (current) paintBody()
  })
  elements.searchClear.addEventListener('click', () => {
    elements.search.value = ''
    searchQuery = ''
    elements.searchClear.hidden = true
    persistWorkspaceUiState()
    if (current) paintBody()
  })
  function renderClosedRange(): void {
    for (const option of CLOSED_RANGE_OPTIONS) {
      elements.closedRangeButtons[option.value].setAttribute(
        'aria-pressed',
        closedRange === option.value ? 'true' : 'false'
      )
    }
  }

  for (const option of CLOSED_RANGE_OPTIONS) {
    elements.closedRangeButtons[option.value].addEventListener('click', () => {
      if (closedRange === option.value) return
      closedRange = option.value
      renderClosedRange()
      persistWorkspaceUiState()
      void load()
    })
  }
  elements.sourceButtons.github.addEventListener('click', () => void chooseSource('github'))
  elements.sourceButtons.local.addEventListener('click', () => void chooseSource('local'))
  elements.featureFilter.addEventListener('change', () => {
    selectedFeature = elements.featureFilter.value || ALL_FEATURES_KEY
    if (current) paintBody()
  })
  elements.viewButtons.issue.addEventListener('click', () => chooseView('issue'))
  elements.viewButtons.pr.addEventListener('click', () => chooseView('pr'))
  elements.layoutButtons.tree.addEventListener('click', () => chooseLayout('tree'))
  elements.layoutButtons.focus.addEventListener('click', () => chooseLayout('focus'))
  elements.issueLines.addEventListener('change', () => {
    const on = elements.issueLines.checked
    const previous = state.issueLines
    state = setIssueLines(state, on)
    renderControls(elements, state, wide, activeSource)
    if (state.issueLines !== previous) {
      // Knowing the toggle changed needs no new GitHub data: only the drawn lines change.
      void saveIssueLines(orca.storage, state.issueLines).catch(() => {})
      if (!state.issueLines) persistPin(null)
    }
    if (current) paintBody()
  })
  elements.issueRail.addEventListener('change', () => {
    const on = elements.issueRail.checked
    const previous = state.issueRail
    state = setIssueRail(state, on)
    renderControls(elements, state, wide, activeSource)
    if (state.issueRail !== previous) {
      // The rail only draws what the model already has; no new GitHub request.
      void saveIssueRail(orca.storage, state.issueRail).catch(() => {})
    }
    if (current) paintBody()
  })
  elements.layoutButtons.order.addEventListener('click', () => chooseLayout('order'))
  elements.follow.addEventListener('click', () => void unfixRepo())

  // The wide flag follows the frame width; only the toggle's visibility depends on it.
  if (typeof ResizeObserver === 'function') {
    let scheduled = false
    const widthObserver = new ResizeObserver(() => {
      if (scheduled) return
      scheduled = true
      const fire = (): void => {
        scheduled = false
        const next = isWidePage()
        if (next === wide) return
        wide = next
        renderControls(elements, state, wide, activeSource)
      }
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(fire)
      else queueMicrotask(fire)
    })
    widthObserver.observe(document.body)
    subscriptions.push({ dispose: () => widthObserver.disconnect() })
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') startTimer()
    else stopTimer()
  })

  // Worker-driven refresh (the `githubBoard.refresh` command) and live setting changes.
  subscriptions.push(
    orca.plugin.on('board.refresh', () => {
      void load({ refresh: true })
    })
  )
  subscriptions.push(
    orca.on('workspace.changed', (payload) => {
      void onWorkspaceChanged(payload?.context ?? null)
    })
  )
  subscriptions.push(
    orca.storage.onDidChange((change) => {
      // Demo mode can be flipped from elsewhere (the screenshot flow writes the same key).
      if (change.key === 'demo' || change.key === 'demo.variant') void load({ refresh: true })
    })
  )
  subscriptions.push(
    orca.settings.onDidChange((change) => {
      if (change.key === 'refreshIntervalMinutes') {
        void applyRefreshInterval()
        return
      }
      if (change.key === 'showClosed') {
        void syncShowClosed().then(() => load())
        return
      }
      if (change.key === 'repoOverride') {
        void applyOverrideChange()
        return
      }
      if (change.key === 'githubToken' || change.key === 'allowGhToken') {
        void load({ refresh: true })
      }
    })
  )
  window.addEventListener('pagehide', cleanup, { once: true })

  void start()

  function cleanup(): void {
    if (cleaned) return
    cleaned = true
    stopTimer()
    paintAbort?.abort()
    for (const subscription of subscriptions.splice(0)) subscription.dispose()
  }

  async function start(): Promise<void> {
    await syncShowClosed()
    refreshMs = await readRefreshIntervalMs()
    overrideRepo = await readOverrideSetting()
    renderPinned()

    // Restore the active view, per-view layouts, pinned focus, and the Issue line state.
    const chosenView = state.view
    try {
      const stored = await loadStoredViewState(orca.storage)
      state = emptyViewState(stored.layouts, {
        issueLines: stored.issueLines,
        issueRail: stored.issueRail,
        issuePinned: stored.issuePinned
      })
      state = switchView(state, stored.view ?? chosenView)
      pinnedFocus = stored.focus
    } catch {
      state = emptyViewState()
    }
    renderControls(elements, state, wide, activeSource)

    startTimer()
    await load({ refresh: true })
  }

  async function syncShowClosed(): Promise<void> {
    // 全局开关只做初次默认值：开 = 全部已关闭；已有会话状态的工作区保留自己的范围。
    try {
      const id = currentSessionId()
      if (sessions.has(id)) {
        renderClosedRange()
        return
      }
      closedRange = closedRangeFromShowClosed((await orca.settings.get('showClosed')) === true)
    } catch {
      closedRange = 'open'
    }
    renderClosedRange()
  }

  async function readOverrideSetting(): Promise<string> {
    try {
      const value = await orca.settings.get('repoOverride')
      return typeof value === 'string' ? value.trim() : ''
    } catch {
      return ''
    }
  }

  /** Shows the pin marker and its way back to following the workspace (panel GitHub mode only). */
  function renderPinned(): void {
    const pinned = activeSource !== 'local' && followsWorkspace && overrideRepo !== ''
    elements.pinned.hidden = !pinned
    elements.follow.hidden = !pinned
  }

  /** The session bucket for the current workspace (panel follows focus, editor stays bound). */
  function currentSessionId(): string | null {
    if (followsWorkspace) return currentWorkspaceId
    return boundWorkspaceId ?? currentWorkspaceId
  }

  /** 暂存当前工作区的抽屉、搜索、已关闭范围与折叠分组，供切回时还原。 */
  function persistWorkspaceUiState(id: string | null = currentSessionId()): void {
    sessions.save(id, {
      drawerSnapshot: drawer.getSnapshot(),
      searchQuery,
      closedRange,
      collapsedGroups: new Set(collapsedGroups)
    })
  }

  /** 恢复目标工作区的会话状态；从未见过的工作区回到默认并关闭残留抽屉。 */
  function restoreWorkspaceUiState(id: string | null): void {
    const stored = sessions.restore(id)
    searchQuery = stored.searchQuery
    collapsedGroups = new Set(stored.collapsedGroups)
    closedRange = stored.closedRange
    elements.search.value = searchQuery
    elements.searchClear.hidden = normalizeSearchQuery(searchQuery) === ''
    renderClosedRange()
    drawer.restoreSnapshot(stored.drawerSnapshot)
  }

  /** 同工作区内数据源或仓库覆盖变化：抽屉历史不再兼容，直接关闭并清空。 */
  function clearWorkspaceDrawer(id: string | null): void {
    drawer.close()
    sessions.clearDrawer(id)
  }

  async function unfixRepo(): Promise<void> {
    elements.follow.disabled = true
    try {
      await orca.settings.set('repoOverride', '')
      // The settings listener may also fire; `applyOverrideChange` ignores the duplicate.
      await applyOverrideChange()
    } catch (error) {
      elements.follow.title = `无法清空仓库覆盖：${messageOf(error)}`
    } finally {
      elements.follow.disabled = false
    }
  }

  async function applyOverrideChange(): Promise<void> {
    const next = await readOverrideSetting()
    // The settings event can arrive after `unfixRepo` already applied the same value.
    if (next === overrideRepo) return
    overrideRepo = next
    // 仓库覆盖变化后旧抽屉内容不再属于当前仓库：立即关闭并清空历史。
    clearWorkspaceDrawer(currentSessionId())
    renderPinned()
    await load({ reset: true })
  }

  /**
   * Calibrates on the first event (the current context). The panel then reloads when the
   * focused workspace actually changes and no override is pinning the repo; the editor
   * only tracks focus so its auto-refresh never repaints another workspace's repo.
   */
  async function onWorkspaceChanged(context: { workspaceId?: string } | null): Promise<void> {
    const nextId = context?.workspaceId ?? null
    if (!workspaceCalibrated) {
      workspaceCalibrated = true
      currentWorkspaceId = nextId
      if (!followsWorkspace) boundWorkspaceId = nextId
      return
    }

    if (!followsWorkspace) {
      const previousId = currentWorkspaceId
      currentWorkspaceId = nextId
      // Refresh when the editor's own workspace regains focus.
      if (nextId !== null && nextId === boundWorkspaceId && previousId !== nextId) {
        void load({ refresh: true })
      }
      return
    }

    // The async settings read can outlive a later event, so only the newest wins.
    const seq = ++workspaceSeq
    const override = await readOverrideSetting()
    if (seq !== workspaceSeq) return
    overrideRepo = override
    renderPinned()

    const previousId = currentWorkspaceId
    const nextStoredSource = nextId !== null ? await readStoredDataSource(orca.storage, nextId) : null
    if (seq !== workspaceSeq) return
    if (shouldFollowWorkspace(previousId, nextId, override, activeSource, nextStoredSource)) {
      // 先暂存离开的工作区，再恢复目标工作区：B 没抽屉就立即关闭，A 的内容绝不残留。
      persistWorkspaceUiState(previousId)
      currentWorkspaceId = nextId
      restoreWorkspaceUiState(nextId)
      await load({ reset: true })
    } else {
      currentWorkspaceId = nextId
    }
  }

  function targetWorkspaceId(): string | undefined {
    const id = followsWorkspace ? currentWorkspaceId : (boundWorkspaceId ?? currentWorkspaceId)
    return id ?? undefined
  }

  async function chooseSource(source: DataSource): Promise<void> {
    if (current?.demo) return
    const workspaceId = targetWorkspaceId()
    // 数据源切换后旧抽屉内容不再兼容：立即关闭并清空该工作区的抽屉快照。
    clearWorkspaceDrawer(currentSessionId())
    activeSource = source
    if (source === 'local' && state.view !== 'issue') {
      state = switchView(state, 'issue')
    }
    renderPinned()
    renderControls(elements, state, wide, activeSource)
    try {
      await orca.plugin.request('board.setDataSource', {
        source,
        surface: options.surface,
        ...(workspaceId ? { workspaceId } : {})
      })
    } catch {
      // Best-effort persistence; passing `source` below still applies immediately.
    }
    await load({ reset: true, refresh: true, source })
  }

  /** The editor stays on the workspace it opened in, even when the board auto-refreshes. */
  function focusMatchesBinding(): boolean {
    if (followsWorkspace) return true
    if (boundWorkspaceId === null || currentWorkspaceId === null) return true
    return currentWorkspaceId === boundWorkspaceId
  }

  /** `refreshIntervalMinutes`, clamped to at least one minute; five when unreadable. */
  async function readRefreshIntervalMs(): Promise<number> {
    try {
      const minutes = await orca.settings.get('refreshIntervalMinutes')
      if (typeof minutes === 'number' && Number.isFinite(minutes)) {
        return Math.max(MIN_REFRESH_MS, minutes * 60 * 1000)
      }
    } catch {
      // Fall back to the default interval.
    }
    return DEFAULT_REFRESH_MS
  }

  async function applyRefreshInterval(): Promise<void> {
    refreshMs = await readRefreshIntervalMs()
    if (timer !== null) startTimer()
  }

  function startTimer(): void {
    stopTimer()
    timer = setInterval(() => {
      if (document.visibilityState === 'visible') void load({ refresh: true })
    }, refreshMs)
  }

  function stopTimer(): void {
    if (timer !== null) {
      clearInterval(timer)
      timer = null
    }
  }

  function setBusy(value: boolean): void {
    busy = value
    elements.refresh.disabled = value
    elements.refresh.setAttribute('aria-busy', value ? 'true' : 'false')
    elements.refresh.textContent = value ? '刷新中…' : '刷新'
  }

  function chooseView(view: BoardView): void {
    const changed = state.view !== view
    state = switchView(state, view)
    renderControls(elements, state, wide, activeSource)
    if (changed) persistActiveView()
    if (current) paintBody()
  }

  function chooseLayout(layout: BoardLayout): void {
    const previous = state.layouts[state.view]
    state = switchLayout(state, layout)
    renderControls(elements, state, wide, activeSource)
    if (state.layouts[state.view] !== previous) persistLayout()
    if (current) paintBody()
  }

  function persistLayout(): void {
    const view = state.view
    const layout = state.layouts[view]
    try {
      void saveLayout(orca.storage, view, layout).catch(() => {})
    } catch {
      // Storage is best effort; the board still works without remembering the layout.
    }
  }

  function persistActiveView(): void {
    try {
      void saveActiveView(orca.storage, state.view).catch(() => {})
    } catch {
      // Storage is best effort; the switch still works without remembering the view.
    }
  }

  /** Remembers (or clears) the pinned line row; the view already shows the change. */
  function persistPin(number: number | null): void {
    try {
      void saveIssuePinned(orca.storage, number).catch(() => {})
    } catch {
      // Storage is best effort; the pin still holds for this session.
    }
  }

  /** Applies the focus pinned before the first model, then forgets it. */
  function applyPinnedFocus(model: BoardModel): void {
    const issue = pinnedFocus.issue
    if (issue !== null && model.issues.some((node) => node.number === issue)) {
      state = { ...state, issueFocus: { focus: issue, history: [issue] } }
    }
    const pr = pinnedFocus.pr
    if (pr !== null && model.prs.some((node) => node.number === pr)) {
      state = { ...state, prFocus: { focus: pr, history: [pr] } }
    }
    pinnedFocus = { issue: null, pr: null }

    // A pin on an issue that is filtered out (closed, changed repo) would have no
    // row to draw beside; drop it rather than restore an invisible state.
    if (
      state.issuePinned !== null &&
      !model.issues.some((node) => node.number === state.issuePinned)
    ) {
      state = setIssuePinned(state, null)
      persistPin(null)
    }
  }

  /**
   * Cross-view jump for chips that switch views. Tail chips now open the
   * 详情抽屉 instead (Story 3), so this stays for other cross-view entries
   * such as filtered-out jump notices.
   */
  function jump(kind: BoardView, number: number): void {
    if (!current) return
    const outcome =
      kind === 'issue'
        ? jumpToIssue(state, current, number)
        : jumpToPr(state, current, number)

    if (!outcome.found) {
      jumpNotice = { kind, number, url: outcome.url }
      paintBody()
      return
    }

    jumpNotice = null
    const previousView = state.view
    state = outcome.state
    renderControls(elements, state, wide, activeSource)
    if (state.view !== previousView) persistActiveView()
    persistLayout()
    paintBody()
  }

  function renderJumpNotice(): HTMLElement {
    const notice = jumpNotice
    if (!notice) return el('div', '')
    const box = el('div', 'ghb-jump-notice')
    box.setAttribute('role', 'status')
    const text =
      notice.kind === 'pr'
        ? `PR #${notice.number} 不在当前视图，可能已关闭或已合并并被隐藏。`
        : `Issue #${notice.number} 不在当前视图，可能已关闭并被隐藏。`

    const open = el('button', 'ghb-notice-open', '在 GitHub 打开')
    open.type = 'button'
    open.addEventListener('click', () => {
      void orca.shell?.openExternal(notice.url)
    })

    const dismiss = el('button', 'ghb-notice-dismiss', '知道了')
    dismiss.type = 'button'
    dismiss.addEventListener('click', () => {
      jumpNotice = null
      paintBody()
    })

    box.append(el('span', 'ghb-notice-text', text), open, dismiss)
    return box
  }

  function paintBody(): void {
    if (!current) return
    const scoped = filterBoardByFeature(current, selectedFeature)
    const filterOptions = { searchQuery, closedRange }
    const model = applyBoardFilters(scoped, filterOptions)

    paintAbort?.abort()
    paintAbort = new AbortController()
    const signal = paintAbort.signal

    const isLocal = model.source === 'local'
    if (isLocal && state.view !== 'issue') {
      state = switchView(state, 'issue')
    }
    state = { ...state, issueFocus: normalizeIssueFocus(model, state.issueFocus) }
    renderControls(elements, state, wide, activeSource)

    const children: HTMLElement[] = []
    if (model.stale) children.push(staleBanner(model, retry))
    if (jumpNotice) children.push(renderJumpNotice())
    if (isLocal && model.empty && model.issues.length === 0) {
      const box = el('div', 'ghb-placeholder')
      box.append(
        el('div', 'ghb-mark', '#'),
        el('h2', 'ghb-empty-title', '当前工作区还没有 .scratch/ 本地议题'),
        el(
          'p',
          'ghb-empty-text',
          '在工作区下创建 .scratch/<功能>/issues/ 目录并放入 Markdown 议题文件，即可在这里查看。'
        )
      )
      children.push(box)
      elements.body.replaceChildren(...children)
      return
    }
    const hiddenPart =
      model.counts.hiddenIssues > 0 ? ` · 已隐藏 ${model.counts.hiddenIssues}` : ''
    children.push(
      el(
        'p',
        'ghb-counts',
        isLocal
          ? `开放 issue ${model.counts.openIssues}${hiddenPart} · 刷新于 ${formatTime(model.fetchedAt)}`
          : `开放 issue ${model.counts.openIssues} · 开放 PR ${model.counts.openPrs}${hiddenPart} · 刷新于 ${formatTime(model.fetchedAt)}`
      )
    )
    // 本地筛选有、筛后无：给明确的“无匹配”提示，而不是各视图的空仓库文案。
    const visibleCount = state.view === 'issue' ? model.issues.length : model.prs.length
    const scopedCount = state.view === 'issue' ? scoped.issues.length : scoped.prs.length
    if (visibleCount === 0 && scopedCount > 0 && isBoardFilterActive(filterOptions)) {
      children.push(renderFilterEmpty(filterOptions))
      elements.body.replaceChildren(...children)
      return
    }
    children.push(
      state.view === 'issue'
        ? renderIssueSection(model, options.surface, signal)
        : renderPrSection(model, signal)
    )

    elements.body.replaceChildren(...children)
  }

  /** 筛选结果为空的提示，附带一键清空。 */
  function renderFilterEmpty(options: { searchQuery: string; closedRange: ClosedRange }): HTMLElement {
    const copy = boardFilterEmptyText(options)
    const box = el('div', 'ghb-filter-empty')
    box.setAttribute('role', 'status')
    box.append(el('p', 'ghb-filter-empty-title', copy.title), el('p', 'ghb-filter-empty-text', copy.text))
    const clear = el('button', 'ghb-filter-empty-clear', '清空筛选')
    clear.type = 'button'
    clear.addEventListener('click', () => {
      elements.search.value = ''
      searchQuery = ''
      elements.searchClear.hidden = true
      closedRange = 'open'
      renderClosedRange()
      persistWorkspaceUiState()
      void load()
    })
    box.append(clear)
    return box
  }

  /** Row shortcut shared by the tree and execution-order layouts. */
  function focusIssue(model: BoardModel, number: number): void {
    state = focusItem(state, model, { kind: 'issue', number })
    state = switchLayout(state, 'focus')
    persistLayout()
    renderControls(elements, state, wide, activeSource)
    paintBody()
  }

  /** Group collapse shared by the tree and execution-order layouts; kept per workspace. */
  function toggleGroup(key: string): void {
    if (collapsedGroups.has(key)) collapsedGroups.delete(key)
    else collapsedGroups.add(key)
    persistWorkspaceUiState()
    if (current) paintBody()
  }

  /** GitHub Issue rows and 尾部关联 Issue chips open the 详情抽屉 in place. */
  function openIssueDrawer(issue: IssueNode): void {
    drawer.openIssue({ number: issue.number, title: issue.title, url: issue.url })
  }

  /**
   * Tail-chip entry shared by the tree, focus and PR views: tail chips always
   * open the 详情抽屉 in place (#40 Story 3). Explicit focus buttons and
   * neighbor cards keep switching focus; they never go through this path.
   */
  function openIssueDrawerByNumber(number: number): void {
    const issue = current?.issues.find((candidate) => candidate.number === number)
    drawer.openIssue({
      number,
      title: issue?.title ?? '',
      url: issue?.url ?? (current ? `${current.repo.url}/issues/${number}` : '')
    })
  }

  /** GitHub PR rows and 尾部关联 PR chips open the PR 详情抽屉 in place. */
  function openPrDrawer(pr: PrNode): void {
    drawer.openPr({ number: pr.number, title: pr.title, url: pr.url })
  }

  /** Issue/PR-view 尾部关联 PR chips carry only a number; resolve it against the model. */
  function openPrDrawerByNumber(number: number): void {
    const pr = current?.prs.find((candidate) => candidate.number === number)
    drawer.openPr({
      number,
      title: pr?.title ?? '',
      url: pr?.url ?? (current ? `${current.repo.url}/pull/${number}` : '')
    })
  }

  function renderIssueSection(
    model: BoardModel,
    surface: BoardSurface,
    signal: AbortSignal
  ): HTMLElement {
    if (state.layouts.issue === 'focus') {
      return renderIssueFocus(model, state.issueFocus, {
        surface,
        showClosed: closedRangeNeedsFetch(closedRange),
        signal,
        onExit: () => chooseLayout('tree'),
        onBack: () => {
          state = goBack(state)
          paintBody()
        },
        // Tail PR chips open the 详情抽屉, same as the tree view (#40 Story 3).
        onPrChip: openPrDrawerByNumber
      })
    }

    if (state.layouts.issue === 'order') {
      return renderWaveView(model, {
        surface,
        showClosed: closedRangeNeedsFetch(closedRange),
        signal,
        collapsedGroups,
        onToggleGroup: toggleGroup,
        onFocus: (number) => focusIssue(model, number),
        onIssueOpen: openIssueDrawer
      })
    }

    return renderIssueView(model, {
      surface,
      showClosed: closedRangeNeedsFetch(closedRange),
      signal,
      lines: state.issueLines,
      rail: state.issueRail,
      pinned: state.issuePinned,
      collapsedGroups,
      onToggleGroup: toggleGroup,
      onPinChange: (number) => {
        // Pin changes repaint only the lines inside the view; keep the model and no request.
        state = setIssuePinned(state, number)
        persistPin(number)
      },
      onFocus: (number) => focusIssue(model, number),
      onIssueOpen: openIssueDrawer,
      onPrChip: openPrDrawerByNumber
    })
  }

  function renderPrSection(model: BoardModel, signal: AbortSignal): HTMLElement {
    const host = el('div', 'ghb-pr-host')
    const prState: PrViewState = {
      layout: state.layouts.pr,
      focus: state.prFocus
    }

    const onChange = (): void => {
      // The renderer owns the layout flip between tree and focus; mirror it back.
      if (state.view === 'pr' && prState.layout !== state.layouts.pr) {
        state = switchLayout(state, prState.layout)
        persistLayout()
      }
      renderControls(elements, state, wide, activeSource)
      paintBody()
    }

    host.append(
      renderPrView(model, {
        surface: options.surface,
        state: prState,
        signal,
        onChange,
        onPrOpen: openPrDrawer,
        onIssueChip: openIssueDrawerByNumber
      })
    )
    return host
  }

  async function load(request: LoadRequest = {}): Promise<void> {
    // The editor keeps its repo when another workspace is focused.
    if (!focusMatchesBinding()) return
    if (busy) {
      // A workspace switch during an in-flight request must not be lost.
      pendingLoad = request
      return
    }
    setBusy(true)
    if (request.reset) {
      // Do not keep the old workspace's board (or its repo) under a new workspace.
      current = null
      selectedFeature = ALL_FEATURES_KEY
      elements.featureFilter.hidden = true
      elements.featureFilter.replaceChildren()
      paintAbort?.abort()
      paintAbort = null
      showLoading(elements)
    }

    try {
      await loadNow(request)
    } finally {
      setBusy(false)
      const next = pendingLoad
      pendingLoad = null
      if (next) void load(next)
    }
  }

  async function loadNow(request: LoadRequest): Promise<void> {
    const workspaceId = !followsWorkspace ? (boundWorkspaceId ?? undefined) : undefined
    let result: BoardResult
    try {
      result = await orca.plugin.request('board.get', {
        includeClosed: closedRangeNeedsFetch(closedRange),
        refresh: request.refresh === true,
        surface: options.surface,
        ...(request.source ? { source: request.source } : {}),
        ...(workspaceId ? { workspaceId } : {})
      })
    } catch (error) {
      const failure: BoardError = {
        code: 'unknown',
        message: messageOf(error)
      }
      if (current) {
        current = markStale(current, failure)
        showModel(current)
      } else {
        paintAbort?.abort()
        paintAbort = null
        activeSource = 'github'
        renderPinned()
        renderControls(elements, state, wide, activeSource)
        showError(elements, failure, retry)
      }
      return
    }

    if (result.ok) {
      current = result.model
      applyPinnedFocus(result.model)
      showModel(result.model)
      drawer.refreshRelations()
    } else if (current) {
      // A failed refresh never drops what is already on screen; it only marks it stale.
      current = markStale(current, result.error)
      showModel(current)
    } else {
      paintAbort?.abort()
      paintAbort = null
      activeSource = 'github'
      renderPinned()
      renderControls(elements, state, wide, activeSource)
      showError(elements, result.error, retry)
    }
  }

  function showModel(model: BoardModel): void {
    if (model.workspaceId) {
      if (currentWorkspaceId === null) currentWorkspaceId = model.workspaceId
      if (!followsWorkspace && boundWorkspaceId === null) {
        boundWorkspaceId = model.workspaceId
      }
    }
    const isLocal = model.source === 'local'
    activeSource = isLocal ? 'local' : 'github'
    selectedFeature = resolveFeatureFilter(model, selectedFeature)
    renderFeatureFilter(model)
    if (isLocal && state.view !== 'issue') {
      state = switchView(state, 'issue')
    }
    if (isLocal) {
      elements.repo.textContent = `${model.repo.name} · 本地 .scratch/`
      elements.repo.title = `${model.repo.name}（本地 .scratch/）`
    } else {
      elements.repo.textContent = `${model.repo.owner}/${model.repo.name}`
      elements.repo.title = model.repo.url
    }
    elements.sourceRoot.hidden = model.demo
    elements.demo.hidden = !model.demo
    renderPinned()
    paintBody()
  }

  function renderFeatureFilter(model: BoardModel): void {
    const options = extractFeatureOptions(model)
    if (options.length === 0) {
      elements.featureFilter.hidden = true
      elements.featureFilter.replaceChildren()
      return
    }
    const nodes = options.map((opt) => {
      const option = el('option', '', opt.title)
      option.value = opt.key
      return option
    })
    elements.featureFilter.replaceChildren(...nodes)
    elements.featureFilter.value = selectedFeature
    elements.featureFilter.hidden = false
  }
}
