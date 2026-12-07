import type { BoardModel } from '../worker/model.ts'
import {
  VIEW_ACTIVE_KEY,
  VIEW_FOCUS_KEYS,
  VIEW_ISSUE_LINES_KEY,
  VIEW_ISSUE_PINNED_KEY,
  VIEW_ISSUE_RAIL_KEY,
  VIEW_LAYOUT_KEYS
} from '../storage-keys.ts'
import {
  createIssueFocusState,
  focusBack,
  focusIssue,
  type IssueFocusState
} from './issue-focus.ts'
import { focusPr, initialPrFocus, type PrFocusState } from './pr-focus.ts'

/** The two views the header switches between. */
export type BoardView = 'issue' | 'pr'

/** The Issue view adds the execution-order layout; the PR view keeps two. */
export type IssueLayout = 'tree' | 'focus' | 'order'
export type PrLayout = 'tree' | 'focus'

/** Any layout a view might ask for; each view validates the value it accepts. */
export type BoardLayout = IssueLayout | PrLayout

/** A layout remembered for one view. */
export type StoredLayouts = { issue?: IssueLayout; pr?: PrLayout }

/** The wide-page Issue tree options and the row the relation lines currently pin. */
export type IssueLinesState = {
  issueLines: boolean
  issueRail: boolean
  issuePinned: number | null
}

/**
 * Everything the board needs to decide what to paint: the active view, the layout
 * remembered for each view, the focus / breadcrumb history of both views, and the
 * Issue tree's relation-line / dependency-rail toggles and pinned row.
 */
export type BoardViewState = {
  view: BoardView
  layouts: { issue: IssueLayout; pr: PrLayout }
  issueFocus: IssueFocusState
  prFocus: PrFocusState
} & IssueLinesState

export type ItemRef = { kind: BoardView; number: number }

/** Where a cross-view jump landed; `found: false` means the item was filtered out. */
export type JumpOutcome = {
  state: BoardViewState
  found: boolean
  url: string
}

/** The storage keys each view's layout is remembered under. */
export const VIEW_STORAGE_KEYS: Record<BoardView, string> = VIEW_LAYOUT_KEYS

/** First open defaults: Issue opens as the dependency tree, PR as the focus layout. */
export const DEFAULT_LAYOUTS: { issue: IssueLayout; pr: PrLayout } = {
  issue: 'tree',
  pr: 'focus'
}

/** The storage seam the board passes in, so the state module stays testable. */
export type LayoutStorage = {
  get(key: string): Promise<unknown>
  set(key: string, value: string): Promise<void>
}

/** The wider seam for the active view, pinned focus and the boolean line toggle. */
export type ViewStateStorage = {
  get(key: string): Promise<unknown>
  set(key: string, value: string | number | boolean | null): Promise<void>
}

/** Everything the board restores before its first render. */
export type StoredViewState = {
  view: BoardView | null
  layouts: StoredLayouts
  focus: Record<BoardView, number | null>
} & IssueLinesState

/** Restores the active view, both remembered layouts, pinned focus and the Issue line state. */
export async function loadStoredViewState(
  storage: ViewStateStorage
): Promise<StoredViewState> {
  const [view, layouts, issueFocus, prFocus, issueLines, issueRail, issuePinned] =
    await Promise.all([
      readView(storage),
      loadStoredLayouts(storage),
      readFocus(storage, 'issue'),
      readFocus(storage, 'pr'),
      readBoolean(storage, VIEW_ISSUE_LINES_KEY),
      readBoolean(storage, VIEW_ISSUE_RAIL_KEY),
      readPositiveInteger(storage, VIEW_ISSUE_PINNED_KEY)
    ])
  return {
    view,
    layouts,
    focus: { issue: issueFocus, pr: prFocus },
    issueLines,
    issueRail,
    issuePinned
  }
}

/** Remembers which view was showing, so a reopened board lands where it was. */
export async function saveActiveView(
  storage: ViewStateStorage,
  view: BoardView
): Promise<void> {
  await storage.set(VIEW_ACTIVE_KEY, view)
}

async function readView(storage: ViewStateStorage): Promise<BoardView | null> {
  try {
    const value = await storage.get(VIEW_ACTIVE_KEY)
    return value === 'issue' || value === 'pr' ? value : null
  } catch {
    return null
  }
}

async function readFocus(
  storage: ViewStateStorage,
  view: BoardView
): Promise<number | null> {
  try {
    const value = await storage.get(VIEW_FOCUS_KEYS[view])
    return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : null
  } catch {
    return null
  }
}

async function readBoolean(storage: ViewStateStorage, key: string): Promise<boolean> {
  try {
    return (await storage.get(key)) === true
  } catch {
    return false
  }
}

async function readPositiveInteger(
  storage: ViewStateStorage,
  key: string
): Promise<number | null> {
  try {
    const value = await storage.get(key)
    return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : null
  } catch {
    return null
  }
}

/** Remembers whether the wide Issue tree draws the active row's relation lines. */
export async function saveIssueLines(
  storage: ViewStateStorage,
  on: boolean
): Promise<void> {
  await storage.set(VIEW_ISSUE_LINES_KEY, on)
}

/** Remembers whether the wide Issue tree shows the dependency rail. */
export async function saveIssueRail(
  storage: ViewStateStorage,
  on: boolean
): Promise<void> {
  await storage.set(VIEW_ISSUE_RAIL_KEY, on)
}

/** Remembers the pinned row; `null` clears it so a reopened board has no pin. */
export async function saveIssuePinned(
  storage: ViewStateStorage,
  number: number | null
): Promise<void> {
  await storage.set(VIEW_ISSUE_PINNED_KEY, number)
}

/** Restores remembered layouts; a value invalid for its view falls back to the default. */
export async function loadStoredLayouts(storage: LayoutStorage): Promise<StoredLayouts> {
  const [issue, pr] = await Promise.all([
    readIssueLayout(storage),
    readPrLayout(storage)
  ])
  const stored: StoredLayouts = {}
  if (issue) stored.issue = issue
  if (pr) stored.pr = pr
  return stored
}

/** Remembers one view's layout under its own key, leaving the other view alone. */
export async function saveLayout(
  storage: LayoutStorage,
  view: BoardView,
  layout: BoardLayout
): Promise<void> {
  await storage.set(VIEW_STORAGE_KEYS[view], layout)
}

async function readIssueLayout(storage: LayoutStorage): Promise<IssueLayout | null> {
  try {
    const value = await storage.get(VIEW_STORAGE_KEYS.issue)
    return isIssueLayout(value) ? value : null
  } catch {
    return null
  }
}

async function readPrLayout(storage: LayoutStorage): Promise<PrLayout | null> {
  try {
    const value = await storage.get(VIEW_STORAGE_KEYS.pr)
    return isPrLayout(value) ? value : null
  } catch {
    return null
  }
}

export function isIssueLayout(value: unknown): value is IssueLayout {
  return value === 'tree' || value === 'focus' || value === 'order'
}

export function isPrLayout(value: unknown): value is PrLayout {
  return value === 'tree' || value === 'focus'
}

/** True when the layout belongs to the given view (PR must never accept `order`). */
export function isLayoutFor(view: BoardView, value: unknown): value is BoardLayout {
  return view === 'issue' ? isIssueLayout(value) : isPrLayout(value)
}

/** A state before any model is available; the renderers fill the focus in. */
export function emptyViewState(
  stored: StoredLayouts = {},
  lines: IssueLinesState = { issueLines: false, issueRail: false, issuePinned: null }
): BoardViewState {
  return {
    view: 'issue',
    layouts: {
      issue: stored.issue ?? DEFAULT_LAYOUTS.issue,
      pr: stored.pr ?? DEFAULT_LAYOUTS.pr
    },
    issueFocus: { focus: null, history: [] },
    prFocus: { focus: null, history: [] },
    issueLines: lines.issueLines,
    issueRail: lines.issueRail,
    issuePinned: lines.issuePinned
  }
}

export function initialState(
  model: BoardModel,
  stored: StoredLayouts = {},
  lines?: IssueLinesState
): BoardViewState {
  return {
    ...emptyViewState(stored, lines),
    issueFocus: createIssueFocusState(model),
    prFocus: initialPrFocus(model)
  }
}

export function currentLayout(state: BoardViewState): IssueLayout | PrLayout {
  return state.layouts[state.view]
}

/** Switches the visible view; each view keeps the layout it already remembers. */
export function switchView(state: BoardViewState, view: BoardView): BoardViewState {
  if (state.view === view) return state
  return { ...state, view }
}

/** Changes the layout of the current view only, rejecting a layout it cannot render. */
export function switchLayout(state: BoardViewState, layout: BoardLayout): BoardViewState {
  if (state.view === 'issue') {
    if (!isIssueLayout(layout)) return state
    if (state.layouts.issue === layout) return state
    return { ...state, layouts: { ...state.layouts, issue: layout } }
  }
  if (!isPrLayout(layout)) return state
  if (state.layouts.pr === layout) return state
  return { ...state, layouts: { ...state.layouts, pr: layout } }
}

/** Turns the Issue tree's relation lines on or off; turning them off drops the pin. */
export function setIssueLines(state: BoardViewState, on: boolean): BoardViewState {
  if (state.issueLines === on && (on || state.issuePinned === null)) return state
  return { ...state, issueLines: on, issuePinned: on ? state.issuePinned : null }
}

/** Turns the dependency rail on or off; it is independent of the relation lines. */
export function setIssueRail(state: BoardViewState, on: boolean): BoardViewState {
  if (state.issueRail === on) return state
  return { ...state, issueRail: on }
}

/** Pins one row's relation lines, or clears the pin with `null`. */
export function setIssuePinned(
  state: BoardViewState,
  number: number | null
): BoardViewState {
  if (state.issuePinned === number) return state
  return { ...state, issuePinned: number }
}

/**
 * Moves the focus inside the view that owns the item, appending to that view's
 * breadcrumb trail. Ignores an item the current model does not include.
 */
export function focusItem(
  state: BoardViewState,
  model: BoardModel,
  item: ItemRef
): BoardViewState {
  if (item.kind === 'issue') {
    if (!model.issues.some((issue) => issue.number === item.number)) return state
    const issueFocus = focusIssue(state.issueFocus, model, item.number)
    if (issueFocus === state.issueFocus && state.view === 'issue') return state
    return { ...state, view: 'issue', issueFocus }
  }

  if (!model.prs.some((node) => node.number === item.number)) return state
  if (state.prFocus.focus === item.number && state.view === 'pr') return state
  const prFocus: PrFocusState = {
    focus: state.prFocus.focus,
    history: [...state.prFocus.history]
  }
  focusPr(prFocus, item.number)
  return { ...state, view: 'pr', prFocus }
}

/** Steps back one entry in the current view's breadcrumb trail. */
export function goBack(state: BoardViewState): BoardViewState {
  if (state.view === 'issue') {
    const issueFocus = focusBack(state.issueFocus)
    if (issueFocus === state.issueFocus) return state
    return { ...state, issueFocus }
  }

  if (state.prFocus.history.length <= 1) return state
  const history = state.prFocus.history.slice(0, -1)
  return {
    ...state,
    prFocus: { focus: history[history.length - 1] ?? null, history }
  }
}

/** Jumps to an issue from anywhere, resetting its breadcrumb to the target. */
export function jumpToIssue(
  state: BoardViewState,
  model: BoardModel,
  number: number
): JumpOutcome {
  const target = model.issues.find((issue) => issue.number === number)
  if (!target) {
    return { state, found: false, url: `${model.repo.url}/issues/${number}` }
  }
  return {
    found: true,
    url: target.url,
    state: {
      ...state,
      view: 'issue',
      layouts: { ...state.layouts, issue: 'focus' },
      issueFocus: { focus: number, history: [number] }
    }
  }
}

/** Jumps to a PR from anywhere, resetting its breadcrumb to the target. */
export function jumpToPr(
  state: BoardViewState,
  model: BoardModel,
  number: number
): JumpOutcome {
  const target = model.prs.find((node) => node.number === number)
  if (!target) {
    return { state, found: false, url: `${model.repo.url}/pull/${number}` }
  }
  return {
    found: true,
    url: target.url,
    state: {
      ...state,
      view: 'pr',
      layouts: { ...state.layouts, pr: 'focus' },
      prFocus: { focus: number, history: [number] }
    }
  }
}
