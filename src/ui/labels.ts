import type {
  BoardModel,
  IssueWorkState,
  PrNode,
  PrStatus
} from '../worker/model.ts'

/** The four derived issue work states, in one place for every surface. */
export const ISSUE_WORK_STATE_LABELS: Record<IssueWorkState, string> = {
  todo: '待办',
  in_progress: '进行中',
  in_review: '待评审',
  closed: '已关闭'
}

/** GitHub's own pull request states, not anything the board invents. */
export const PR_STATUS_LABELS: Record<PrStatus, string> = {
  draft: '草稿',
  open: '开放',
  review: '待评审',
  merged: '已合并',
  closed: '已关闭'
}

export const REVIEW_STATE_LABELS: Record<PrNode['reviewState'], string> = {
  none: '未评审',
  pending: '等待评审',
  approved: '已通过',
  changes_requested: '需修改'
}

/** Short duration for banners: "42 秒" or "3 分钟". */
export function formatWait(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1000))
  return seconds < 60 ? `${seconds} 秒` : `${Math.ceil(seconds / 60)} 分钟`
}

/** The fuller rate-limit sentence: "约 1 分 30 秒后才能再次请求。" */
export function waitTextOf(retryAfterMs: number | undefined): string {
  if (!retryAfterMs || retryAfterMs <= 0) {
    return 'GitHub 没有给出恢复时间，请稍后再试。'
  }
  const seconds = Math.ceil(retryAfterMs / 1000)
  const minutes = Math.floor(seconds / 60)
  const rest = seconds % 60
  if (minutes > 0) {
    return `约 ${minutes} 分 ${rest} 秒后才能再次请求。`
  }
  return `约 ${rest} 秒后才能再次请求。`
}

/** The issue list's empty copy, aware of closed items that the counts say exist. */
export function issueEmptyText(
  model: Pick<BoardModel, 'counts'>,
  showClosed: boolean
): { title: string; text: string } {
  const hidden = model.counts.hiddenIssues
  if (hidden > 0) {
    return {
      title: '没有打开的 issue',
      text: `有 ${hidden} 个已关闭的 issue 被隐藏；打开「显示已关闭」可以查看。`
    }
  }
  return showClosed
    ? { title: '这个仓库还没有 issue', text: '这个仓库目前没有 issue。' }
    : {
        title: '还没有 open issue',
        text: '已关闭的 issue 默认隐藏；打开上面的「显示已关闭」可以查看。'
      }
}

/** The PR list's empty copy, the same hidden-aware wording as the issue view. */
export function prEmptyText(model: Pick<BoardModel, 'counts'>): { title: string; text: string } {
  const hidden = model.counts.hiddenPrs
  if (hidden > 0) {
    return {
      title: '没有打开的 PR',
      text: `有 ${hidden} 个已关闭或已合并的 PR 被隐藏，打开顶部的「显示已关闭」查看。`
    }
  }
  return { title: '还没有 PR', text: '这个仓库目前没有 pull request。' }
}
