import { element } from './dom.ts'
import type { BoardModel } from '../worker/model.ts'
import type { DrawerSnapshot } from './workspace-session.ts'
import {
  createCommentBox,
  createReviewPanel,
  type AddCommentFn,
  type SubmitReviewFn,
  type SubmittedBadgeState
} from './drawer-mutations.ts'
import type { Label } from '../worker/model.ts'
import type { IssueDetail, PrDetail } from '../worker/detail.ts'
import { isAuthWriteError, writeErrorText } from './drawer-mutations.ts'
import { renderPrFilesSection, type PrFilesPageResult } from './pr-files.ts'
import { labelChip } from './issue-shared.ts'
import { PR_STATUS_LABELS, REVIEW_STATE_LABELS } from './labels.ts'
import { renderMarkdown } from './markdown.ts'

export type IssueDetailInput = {
  number: number
  title: string
  url: string
}

export type PrDetailInput = {
  number: number
  title: string
  url: string
}

export type DrawerFetchResult =
  | { ok: true; detail: IssueDetail }
  | { ok: false; error: { code: string; message: string } }

export type PrDrawerFetchResult =
  | { ok: true; detail: PrDetail }
  | { ok: false; error: { code: string; message: string } }

export type DrawerMutationResults = {
  addComment: { ok: true } | { ok: false; error: { code: string; message: string } }
  submitReview:
    | { ok: true; reviewState: SubmittedBadgeState }
    | { ok: false; error: { code: string; message: string } }
}

export type DrawerDeps = {
  /** Defaults to `orca.plugin.request('board.getIssueDetail', …)`; injected in tests. */
  fetchDetail?: (number: number, refresh: boolean) => Promise<DrawerFetchResult>
  /** Defaults to `orca.plugin.request('board.getPrDetail', …)`; injected in tests. */
  fetchPrDetail?: (number: number, refresh: boolean) => Promise<PrDrawerFetchResult>
  /** Defaults to `orca.plugin.request('board.getPrFiles', …)`; injected in tests. */
  fetchPrFiles?: (number: number, page: number) => Promise<PrFilesPageResult>
  /** Defaults to `orca.plugin.request('board.addComment', …)`; injected in tests. */
  addComment?: AddCommentFn
  /** Defaults to `orca.plugin.request('board.submitPrReview', …)`; injected in tests. */
  submitReview?: SubmitReviewFn
  /** Called after a review lands so the board can sync the PR review badge. */
  onPrReviewSynced?: (number: number, reviewState: SubmittedBadgeState) => void
  /** Defaults to `orca.shell.openExternal`; injected in tests. */
  openExternal?: (url: string) => void
  /** Board model the header relations bar reads; the board wires the live model. */
  getModel?: () => BoardModel | null
}

export type DrawerSurface = 'panel' | 'editor'

export type DrawerOptions = {
  /** Wide editor surfaces get the two-column workbench; narrow panels get one column. */
  surface?: DrawerSurface
}

export type IssueDrawer = {
  element: HTMLElement
  open: (issue: IssueDetailInput) => void
  close: () => void
  isOpen: () => boolean
  /** Session-memory cache keyed by repo + kind + number; refresh bypasses it. */
  cache: Map<string, IssueDetail>
}

export type DetailItemInput = IssueDetailInput & { kind?: 'issue' | 'pr' }

export type DetailDrawer = {
  element: HTMLElement
  open: (issue: IssueDetailInput) => void
  openIssue: (issue: IssueDetailInput) => void
  openPr: (pr: PrDetailInput) => void
  close: () => void
  isOpen: () => boolean
  /** Session-memory cache keyed by repo + kind + number; refresh bypasses it. */
  cache: Map<string, IssueDetail | PrDetail>
  /**
   * 当前抽屉快照：未打开时为 `null`。工作区切换前暂存，切回时还原。
   * `activeTab` 与 `graphCollapsed`（关系区收起状态）为 #51 的局部关系图预留。
   */
  getSnapshot: () => DrawerSnapshot
  /** `null` 表示关闭并清空历史；非空则恢复条目、返回/前进栈与 tab/收起状态。 */
  restoreSnapshot: (snapshot: DrawerSnapshot) => void
}

type CurrentItem = { kind: 'issue' | 'pr'; number: number; title: string; url: string }

/** Header relations bar shows this many chips before collapsing the rest behind `+N`. */
export const MAX_VISIBLE_RELATIONS = 7

type InRepoRelation = { kind: 'issue' | 'pr'; number: number; prefix: string; tone: 'in' | 'out' | 'soft' }

/** Cross-repo chip with its kind so the URL can pick `/issues/` vs `/pull/`. */
export type CrossRepoRef = { ref: string; kind: 'issue' | 'pr' }

/** Strip a trailing `:pr` / `:issue` kind suffix, keeping the displayed `owner/repo#N` clean. */
function splitRefKind(reference: string): { ref: string; kind: 'issue' | 'pr' | null } {
  if (reference.endsWith(':pr')) return { ref: reference.slice(0, -':pr'.length), kind: 'pr' }
  if (reference.endsWith(':issue')) return { ref: reference.slice(0, -':issue'.length), kind: 'issue' }
  return { ref: reference, kind: null }
}

/** `owner/repo#N` → that repo's issue or PR URL. A malformed ref does nothing. */
export function referenceUrl(reference: string, kind: 'issue' | 'pr' = 'issue'): string | null {
  const clean = splitRefKind(reference).ref
  const hash = clean.lastIndexOf('#')
  if (hash <= 0) return null
  const repo = clean.slice(0, hash)
  const number = clean.slice(hash + 1)
  if (!/^\d+$/.test(number)) return null
  return kind === 'pr'
    ? `https://github.com/${repo}/pull/${number}`
    : `https://github.com/${repo}/issues/${number}`
}

export const WIDE_BODY_WIDTH = 900
/** A panel is narrow by nature; only a very wide frame earns it the workbench. */
export const PANEL_WIDE_WIDTH = 1100

/**
 * Pure layout decision, kept testable: panels default to `narrow` unless their
 * own container width proves wide; editors follow the frame width.
 */
export function resolveLayout(
  surface: DrawerSurface,
  containerWidth?: number
): 'wide' | 'narrow' {
  if (surface === 'panel') {
    if (typeof containerWidth === 'number' && containerWidth > 0) {
      return containerWidth >= PANEL_WIDE_WIDTH ? 'wide' : 'narrow'
    }
    return 'narrow'
  }
  if (typeof document === 'undefined' || !document.body) {
    return surface === 'editor' ? 'wide' : 'narrow'
  }
  const width = document.body.clientWidth
  if (!width || width <= 0) return surface === 'editor' ? 'wide' : 'narrow'
  return width >= WIDE_BODY_WIDTH ? 'wide' : 'narrow'
}

function prStateText(detail: PrDetail): string {
  if (detail.state === 'merged' || detail.merged) return '已合并'
  if (detail.state === 'closed') return '已关闭'
  if (detail.draft) return PR_STATUS_LABELS.draft
  return '开放中'
}

/**
 * The read-only Issue/PR 详情抽屉: header (title, labels, 刷新 /
 * 在 GitHub 打开 / close), safe Markdown body and discussion timeline.
 * Wide editor surfaces render the Variant B two-column workbench
 * (left: 正文 + PR 改动文件占位; right sticky: 讨论 + 评审占位);
 * narrow panels collapse to a single column with 正文/讨论 tabs.
 * Github rows open it; local `.scratch/` rows never reach it.
 */
export function createDetailDrawer(
  cacheKeyPrefix: () => string,
  deps: DrawerDeps = {},
  options: DrawerOptions = {}
): DetailDrawer {
  const surface: DrawerSurface = options.surface ?? 'editor'
  const fetchIssue =
    deps.fetchDetail ??
    ((number: number, refresh: boolean) =>
      orca.plugin.request('board.getIssueDetail', {
        number,
        ...(refresh ? { refresh: true } : {})
      }) as Promise<DrawerFetchResult>)
  const fetchPr =
    deps.fetchPrDetail ??
    ((number: number, refresh: boolean) =>
      orca.plugin.request('board.getPrDetail', {
        number,
        ...(refresh ? { refresh: true } : {})
      }) as Promise<PrDrawerFetchResult>)
  const openExternal =
    deps.openExternal ??
    ((url: string) => {
      void orca.shell?.openExternal(url)
    })
  const getModel = deps.getModel ?? ((): BoardModel | null => null)
  const fetchFiles =
    deps.fetchPrFiles ??
    ((number: number, page: number) =>
      orca.plugin.request('board.getPrFiles', {
        number,
        page
      }) as Promise<PrFilesPageResult>)
  /** The worker resolves the target repo itself, but passing it keeps mutations precise. */
  const repoOf = (): { owner?: string; name?: string } => {
    const prefix = cacheKeyPrefix()
    const slash = prefix.indexOf('/')
    if (slash <= 0 || slash === prefix.length - 1) return {}
    const owner = prefix.slice(0, slash)
    const name = prefix.slice(slash + 1)
    if (!owner || !name || owner === 'unknown' || name === 'unknown') return {}
    return { owner, name }
  }
  const addComment: AddCommentFn =
    deps.addComment ??
    (async (kind, number, body) => {
      const result = (await orca.plugin.request('board.addComment', {
        ...repoOf(),
        kind,
        number,
        body
      })) as DrawerMutationResults['addComment']
      return result.ok
        ? { ok: true as const }
        : { ok: false as const, error: { code: result.error.code, message: result.error.message } }
    })
  const submitReview: SubmitReviewFn =
    deps.submitReview ??
    (async (number, event, body) => {
      const result = (await orca.plugin.request('board.submitPrReview', {
        ...repoOf(),
        number,
        event,
        body
      })) as DrawerMutationResults['submitReview']
      return result.ok
        ? { ok: true as const, reviewState: result.reviewState }
        : { ok: false as const, error: { code: result.error.code, message: result.error.message } }
    })
  const onPrReviewSynced = deps.onPrReviewSynced

  const cache = new Map<string, IssueDetail | PrDetail>()
  const keyOf = (kind: 'issue' | 'pr', number: number): string =>
    `${cacheKeyPrefix()}#${kind}-${number}`

  const backdrop = element('div', 'ghb-drawer-backdrop')
  backdrop.hidden = true
  const drawer = element('aside', 'ghb-drawer')
  drawer.setAttribute('role', 'dialog')
  drawer.setAttribute('aria-label', 'Issue 详情')
  drawer.dataset.surface = surface
  drawer.hidden = true
  backdrop.append(drawer)

  /** The panel's own width, not the frame width: narrow sidebars stay single-column. */
  function panelContainerWidth(): number | undefined {
    const own = (drawer as unknown as { clientWidth?: number }).clientWidth
    if (typeof own === 'number' && own > 0) return own
    const parent = drawer.parentElement as unknown as { clientWidth?: number } | null
    const parentWidth = parent?.clientWidth
    if (typeof parentWidth === 'number' && parentWidth > 0) return parentWidth
    return undefined
  }

  function currentLayout(): 'wide' | 'narrow' {
    if (surface === 'panel') return resolveLayout(surface, panelContainerWidth())
    return resolveLayout(surface)
  }

  drawer.dataset.layout = currentLayout()

  const header = element('div', 'ghb-drawer-head')
  const title = element('h2', 'ghb-drawer-title', '')
  const branch = element('p', 'ghb-drawer-branch')
  branch.hidden = true
  const badges = element('div', 'ghb-drawer-badges')
  badges.hidden = true
  const meta = element('div', 'ghb-drawer-meta')
  const actions = element('div', 'ghb-drawer-actions')
  const backBtn = element('button', 'ghb-drawer-back', '← 返回上一条')
  backBtn.type = 'button'
  backBtn.title = '返回上一条（抽屉内跳转历史）'
  backBtn.setAttribute('aria-label', '返回上一条')
  backBtn.disabled = true
  const forwardBtn = element('button', 'ghb-drawer-forward', '前进 →')
  forwardBtn.type = 'button'
  forwardBtn.title = '前进到下一条（抽屉内跳转历史）'
  forwardBtn.setAttribute('aria-label', '前进')
  forwardBtn.disabled = true
  const refreshBtn = element('button', 'ghb-drawer-refresh', '刷新')
  refreshBtn.type = 'button'
  refreshBtn.title = '重新从 GitHub 拉取正文与评论'
  refreshBtn.setAttribute('aria-label', '刷新')
  const openBtn = element('button', 'ghb-drawer-open', '在 GitHub 打开')
  openBtn.type = 'button'
  const closeBtn = element('button', 'ghb-drawer-close', '×')
  closeBtn.type = 'button'
  closeBtn.setAttribute('aria-label', '关闭详情抽屉')
  closeBtn.title = '关闭（Esc）'
  actions.append(backBtn, forwardBtn, refreshBtn, openBtn, closeBtn)
  const relations = element('div', 'ghb-drawer-relations')
  relations.setAttribute('aria-label', '关联关系')
  relations.hidden = true
  header.append(title, branch, badges, meta, actions, relations)

  const tabs = element('div', 'ghb-drawer-tabs')
  tabs.setAttribute('role', 'tablist')
  tabs.setAttribute('aria-label', '详情视图切换')
  const bodyTab = element('button', 'ghb-drawer-tab', '正文')
  bodyTab.type = 'button'
  bodyTab.setAttribute('role', 'tab')
  const discussionTab = element('button', 'ghb-drawer-tab', '讨论')
  discussionTab.type = 'button'
  discussionTab.setAttribute('role', 'tab')
  const filesTab = element('button', 'ghb-drawer-tab', '改动文件')
  filesTab.type = 'button'
  filesTab.setAttribute('role', 'tab')
  filesTab.hidden = true
  tabs.append(bodyTab, discussionTab, filesTab)

  const body = element('div', 'ghb-drawer-body')
  const workbench = element('div', 'ghb-drawer-workbench')
  const mainCol = element('div', 'ghb-drawer-main')
  const sideCol = element('div', 'ghb-drawer-side')
  workbench.append(mainCol, sideCol)
  body.append(workbench)
  drawer.append(header, tabs, body)

  let current: CurrentItem | null = null
  let opened = false
  let tab: 'body' | 'discussion' | 'files' = 'body'
  let backStack: CurrentItem[] = []
  let forwardStack: CurrentItem[] = []
  let relationsExpanded = false

  function updateNavButtons(): void {
    backBtn.disabled = backStack.length === 0
    forwardBtn.disabled = forwardStack.length === 0
  }

  function targetInput(kind: 'issue' | 'pr', number: number): CurrentItem {
    const model = getModel()
    if (model) {
      if (kind === 'issue') {
        const node = model.issues.find((entry) => entry.number === number)
        if (node) return { kind, number, title: node.title, url: node.url }
      } else {
        const node = model.prs.find((entry) => entry.number === number)
        if (node) return { kind, number, title: node.title, url: node.url }
      }
      const repoUrl = model.repo.url
      const url = kind === 'issue' ? `${repoUrl}/issues/${number}` : `${repoUrl}/pull/${number}`
      return { kind, number, title: '', url }
    }
    return { kind, number, title: '', url: '' }
  }

  function crossKindOf(ref: string, prRefs?: readonly string[]): 'issue' | 'pr' {
    const suffixed = splitRefKind(ref).kind
    if (suffixed) return suffixed
    if (prRefs?.includes(ref)) return 'pr'
    return 'issue'
  }

  function collectRelations(item: CurrentItem): { inRepo: InRepoRelation[]; cross: CrossRepoRef[] } {
    const model = getModel()
    if (!model) return { inRepo: [], cross: [] }
    const toCross = (refs: readonly string[], prRefs?: readonly string[]): CrossRepoRef[] => {
      const seen = new Set<string>()
      const out: CrossRepoRef[] = []
      for (const raw of refs) {
        const { ref } = splitRefKind(raw)
        if (seen.has(ref)) continue
        seen.add(ref)
        out.push({ ref, kind: crossKindOf(raw, prRefs) })
      }
      return out
    }
    if (item.kind === 'issue') {
      const node = model.issues.find((entry) => entry.number === item.number)
      if (!node) return { inRepo: [], cross: [] }
      const inRepo: InRepoRelation[] = []
      if (node.parent !== null) inRepo.push({ kind: 'issue', number: node.parent, prefix: '父', tone: 'out' })
      for (const number of node.subIssues) {
        inRepo.push({ kind: 'issue', number, prefix: '子', tone: 'out' })
      }
      for (const number of node.blockedBy) {
        inRepo.push({ kind: 'issue', number, prefix: '被阻', tone: 'in' })
      }
      for (const number of node.blocking) {
        inRepo.push({ kind: 'issue', number, prefix: '阻塞', tone: 'out' })
      }
      for (const number of node.closedByPrs) {
        inRepo.push({ kind: 'pr', number, prefix: 'PR', tone: 'out' })
      }
      if (node.duplicateOf !== null) {
        inRepo.push({ kind: 'issue', number: node.duplicateOf, prefix: '重复', tone: 'soft' })
      }
      for (const number of node.relatesTo) {
        inRepo.push({ kind: 'issue', number, prefix: '相关', tone: 'soft' })
      }
      const cross = toCross(
        [...node.crossRepoRefs, ...(node.crossRepoBlockedBy ?? []), ...(node.crossRepoBlocking ?? [])],
        node.crossRepoPrRefs
      )
      return { inRepo, cross }
    }
    const node = model.prs.find((entry) => entry.number === item.number)
    if (!node) return { inRepo: [], cross: [] }
    const inRepo: InRepoRelation[] = []
    for (const number of node.closesIssues) {
      inRepo.push({ kind: 'issue', number, prefix: '关闭', tone: 'out' })
    }
    for (const number of node.sameIssuePrs) {
      inRepo.push({ kind: 'pr', number, prefix: '同题PR', tone: 'out' })
    }
    return { inRepo, cross: toCross([...node.crossRepoRefs]) }
  }

  function relationTitle(relation: InRepoRelation): string {
    const model = getModel()
    if (model) {
      if (relation.kind === 'issue') {
        const node = model.issues.find((entry) => entry.number === relation.number)
        if (node) return `${relation.prefix} #${relation.number}：${node.title}（点击在抽屉内打开）`
      } else {
        const node = model.prs.find((entry) => entry.number === relation.number)
        if (node) return `${relation.prefix} #${relation.number}：${node.title}（点击在抽屉内打开）`
      }
    }
    return `${relation.prefix} #${relation.number}（点击在抽屉内打开）`
  }

  function paintRelations(item: CurrentItem): void {
    const { inRepo, cross } = collectRelations(item)
    relations.replaceChildren()
    if (inRepo.length === 0 && cross.length === 0) {
      relations.hidden = true
      return
    }
    relations.hidden = false
    let shown = 0
    const showInRepo = relationsExpanded ? inRepo : inRepo.slice(0, MAX_VISIBLE_RELATIONS)
    shown += showInRepo.length
    for (const relation of showInRepo) {
      const chip = element(
        'button',
        `ghb-drawer-rel-chip ghb-rel-chip ghb-rel-${relation.tone}`,
        `${relation.prefix} #${relation.number}`
      )
      chip.type = 'button'
      chip.dataset.kind = relation.kind
      chip.dataset.number = String(relation.number)
      const label = relationTitle(relation)
      chip.title = label
      chip.setAttribute('aria-label', label)
      chip.addEventListener('click', () => navigateTo(relation.kind, relation.number))
      relations.append(chip)
    }
    const remaining = Math.max(0, MAX_VISIBLE_RELATIONS - shown)
    if (!relationsExpanded) {
      const crossShown = cross.slice(0, remaining)
      for (const ref of crossShown) {
        relations.append(crossChip(ref.ref, ref.kind))
        shown += 1
      }
    } else {
      for (const ref of cross) {
        relations.append(crossChip(ref.ref, ref.kind))
      }
    }
    const total = inRepo.length + cross.length
    if (total > MAX_VISIBLE_RELATIONS) {
      const hidden = total - (relationsExpanded ? total : MAX_VISIBLE_RELATIONS)
      const more = element(
        'button',
        'ghb-drawer-rel-more',
        relationsExpanded ? '收起' : `+${hidden}`
      )
      more.type = 'button'
      more.title = relationsExpanded ? '收起多余关联' : `展开其余 ${hidden} 个关联`
      more.setAttribute('aria-label', relationsExpanded ? '收起多余关联' : `展开其余 ${hidden} 个关联`)
      more.addEventListener('click', () => {
        relationsExpanded = !relationsExpanded
        if (current) paintRelations(current)
      })
      relations.append(more)
    }
  }

  function crossChip(ref: string, kind: 'issue' | 'pr' = 'issue'): HTMLElement {
    const chip = element('button', 'ghb-drawer-rel-external', ref)
    chip.type = 'button'
    chip.dataset.ref = ref
    const kindLabel = kind === 'pr' ? 'PR' : 'issue'
    chip.title = `${ref}（跨仓库${kindLabel}关联，点击在外部浏览器打开）`
    chip.setAttribute('aria-label', `${ref}（跨仓库${kindLabel}，在外部打开）`)
    chip.addEventListener('click', () => {
      const url = referenceUrl(ref, kind)
      if (url) openExternal(url)
    })
    return chip
  }

  function navigateTo(kind: 'issue' | 'pr', number: number): void {
    if (current && current.kind === kind && current.number === number) return
    if (current) backStack.push({ ...current })
    forwardStack = []
    relationsExpanded = false
    updateNavButtons()
    void load(targetInput(kind, number), false)
  }

  function goBack(): void {
    if (backStack.length === 0 || !current) return
    forwardStack.push({ ...current })
    const previous = backStack.pop() as CurrentItem
    relationsExpanded = false
    updateNavButtons()
    void load(previous, false)
  }

  function goForward(): void {
    if (forwardStack.length === 0 || !current) return
    backStack.push({ ...current })
    const next = forwardStack.pop() as CurrentItem
    relationsExpanded = false
    updateNavButtons()
    void load(next, false)
  }

  const onKeydown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') close()
  }

  function show(): void {
    opened = true
    backdrop.hidden = false
    drawer.hidden = false
    // `openFresh` can run while already open; de-dupe so Esc fires once.
    document.removeEventListener('keydown', onKeydown)
    document.addEventListener('keydown', onKeydown)
  }

  function close(): void {
    if (!opened) return
    opened = false
    current = null
    backStack = []
    forwardStack = []
    relationsExpanded = false
    updateNavButtons()
    relations.replaceChildren()
    relations.hidden = true
    backdrop.hidden = true
    drawer.hidden = true
    document.removeEventListener('keydown', onKeydown)
    layoutObserver?.disconnect()
    layoutObserver = null
  }

  backdrop.addEventListener('click', (event) => {
    if (event.target === backdrop) close()
  })
  backBtn.addEventListener('click', () => goBack())
  forwardBtn.addEventListener('click', () => goForward())
  closeBtn.addEventListener('click', () => close())
  openBtn.addEventListener('click', () => {
    if (current?.url) openExternal(current.url)
  })
  refreshBtn.addEventListener('click', () => {
    if (current) void load(current, true)
  })

  bodyTab.addEventListener('click', () => setTab('body'))
  discussionTab.addEventListener('click', () => setTab('discussion'))
  filesTab.addEventListener('click', () => setTab('files'))

  // Narrow tabs identify their panels for assistive tech and arrow-key travel.
  mainCol.setAttribute('id', 'ghb-drawer-main')
  sideCol.setAttribute('id', 'ghb-drawer-side')
  bodyTab.setAttribute('aria-controls', 'ghb-drawer-main')
  discussionTab.setAttribute('aria-controls', 'ghb-drawer-side')
  filesTab.setAttribute('aria-controls', 'ghb-drawer-main')
  tabs.addEventListener('keydown', (event) => {
    const key = (event as KeyboardEvent).key
    if (key !== 'ArrowLeft' && key !== 'ArrowRight' && key !== 'Home' && key !== 'End') return
    event.preventDefault()
    const order = [bodyTab, discussionTab, filesTab].filter((tabButton) => !tabButton.hidden)
    const active = (document as unknown as { activeElement?: unknown }).activeElement as unknown ?? null
    const at = order.findIndex((tabButton) => tabButton === active)
    const currentTab = at >= 0 ? order[at] : bodyTab
    let next = currentTab
    if (key === 'Home') next = order[0]
    else if (key === 'End') next = order[order.length - 1]
    else {
      const delta = key === 'ArrowRight' ? 1 : -1
      next = order[(order.indexOf(currentTab) + delta + order.length) % order.length]
    }
    if (typeof next.focus === 'function') next.focus()
    if (next === bodyTab) setTab('body')
    else if (next === discussionTab) setTab('discussion')
    else setTab('files')
  })

  function setTab(next: 'body' | 'discussion' | 'files'): void {
    tab = next
    body.dataset.tab = next
    for (const [button, name] of [
      [bodyTab, 'body'],
      [discussionTab, 'discussion'],
      [filesTab, 'files']
    ] as const) {
      button.setAttribute('aria-selected', name === next ? 'true' : 'false')
    }
  }
  setTab('body')

  /** Follows the drawer/container width so resizing flips between workbench and single column. */
  let layoutObserver: ResizeObserver | null = null
  function observeLayout(): void {
    const apply = (): void => {
      if (!drawer.isConnected && backdrop.hidden) return
      const next = currentLayout()
      if (drawer.dataset.layout !== next) drawer.dataset.layout = next
    }
    if (typeof ResizeObserver === 'function' && typeof document !== 'undefined') {
      try {
        layoutObserver = new ResizeObserver(() => apply())
        // The drawer itself tracks the panel width; the body tracks the editor frame.
        layoutObserver.observe(drawer)
        if (surface === 'panel' && drawer.parentElement) {
          layoutObserver.observe(drawer.parentElement)
        } else {
          layoutObserver.observe(document.body)
        }
      } catch {
        layoutObserver = null
        // The test DOM has no real observer; the initial layout still applies.
      }
    }
    apply()
  }
  observeLayout()

  function paintLabels(labels: Label[]): void {
    meta.replaceChildren()
    if (labels.length === 0) {
      meta.append(element('span', 'ghb-drawer-no-labels', '无标签'))
      return
    }
    const wrap = element('span', 'ghb-drawer-labels')
    for (const label of labels.slice(0, 10)) wrap.append(labelChip(label.name, label.color))
    if (labels.length > 10) wrap.append(element('span', 'ghb-label-more', `+${labels.length - 10}`))
    meta.append(wrap)
  }

  function paintStateLine(text: string): HTMLElement {
    return element('p', 'ghb-drawer-state', text)
  }

  function paintBodyMarkdown(container: HTMLElement, markdown: string): void {
    const box = element('div', 'ghb-drawer-section')
    box.append(element('h3', 'ghb-drawer-section-title', '正文'))
    const content = element('div', 'ghb-drawer-md')
    renderMarkdown(content, markdown)
    box.append(content)
    container.append(box)
  }

  function paintIssueTimeline(container: HTMLElement, detail: IssueDetail): void {
    const commentsBox = element('div', 'ghb-drawer-section')
    commentsBox.append(
      element('h3', 'ghb-drawer-section-title', `讨论（${detail.comments.length}）`)
    )
    if (detail.comments.length === 0) {
      commentsBox.append(element('p', 'ghb-drawer-empty', '暂无评论'))
    } else {
      for (const comment of detail.comments) {
        commentsBox.append(commentCard(comment.author, comment.body, comment.createdAt))
      }
    }
    container.append(commentsBox)
  }

  function commentCard(author: string, markdown: string, createdAt: string): HTMLElement {
    const card = element('div', 'ghb-drawer-comment')
    const head = element('div', 'ghb-drawer-comment-head')
    head.append(
      element('span', 'ghb-drawer-comment-author', author),
      element('span', 'ghb-drawer-comment-time', formatTime(createdAt))
    )
    const content = element('div', 'ghb-drawer-md')
    renderMarkdown(content, markdown)
    card.append(head, content)
    return card
  }

  function reviewCard(
    review: { author: string; body: string; createdAt: string; state: string },
    label: string
  ): HTMLElement {
    const card = element('div', 'ghb-drawer-comment ghb-drawer-review-card')
    const head = element('div', 'ghb-drawer-comment-head')
    head.append(
      element('span', 'ghb-drawer-comment-author', review.author),
      element('span', 'ghb-drawer-review-state', label),
      element('span', 'ghb-drawer-comment-time', formatTime(review.createdAt))
    )
    const content = element('div', 'ghb-drawer-md')
    renderMarkdown(content, review.body ? review.body : '（无评审说明）')
    card.append(head, content)
    return card
  }

  function paintMetaLine(text: string): HTMLElement {
    return element('p', 'ghb-drawer-meta-line', text)
  }

  function paintDetail(detail: IssueDetail | PrDetail): void {
    if (detail.kind === 'pr') paintPrDetail(detail)
    else paintIssueDetail(detail)
    if (current) paintRelations(current)
    updateNavButtons()
  }

  function paintIssueDetail(detail: IssueDetail): void {
    current = { kind: 'issue', number: detail.number, title: detail.title, url: detail.url }
    drawer.dataset.kind = 'issue'
    filesTab.hidden = true
    if (tab === 'files') setTab('body')
    title.textContent = `#${detail.number} ${detail.title}`
    drawer.setAttribute('aria-label', `Issue #${detail.number} ${detail.title} 详情`)
    branch.hidden = true
    branch.replaceChildren()
    badges.hidden = true
    badges.replaceChildren()
    paintLabels(detail.labels)

    mainCol.replaceChildren()
    sideCol.replaceChildren()
    mainCol.append(paintStateLine(detail.state === 'closed' ? '已关闭' : '开放中'))
    paintBodyMarkdown(mainCol, detail.body)

    // The side column keeps metadata within reach while the body scrolls.
    if (detail.author) sideCol.append(paintMetaLine(`作者：${detail.author}`))
    paintIssueTimeline(sideCol, detail)
    const item: CurrentItem = { kind: 'issue', number: detail.number, title: detail.title, url: detail.url }
    sideCol.append(
      createCommentBox({
        kind: 'issue',
        number: detail.number,
        getUrl: () => current?.url ?? detail.url,
        addComment,
        openExternal,
        onSuccess: () => {
          cache.delete(keyOf('issue', detail.number))
          if (current) void load(item, true)
        }
      })
    )
  }

  function paintPrDetail(detail: PrDetail): void {
    current = { kind: 'pr', number: detail.number, title: detail.title, url: detail.url }
    drawer.dataset.kind = 'pr'
    filesTab.hidden = false
    title.textContent = `#${detail.number} ${detail.title}`
    drawer.setAttribute('aria-label', `PR #${detail.number} ${detail.title} 详情`)
    branch.hidden = false
    branch.replaceChildren()
    const head = detail.headRef || '（未知分支）'
    const base = detail.baseRef || '（未知分支）'
    branch.textContent = `${head} → ${base}`
    branch.title = `从 ${head} 合入 ${base}`

    badges.hidden = false
    badges.replaceChildren()
    const stateBadge = element('span', 'ghb-drawer-pr-state', prStateText(detail))
    stateBadge.dataset.value = detail.state
    const reviewBadge = element('span', 'ghb-drawer-review', REVIEW_STATE_LABELS[detail.reviewState])
    reviewBadge.dataset.value = detail.reviewState
    reviewBadge.title = 'PR 评审状态'
    badges.append(stateBadge, reviewBadge)

    paintLabels(detail.labels)

    mainCol.replaceChildren()
    sideCol.replaceChildren()
    if (detail.author) mainCol.append(paintMetaLine(`作者：${detail.author}`))
    paintBodyMarkdown(mainCol, detail.body)

    // Left column holds the changed-files Diff section (#44): file list with
    // +additions / -deletions, unified diffs, default-collapsed oversize /
    // binary / lockfiles, inline review comments and 「加载更多」 past 30 files.
    mainCol.append(
      renderPrFilesSection(
        {
          files: detail.files ?? [],
          page: detail.filesPage ?? 1,
          hasMore: detail.filesHasMore ?? false,
          inlineComments: detail.inlineComments ?? [],
          prUrl: detail.url
        },
        {
          fetchMore: (page) => fetchFiles(detail.number, page),
          openExternal
        }
      )
    )

    // Right column stays sticky: the PR 评审 form above the discussion timeline.
    const item: CurrentItem = { kind: 'pr', number: detail.number, title: detail.title, url: detail.url }
    const reviewBox = element('div', 'ghb-drawer-section ghb-drawer-review')
    reviewBox.append(element('h3', 'ghb-drawer-section-title', 'PR 评审'))
    reviewBox.append(
      createReviewPanel({
        number: detail.number,
        author: detail.author,
        viewerLogin: detail.viewerLogin,
        state: detail.state,
        getUrl: () => current?.url ?? detail.url,
        submitReview,
        openExternal,
        onSuccess: (reviewState) => {
          cache.delete(keyOf('pr', detail.number))
          onPrReviewSynced?.(detail.number, reviewState)
          if (current) void load(item, true)
        }
      })
    )
    sideCol.append(reviewBox)

    const timelineBox = element('div', 'ghb-drawer-section')
    timelineBox.append(
      element('h3', 'ghb-drawer-section-title', `讨论（${detail.timeline.length}）`)
    )
    if (detail.timeline.length === 0) {
      timelineBox.append(element('p', 'ghb-drawer-empty', '暂无评论'))
    } else {
      for (const entry of detail.timeline) {
        if (entry.kind === 'review') {
          timelineBox.append(reviewCard(entry, reviewLabelOf(entry.state)))
        } else {
          timelineBox.append(commentCard(entry.author, entry.body, entry.createdAt))
        }
      }
    }
    sideCol.append(timelineBox)
    sideCol.append(
      createCommentBox({
        kind: 'pr',
        number: detail.number,
        getUrl: () => current?.url ?? detail.url,
        addComment,
        openExternal,
        onSuccess: () => {
          cache.delete(keyOf('pr', detail.number))
          if (current) void load(item, true)
        }
      })
    )
  }

  function paintLoading(item: CurrentItem): void {
    title.textContent = `#${item.number} ${item.title}`
    drawer.dataset.kind = item.kind
    branch.hidden = true
    branch.replaceChildren()
    badges.hidden = true
    badges.replaceChildren()
    paintRelations(item)
    updateNavButtons()
    mainCol.replaceChildren(
      element(
        'p',
        'ghb-drawer-loading',
        item.kind === 'pr' ? '正在读取 PR 详情…' : '正在读取 issue 详情…'
      )
    )
    sideCol.replaceChildren()
  }

  function paintError(item: CurrentItem, error: { code: string; message: string }): void {
    title.textContent = `#${item.number} ${item.title}`
    mainCol.replaceChildren()
    sideCol.replaceChildren()
    mainCol.append(
      element('p', 'ghb-drawer-error', `读取详情失败：${writeErrorText(error)}`),
      element('p', 'ghb-drawer-hint', '点右上角「刷新」重试，或「在 GitHub 打开」查看。')
    )
    if (isAuthWriteError(error.code)) {
      mainCol.append(
        element(
          'p',
          'ghb-drawer-hint',
          '排查：确认 token 有该仓库的读取权限（repo scope）；单点登录的仓库需要在 GitHub 上授权该 token。'
        )
      )
    }
  }

  /** Monotonic request id so a slow earlier fetch never paints over a newer open. */
  let loadSeq = 0
  async function load(item: CurrentItem, refresh: boolean): Promise<void> {
    current = item
    const seq = (loadSeq += 1)
    const key = keyOf(item.kind, item.number)
    if (!refresh) {
      const hit = cache.get(key)
      if (hit && hit.kind === item.kind) {
        paintDetail(hit)
        return
      }
    }
    paintLoading(item)
    refreshBtn.disabled = true
    try {
      const result =
        item.kind === 'pr' ? await fetchPr(item.number, refresh) : await fetchIssue(item.number, refresh)
      // A newer open/close won the race; drop this stale render.
      if (seq !== loadSeq) return
      if (result.ok) {
        cache.set(key, result.detail)
        paintDetail(result.detail)
      } else {
        paintError(item, result.error)
      }
    } catch (error) {
      if (seq !== loadSeq) return
      paintError(item, { code: 'unknown', message: error instanceof Error ? error.message : String(error) })
    } finally {
      if (seq === loadSeq) refreshBtn.disabled = false
    }
  }

  function openFresh(item: CurrentItem): void {
    backStack = []
    forwardStack = []
    relationsExpanded = false
    updateNavButtons()
    show()
    void load(item, false)
  }

  function getSnapshot(): DrawerSnapshot {
    if (!opened || !current) return null
    return {
      item: { ...current },
      backStack: backStack.map((entry) => ({ ...entry })),
      forwardStack: forwardStack.map((entry) => ({ ...entry })),
      activeTab: tab,
      graphCollapsed: !relationsExpanded
    }
  }

  function restoreSnapshot(snapshot: DrawerSnapshot): void {
    if (!snapshot) {
      close()
      return
    }
    backStack = snapshot.backStack.map((entry) => ({ ...entry }))
    forwardStack = snapshot.forwardStack.map((entry) => ({ ...entry }))
    relationsExpanded = !snapshot.graphCollapsed
    setTab(snapshot.activeTab)
    updateNavButtons()
    show()
    void load({ ...snapshot.item }, false)
  }

  return {
    element: backdrop,
    cache,
    isOpen: () => opened,
    open: (issue: IssueDetailInput) => {
      openFresh({ kind: 'issue', ...issue })
    },
    openIssue: (issue: IssueDetailInput) => {
      openFresh({ kind: 'issue', ...issue })
    },
    openPr: (pr: PrDetailInput) => {
      openFresh({ kind: 'pr', ...pr })
    },
    close,
    getSnapshot,
    restoreSnapshot
  }
}

function reviewLabelOf(state: string): string {
  if (state === 'APPROVED') return '已通过'
  if (state === 'CHANGES_REQUESTED') return '需修改'
  if (state === 'DISMISSED') return '已驳回'
  if (state === 'PENDING') return '待提交'
  return '评论'
}

/**
 * Test-compatibility wrapper around {@link createDetailDrawer}: narrows the
 * shared Issue/PR drawer back to the Issue-only shape older tests use.
 * New code should call `createDetailDrawer` directly.
 */
export function createIssueDrawer(
  cacheKeyPrefix: () => string,
  deps: DrawerDeps = {},
  options: DrawerOptions = {}
): IssueDrawer {
  const detail = createDetailDrawer(cacheKeyPrefix, deps, options)
  return {
    element: detail.element,
    cache: detail.cache as Map<string, IssueDetail>,
    isOpen: detail.isOpen,
    open: (issue: IssueDetailInput) => detail.openIssue(issue),
    close: detail.close
  }
}

function formatTime(iso: string): string {
  if (!iso) return '未知时间'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '未知时间'
  return date.toLocaleString('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  })
}
