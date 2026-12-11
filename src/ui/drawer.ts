import { element } from './dom.ts'
import type { Label } from '../worker/model.ts'
import type { IssueDetail } from '../worker/detail.ts'
import { labelChip } from './issue-shared.ts'
import { renderMarkdown } from './markdown.ts'

export type IssueDetailInput = {
  number: number
  title: string
  url: string
}

export type DrawerFetchResult =
  | { ok: true; detail: IssueDetail }
  | { ok: false; error: { code: string; message: string } }

export type DrawerDeps = {
  /** Defaults to `orca.plugin.request('board.getIssueDetail', …)`; injected in tests. */
  fetchDetail?: (number: number, refresh: boolean) => Promise<DrawerFetchResult>
  /** Defaults to `orca.shell.openExternal`; injected in tests. */
  openExternal?: (url: string) => void
}

export type IssueDrawer = {
  element: HTMLElement
  open: (issue: IssueDetailInput) => void
  close: () => void
  isOpen: () => boolean
  /** Session-memory cache keyed by repo + kind + number; refresh bypasses it. */
  cache: Map<string, IssueDetail>
}

/**
 * The read-only Issue 详情抽屉 skeleton: header (title, labels, 刷新 /
 * 在 GitHub 打开 / close), safe Markdown body and discussion comments.
 * Github rows open it; local `.scratch/` rows never reach it.
 */
export function createIssueDrawer(cacheKeyPrefix: () => string, deps: DrawerDeps = {}): IssueDrawer {
  const fetchDetail =
    deps.fetchDetail ??
    ((number: number, refresh: boolean) =>
      orca.plugin.request('board.getIssueDetail', {
        number,
        ...(refresh ? { refresh: true } : {})
      }) as Promise<DrawerFetchResult>)
  const openExternal =
    deps.openExternal ??
    ((url: string) => {
      void orca.shell?.openExternal(url)
    })

  const cache = new Map<string, IssueDetail>()
  const keyOf = (number: number): string => `${cacheKeyPrefix()}#issue-${number}`

  const backdrop = element('div', 'ghb-drawer-backdrop')
  backdrop.hidden = true
  const drawer = element('aside', 'ghb-drawer')
  drawer.setAttribute('role', 'dialog')
  drawer.setAttribute('aria-label', 'Issue 详情')
  drawer.hidden = true
  backdrop.append(drawer)

  const header = element('div', 'ghb-drawer-head')
  const title = element('h2', 'ghb-drawer-title', '')
  const meta = element('div', 'ghb-drawer-meta')
  const actions = element('div', 'ghb-drawer-actions')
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
  actions.append(refreshBtn, openBtn, closeBtn)
  header.append(title, meta, actions)
  const body = element('div', 'ghb-drawer-body')
  drawer.append(header, body)

  let current: IssueDetailInput | null = null
  let opened = false

  const onKeydown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') close()
  }

  function show(): void {
    opened = true
    backdrop.hidden = false
    drawer.hidden = false
    document.addEventListener('keydown', onKeydown)
  }

  function close(): void {
    if (!opened) return
    opened = false
    current = null
    backdrop.hidden = true
    drawer.hidden = true
    document.removeEventListener('keydown', onKeydown)
  }

  backdrop.addEventListener('click', (event) => {
    if (event.target === backdrop) close()
  })
  closeBtn.addEventListener('click', () => close())
  openBtn.addEventListener('click', () => {
    if (current?.url) openExternal(current.url)
  })
  refreshBtn.addEventListener('click', () => {
    if (current) void load(current, true)
  })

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

  function paintDetail(detail: IssueDetail): void {
    current = { number: detail.number, title: detail.title, url: detail.url }
    title.textContent = `#${detail.number} ${detail.title}`
    drawer.setAttribute('aria-label', `Issue #${detail.number} ${detail.title} 详情`)
    paintLabels(detail.labels)

    body.replaceChildren()
    const stateLine = element(
      'p',
      'ghb-drawer-state',
      detail.state === 'closed' ? '已关闭' : '开放中'
    )
    body.append(stateLine)

    const bodyBox = element('div', 'ghb-drawer-section')
    bodyBox.append(element('h3', 'ghb-drawer-section-title', '正文'))
    const bodyContent = element('div', 'ghb-drawer-md')
    renderMarkdown(bodyContent, detail.body)
    bodyBox.append(bodyContent)
    body.append(bodyBox)

    const commentsBox = element('div', 'ghb-drawer-section')
    commentsBox.append(
      element('h3', 'ghb-drawer-section-title', `讨论（${detail.comments.length}）`)
    )
    if (detail.comments.length === 0) {
      commentsBox.append(element('p', 'ghb-drawer-empty', '暂无评论'))
    } else {
      for (const comment of detail.comments) {
        const card = element('div', 'ghb-drawer-comment')
        const head = element('div', 'ghb-drawer-comment-head')
        head.append(
          element('span', 'ghb-drawer-comment-author', comment.author),
          element('span', 'ghb-drawer-comment-time', formatTime(comment.createdAt))
        )
        const content = element('div', 'ghb-drawer-md')
        renderMarkdown(content, comment.body)
        card.append(head, content)
        commentsBox.append(card)
      }
    }
    body.append(commentsBox)
  }

  function paintLoading(issue: IssueDetailInput): void {
    title.textContent = `#${issue.number} ${issue.title}`
    body.replaceChildren(element('p', 'ghb-drawer-loading', '正在读取 issue 详情…'))
  }

  function paintError(issue: IssueDetailInput, message: string): void {
    title.textContent = `#${issue.number} ${issue.title}`
    body.replaceChildren()
    body.append(
      element('p', 'ghb-drawer-error', `读取详情失败：${message}`),
      element('p', 'ghb-drawer-hint', '点右上角「刷新」重试，或「在 GitHub 打开」查看。')
    )
  }

  async function load(issue: IssueDetailInput, refresh: boolean): Promise<void> {
    current = issue
    const key = keyOf(issue.number)
    if (!refresh) {
      const hit = cache.get(key)
      if (hit) {
        paintDetail(hit)
        return
      }
    }
    paintLoading(issue)
    refreshBtn.disabled = true
    try {
      const result = await fetchDetail(issue.number, refresh)
      // A newer open/close won the race; drop this stale render.
      if (current?.number !== issue.number) return
      if (result.ok) {
        cache.set(key, result.detail)
        paintDetail(result.detail)
      } else {
        paintError(issue, result.error.message)
      }
    } catch (error) {
      if (current?.number !== issue.number) return
      paintError(issue, error instanceof Error ? error.message : String(error))
    } finally {
      refreshBtn.disabled = false
    }
  }

  return {
    element: backdrop,
    cache,
    isOpen: () => opened,
    open: (issue: IssueDetailInput) => {
      show()
      void load(issue, false)
    },
    close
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
