import '../protocol.ts'
import type { BoardError, BoardModel, BoardResult } from '../worker/model.ts'
import { renderIssueView } from './issues.ts'
import { renderPrView } from './prs.ts'
import { followTheme, installFrameStyles } from './styles.ts'

export type BoardSurface = 'panel' | 'editor'

/** While the page is visible the board refreshes itself this often. */
const SILENT_REFRESH_MS = 5 * 60 * 1000

const ERROR_TITLES: Record<BoardError['code'], string> = {
  no_workspace: '没有打开的工作区',
  no_remote: '工作区没有 git remote',
  not_github_remote: '当前工作区不是 GitHub 仓库',
  no_token: '还没有 GitHub token',
  token_forbidden: 'GitHub token 权限不足',
  rate_limited: 'GitHub 请求被限流',
  network: '连不上 GitHub',
  repo_not_found: '找不到这个仓库',
  empty_repo: '仓库里没有内容',
  unknown: '读取仓库失败'
}

const ERROR_HINTS: Record<BoardError['code'], string> = {
  no_workspace: '先在 Orca 里打开一个工作区，再打开看板。',
  no_remote: '给当前工作区添加一个指向 github.com 的 remote，或在设置里填写仓库覆盖。',
  not_github_remote: '把 remote 指向 github.com，或在设置里填写仓库覆盖。',
  no_token: '在设置里填写 GitHub Token，或允许插件读取本机 gh 的 token。',
  token_forbidden: '换一个至少有 repo 读权限的 token。',
  rate_limited: '等限流窗口过去后再试。',
  network: '检查网络后重试。',
  repo_not_found: '确认仓库名和 token 能看到这个仓库。',
  empty_repo: '这个仓库还没有 issue 或 PR。',
  unknown: '稍后重试；如果一直失败，看看 orca plugin logs。'
}

type Elements = {
  root: HTMLElement
  repo: HTMLElement
  demo: HTMLElement
  refresh: HTMLButtonElement
  showClosed: HTMLInputElement
  body: HTMLElement
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

function buildShell(root: HTMLElement, surface: BoardSurface): Elements {
  root.replaceChildren()
  root.classList.add('ghb-root')
  root.dataset.surface = surface
  root.style.color = 'var(--orca-foreground, #1f2328)'

  const header = el('header', 'ghb-header')
  const heading = el('div', 'ghb-heading')
  heading.append(
    el('h1', 'ghb-title', 'GitHub 关系看板'),
    el('p', 'ghb-subtitle', 'issue 与 PR 的显式关系')
  )
  const demo = el('span', 'ghb-badge', '示例数据')
  demo.hidden = true
  const repo = el('span', 'ghb-repo', '读取中…')
  repo.title = '当前工作区仓库'

  const toggleLabel = el('label', 'ghb-toggle')
  const showClosed = el('input', 'ghb-toggle-input')
  showClosed.type = 'checkbox'
  toggleLabel.append(showClosed, el('span', '', '显示已关闭'))

  const refresh = el('button', 'ghb-refresh', '刷新')
  refresh.type = 'button'
  refresh.setAttribute('aria-label', '刷新')

  header.append(heading, demo, repo, toggleLabel, refresh)

  const body = el('main', 'ghb-body')
  body.setAttribute('aria-live', 'polite')

  root.append(header, body)
  return { root, repo, demo, refresh, showClosed, body }
}

function showLoading(elements: Elements): void {
  elements.body.replaceChildren(el('p', 'ghb-status', '正在读取工作区…'))
}

function showModel(
  elements: Elements,
  model: BoardModel,
  surface: BoardSurface,
  view: ViewState,
  onRetry: () => void
): void {
  elements.repo.textContent = `${model.repo.owner}/${model.repo.name}`
  elements.repo.title = model.repo.url
  elements.demo.hidden = !model.demo

  const children: HTMLElement[] = []
  if (model.stale) children.push(staleBanner(model, onRetry))

  const counts = el(
    'p',
    'ghb-counts',
    `开放 issue ${model.counts.openIssues} · 开放 PR ${model.counts.openPrs} · 刷新于 ${formatTime(model.fetchedAt)}`
  )

  view.issueView?.abort()
  view.issueView = new AbortController()
  const issueView = renderIssueView(model, {
    surface: elements.root.dataset.surface === 'panel' ? 'panel' : 'editor',
    showClosed: view.showClosed,
    signal: view.issueView.signal
  })

  children.push(counts, issueView)
  children.push(el('h2', 'ghb-section-title', `PR（${model.prs.length}）`))
  children.push(renderPrView(model, { surface }))

  elements.body.replaceChildren(...children)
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

function formatWait(ms: number): string {
  const seconds = Math.max(0, Math.ceil(ms / 1000))
  return seconds < 60 ? `${seconds} 秒` : `${Math.ceil(seconds / 60)} 分钟`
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

function showError(elements: Elements, error: BoardError, onRetry: () => void): void {
  elements.repo.textContent = '未绑定仓库'
  elements.repo.title = error.message
  elements.demo.hidden = true

  const box = el('div', 'ghb-error')
  box.append(
    el('p', 'ghb-error-title', ERROR_TITLES[error.code] ?? ERROR_TITLES.unknown),
    el('p', 'ghb-error-text', `${ERROR_HINTS[error.code] ?? ERROR_HINTS.unknown}（${error.message}）`)
  )
  if (error.code === 'rate_limited' && error.retryAfterMs !== undefined) {
    box.append(el('p', 'ghb-error-wait', `大约 ${formatWait(error.retryAfterMs)}后可以重试。`))
  }

  const retry = el('button', 'ghb-retry', '重试')
  retry.type = 'button'
  retry.addEventListener('click', onRetry)
  box.append(retry)

  elements.body.replaceChildren(box)
}

type ViewState = {
  showClosed: boolean
  issueView: AbortController | null
}

/**
 * Mounts the one board both entries render. The frame lives as long as the panel or editor tab,
 * so the refresh timer and visibility listener do not need an explicit teardown.
 */
export function mountBoard(root: HTMLElement, options: { surface: BoardSurface }): void {
  installFrameStyles()
  followTheme()
  const elements = buildShell(root, options.surface)
  showLoading(elements)

  const view: ViewState = { showClosed: false, issueView: null }
  let current: BoardModel | null = null
  let busy = false
  let timer: ReturnType<typeof setInterval> | null = null

  const retry = (): void => {
    void load({ refresh: true })
  }

  elements.refresh.addEventListener('click', retry)
  elements.showClosed.addEventListener('change', () => {
    view.showClosed = elements.showClosed.checked
    void load()
  })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') startTimer()
    else stopTimer()
  })

  void start()

  async function start(): Promise<void> {
    try {
      view.showClosed = (await orca.settings.get('showClosed')) === true
    } catch {
      view.showClosed = false
    }
    elements.showClosed.checked = view.showClosed
    startTimer()
    await load({ refresh: true })
  }

  function startTimer(): void {
    stopTimer()
    timer = setInterval(() => {
      if (document.visibilityState === 'visible') void load({ refresh: true })
    }, SILENT_REFRESH_MS)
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

  async function load(request: { refresh?: boolean } = {}): Promise<void> {
    if (busy) return
    setBusy(true)

    let result: BoardResult
    try {
      result = await orca.plugin.request('board.get', {
        includeClosed: view.showClosed,
        refresh: request.refresh === true
      })
    } catch (error) {
      const failure: BoardError = {
        code: 'unknown',
        message: error instanceof Error ? error.message : String(error)
      }
      if (current) {
        current = markStale(current, failure)
        showModel(elements, current, options.surface, view, retry)
      } else {
        view.issueView?.abort()
        view.issueView = null
        showError(elements, failure, retry)
      }
      return
    } finally {
      setBusy(false)
    }

    if (result.ok) {
      current = result.model
      showModel(elements, result.model, options.surface, view, retry)
    } else if (current) {
      // A failed refresh never drops what is already on screen; it only marks it stale.
      current = markStale(current, result.error)
      showModel(elements, current, options.surface, view, retry)
    } else {
      view.issueView?.abort()
      view.issueView = null
      showError(elements, result.error, retry)
    }
  }
}
