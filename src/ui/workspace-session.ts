/**
 * 按工作区隔离的看板会话状态（内存态，不落盘）。
 *
 * Spec #47/#48：右侧栏面板跟随工作区切换时，上一个工作区的抽屉、
 * 搜索词、已关闭范围与分组折叠状态不能漏到新工作区；切回来要还原。
 * 搜索词与折叠分组的完整 UI 在 #49/#50 落地，这里先把字段与存取准备好。
 */

export type ClosedRange = 'open' | '3d' | '7d' | '30d' | 'all'

export type DrawerSnapshotItem = {
  kind: 'issue' | 'pr'
  number: number
  title: string
  url: string
}

/**
 * 详情抽屉的一次快照。`activeTab` 与 `graphCollapsed` 为 #51 预留：
 * 当前抽屉只有 正文/讨论/改动文件 三个 tab 与关系条的展开状态，
 * 这里直接记录它们，#51 的局部关系图复用同一字段。
 */
export type DrawerSnapshot = {
  item: DrawerSnapshotItem
  backStack: DrawerSnapshotItem[]
  forwardStack: DrawerSnapshotItem[]
  activeTab: 'body' | 'discussion' | 'files'
  graphCollapsed: boolean
} | null

export type WorkspaceSessionState = {
  drawerSnapshot: DrawerSnapshot
  searchQuery: string
  closedRange: ClosedRange
  collapsedGroups: Set<string>
}

export function emptyWorkspaceSessionState(): WorkspaceSessionState {
  return {
    drawerSnapshot: null,
    searchQuery: '',
    closedRange: 'open',
    collapsedGroups: new Set<string>()
  }
}

function cloneDrawerSnapshot(snapshot: DrawerSnapshot): DrawerSnapshot {
  if (!snapshot) return null
  return {
    item: { ...snapshot.item },
    backStack: snapshot.backStack.map((entry) => ({ ...entry })),
    forwardStack: snapshot.forwardStack.map((entry) => ({ ...entry })),
    activeTab: snapshot.activeTab,
    graphCollapsed: snapshot.graphCollapsed
  }
}

export function cloneWorkspaceSessionState(state: WorkspaceSessionState): WorkspaceSessionState {
  return {
    drawerSnapshot: cloneDrawerSnapshot(state.drawerSnapshot),
    searchQuery: state.searchQuery,
    closedRange: state.closedRange,
    collapsedGroups: new Set(state.collapsedGroups)
  }
}

/** `showClosed` 开关与四段已关闭范围的兼容映射：开 = 全部已关闭。 */
export function closedRangeFromShowClosed(showClosed: boolean): ClosedRange {
  return showClosed ? 'all' : 'open'
}

/** 四段范围回到布尔开关：只有 `open` 算关闭。 */
export function showClosedFromClosedRange(range: ClosedRange): boolean {
  return range !== 'open'
}

/**
 * 工作区 ID 到会话状态的内存映射。`null`/空 ID 共用 `__default__` 桶；
 * 未见过的工作区返回全新的默认状态（调用方拿到的是克隆，改了不污染存量）。
 */
export class WorkspaceSessionStore {
  private states = new Map<string, WorkspaceSessionState>()

  static keyOf(workspaceId: string | null | undefined): string {
    const trimmed = (workspaceId ?? '').trim()
    return trimmed === '' ? '__default__' : trimmed
  }

  get(workspaceId: string | null | undefined): WorkspaceSessionState {
    const key = WorkspaceSessionStore.keyOf(workspaceId)
    const stored = this.states.get(key)
    return stored ? cloneWorkspaceSessionState(stored) : emptyWorkspaceSessionState()
  }

  set(workspaceId: string | null | undefined, state: WorkspaceSessionState): void {
    this.states.set(WorkspaceSessionStore.keyOf(workspaceId), cloneWorkspaceSessionState(state))
  }

  /** 暂存：把调用方手里的当前状态写回离开的工作区。 */
  save(workspaceId: string | null | undefined, state: WorkspaceSessionState): void {
    this.set(workspaceId, state)
  }

  /** 恢复：读出目标工作区的状态（没有则给默认）。 */
  restore(workspaceId: string | null | undefined): WorkspaceSessionState {
    return this.get(workspaceId)
  }

  /** 数据源或仓库覆盖变化导致抽屉历史失效：只清该工作区的抽屉快照。 */
  clearDrawer(workspaceId: string | null | undefined): void {
    const current = this.get(workspaceId)
    current.drawerSnapshot = null
    this.set(workspaceId, current)
  }

  has(workspaceId: string | null | undefined): boolean {
    return this.states.has(WorkspaceSessionStore.keyOf(workspaceId))
  }
}

export function createWorkspaceSessionStore(): WorkspaceSessionStore {
  return new WorkspaceSessionStore()
}
