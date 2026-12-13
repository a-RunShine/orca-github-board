import type { BoardModel, FocusNeighborhood } from '../worker/model.ts'
import type { ClosedRange } from './workspace-session.ts'

/**
 * 看板顶部轻量筛选（#50）：关键词/编号快搜 + 已关闭范围。
 *
 * 纯本地过滤：只筛已经加载到 `BoardModel` 里的 issue 与 PR，
 * 不触发任何 GitHub 请求。开放条目永远可见；已关闭条目按
 * `ClosedRange` 以 `updatedAt` 为 recency 依据筛（模型里没有
 * 单独的 closedAt 字段，更新时间即最近一次关闭/合并/评论时间）。
 */

export type BoardFilterOptions = {
  searchQuery: string
  closedRange: ClosedRange
  /** 测试注入的“现在”；默认 `Date.now()`。 */
  nowMs?: number
}

export const CLOSED_RANGE_OPTIONS: {
  value: ClosedRange
  text: string
  short: string
  title: string
}[] = [
  { value: 'open', text: '仅开放', short: '仅开', title: '仅显示开放项（隐藏已关闭）' },
  { value: '3d', text: '近 3 天已关闭', short: '3天', title: '显示开放项及近 3 天内已关闭项' },
  { value: '7d', text: '近 7 天已关闭', short: '7天', title: '显示开放项及近 7 天内已关闭项' },
  { value: '30d', text: '近 30 天已关闭', short: '30天', title: '显示开放项及近 30 天内已关闭项' },
  { value: 'all', text: '全部已关闭', short: '全', title: '显示开放项及全部已关闭项' }
]

const DAY_MS = 24 * 60 * 60 * 1000
const CLOSED_WINDOW_MS: Record<'3d' | '7d' | '30d', number> = {
  '3d': 3 * DAY_MS,
  '7d': 7 * DAY_MS,
  '30d': 30 * DAY_MS
}

/** 任一包含已关闭项的范围都需要 worker 拉取已关闭数据（`includeClosed: true`）。 */
export function closedRangeNeedsFetch(range: ClosedRange): boolean {
  return range !== 'open'
}

export function normalizeSearchQuery(query: string): string {
  return query.trim()
}

type SearchableItem = {
  number: number
  title: string
  displayId?: string
}

/**
 * 编号匹配（`#39` / `39` / 本地 `#01`）或标题关键字（大小写不敏感）。
 * 纯数字按编号精确匹配（`01` 与 1 视为同一编号）；其他一律按子串匹配。
 */
export function matchesBoardSearch(item: SearchableItem, query: string): boolean {
  const normalized = normalizeSearchQuery(query)
  if (normalized === '') return true

  const displayId = item.displayId ?? `#${item.number}`
  const displayLower = displayId.toLowerCase()

  const stripped = normalized.startsWith('#') ? normalized.slice(1).trim() : normalized
  if (/^\d+$/.test(stripped)) {
    if (Number(stripped) === item.number) return true
    const bare = displayLower.startsWith('#') ? displayLower.slice(1) : displayLower
    return bare === stripped.toLowerCase()
  }

  const lowered = normalized.toLowerCase()
  return (
    item.title.toLowerCase().includes(lowered) ||
    displayLower.includes(lowered) ||
    String(item.number).includes(lowered)
  )
}

/**
 * 已关闭条目是否落在当前范围里。开放条目永远可见；时间戳解析失败的
 * 已关闭条目宁可留下（避免静默丢数据），`all` 全留，`open` 全藏。
 */
export function isClosedItemVisible(
  state: 'open' | 'closed' | 'merged',
  updatedAt: string,
  range: ClosedRange,
  nowMs: number
): boolean {
  if (state === 'open') return true
  if (range === 'open') return false
  if (range === 'all') return true
  const time = Date.parse(updatedAt)
  if (Number.isNaN(time)) return true
  return time >= nowMs - CLOSED_WINDOW_MS[range]
}

/** 当前是否有生效的本地筛选（用于决定是否显示“无匹配”提示）。 */
export function isBoardFilterActive(options: Pick<BoardFilterOptions, 'searchQuery' | 'closedRange'>): boolean {
  return normalizeSearchQuery(options.searchQuery) !== '' || options.closedRange !== 'open'
}

/** 筛选结果为空时的提示文案；调用方只在“筛前有、筛后无”时展示。 */
export function boardFilterEmptyText(
  options: Pick<BoardFilterOptions, 'searchQuery' | 'closedRange'>
): { title: string; text: string } {
  const query = normalizeSearchQuery(options.searchQuery)
  const rangeText = CLOSED_RANGE_OPTIONS.find((opt) => opt.value === options.closedRange)?.text ?? ''
  if (query !== '' && options.closedRange !== 'open') {
    return {
      title: '没有匹配的条目',
      text: `「${query}」在「${rangeText}」范围内没有匹配；换个关键词或放宽范围试试。`
    }
  }
  if (query !== '') {
    return {
      title: '没有匹配的条目',
      text: `「${query}」没有匹配；换个关键词或编号试试。`
    }
  }
  return {
    title: '该范围内没有已关闭条目',
    text: `「${rangeText}」内没有已关闭条目；放宽范围试试。`
  }
}

/**
 * 先筛 issue 与 PR，再把分组、波次、边与聚焦邻域裁到可见编号。
 * 无任何筛选时同样走一遍（顺手把已关闭项按 `open` 范围藏起），
 * 调用方只管渲染返回的模型。
 */
export function applyBoardFilters(model: BoardModel, options: BoardFilterOptions): BoardModel {
  const query = normalizeSearchQuery(options.searchQuery)
  const range = options.closedRange
  const nowMs = options.nowMs ?? Date.now()

  const issues = model.issues.filter(
    (issue) => matchesBoardSearch(issue, query) && isClosedItemVisible(issue.state, issue.updatedAt, range, nowMs)
  )
  const prs = model.prs.filter(
    (pr) => matchesBoardSearch(pr, query) && isClosedItemVisible(pr.state, pr.updatedAt, range, nowMs)
  )
  const visibleIssues = new Set(issues.map((issue) => issue.number))
  const visiblePrs = new Set(prs.map((pr) => pr.number))

  const issueGroups = model.issueGroups
    .map((group) => ({
      ...group,
      issueNumbers: group.issueNumbers.filter((number) => visibleIssues.has(number))
    }))
    .filter((group) => group.issueNumbers.length > 0)

  const issueWaveGroups = model.issueWaveGroups
    ?.map((group) => ({
      ...group,
      waves: group.waves
        .map((wave) => ({
          ...wave,
          issueNumbers: wave.issueNumbers.filter((number) => visibleIssues.has(number))
        }))
        .filter((wave) => wave.issueNumbers.length > 0)
    }))
    .filter((group) => group.waves.length > 0)

  const prGroups = model.prGroups
    .map((group) => ({
      ...group,
      prNumbers: group.prNumbers.filter((number) => visiblePrs.has(number))
    }))
    .filter((group) => group.prNumbers.length > 0)

  // issue 边只连 issue，PR 边只连 PR；按各自的可见集合保留。
  const edges = model.edges.filter(
    (edge) =>
      (visibleIssues.has(edge.from) && visibleIssues.has(edge.to)) ||
      (visiblePrs.has(edge.from) && visiblePrs.has(edge.to))
  )

  const issueFocus: Record<string, FocusNeighborhood> = {}
  for (const [key, neighborhood] of Object.entries(model.issueFocus)) {
    if (!visibleIssues.has(neighborhood.focus)) continue
    issueFocus[key] = {
      focus: neighborhood.focus,
      upstream: neighborhood.upstream.filter((number) => visibleIssues.has(number)),
      downstream: neighborhood.downstream.filter((number) => visibleIssues.has(number)),
      // 尾部是会关闭它的 PR，按 PR 可见性裁。
      tail: neighborhood.tail.filter((number) => visiblePrs.has(number))
    }
  }

  const prFocus: Record<string, FocusNeighborhood> = {}
  for (const [key, neighborhood] of Object.entries(model.prFocus)) {
    if (!visiblePrs.has(neighborhood.focus)) continue
    prFocus[key] = {
      focus: neighborhood.focus,
      upstream: neighborhood.upstream.filter((number) => visiblePrs.has(number)),
      downstream: neighborhood.downstream.filter((number) => visiblePrs.has(number)),
      // 尾部是它关闭的 issue，按 issue 可见性裁。
      tail: neighborhood.tail.filter((number) => visibleIssues.has(number))
    }
  }

  return {
    ...model,
    issues,
    prs,
    issueGroups,
    ...(issueWaveGroups ? { issueWaveGroups } : {}),
    prGroups,
    edges,
    issueFocus,
    prFocus
  }
}
