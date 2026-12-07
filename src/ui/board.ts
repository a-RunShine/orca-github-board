import '../protocol.ts'
import type { BoardError, BoardModel, BoardResult, PrNode, PrStatus } from '../worker/model.ts'
import { renderIssueView } from './issues.ts'
import { followTheme, installFrameStyles } from './styles.ts'

export type BoardSurface = 'panel' | 'editor'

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
  header.append(heading, demo, repo)

  const body = el('main', 'ghb-body')
  body.setAttribute('aria-live', 'polite')

  root.append(header, body)
  return { root, repo, demo, body }
}

function showLoading(elements: Elements): void {
  elements.body.replaceChildren(el('p', 'ghb-status', '正在读取工作区…'))
}

const PR_STATUS_LABELS: Record<PrStatus, string> = {
  draft: '草稿',
  open: '开放',
  review: '待评审',
  merged: '已合并',
  closed: '已关闭'
}

function showModel(elements: Elements, model: BoardModel, view: ViewState): void {
  elements.repo.textContent = `${model.repo.owner}/${model.repo.name}`
  elements.repo.title = model.repo.url
  elements.demo.hidden = !model.demo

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
    onToggleClosed: view.onToggleClosed,
    signal: view.issueView.signal
  })

  const children: HTMLElement[] = [counts, issueView]

  if (model.prs.length > 0) {
    children.push(el('h2', 'ghb-section-title', `PR（${model.prs.length}）`))
    const list = el('div', 'ghb-list')
    for (const pr of model.prs) list.append(prRow(pr))
    children.push(list)
  }

  elements.body.replaceChildren(...children)
}

function prRow(pr: PrNode): HTMLElement {
  const row = rowButton(pr.url)
  row.append(
    el('span', 'ghb-row-number', `#${pr.number}`),
    el('span', 'ghb-row-title', pr.title),
    el('span', 'ghb-row-state', PR_STATUS_LABELS[pr.status] ?? pr.status),
    el('span', 'ghb-row-people', peopleText(pr.author ? [pr.author.name ?? pr.author.login] : []))
  )
  return row
}

function rowButton(url: string): HTMLButtonElement {
  const row = el('button', 'ghb-row')
  row.type = 'button'
  row.title = url
  row.addEventListener('click', () => {
    void orca.shell.openExternal(url)
  })
  return row
}

function peopleText(names: string[]): string {
  return names.length > 0 ? names.join('、') : '未分配'
}

function formatTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '未知时间'
  return date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
}

function showError(elements: Elements, error: BoardError): void {
  elements.repo.textContent = '未绑定仓库'
  elements.repo.title = error.message
  elements.demo.hidden = true

  const box = el('div', 'ghb-error')
  box.append(
    el('p', 'ghb-error-title', ERROR_TITLES[error.code] ?? ERROR_TITLES.unknown),
    el('p', 'ghb-error-text', `${ERROR_HINTS[error.code] ?? ERROR_HINTS.unknown}（${error.message}）`)
  )
  elements.body.replaceChildren(box)
}

type ViewState = {
  showClosed: boolean
  issueView: AbortController | null
  onToggleClosed: (includeClosed: boolean) => void
}

/**
 * Mounts the one board both entries render. The surface only changes spacing and
 * which secondary text shows.
 */
export function mountBoard(root: HTMLElement, options: { surface: BoardSurface }): void {
  installFrameStyles()
  followTheme()
  const elements = buildShell(root, options.surface)
  showLoading(elements)

  const view: ViewState = {
    showClosed: false,
    issueView: null,
    onToggleClosed: (includeClosed) => {
      if (includeClosed === view.showClosed) return
      view.showClosed = includeClosed
      void load()
    }
  }

  void init()

  async function init(): Promise<void> {
    view.showClosed = await readShowClosed()
    await load()
  }

  async function readShowClosed(): Promise<boolean> {
    try {
      return (await orca.settings.get('showClosed')) === true
    } catch {
      return false
    }
  }

  async function load(): Promise<void> {
    let result: BoardResult
    try {
      result = await orca.plugin.request('board.get', { includeClosed: view.showClosed })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      view.issueView?.abort()
      view.issueView = null
      showError(elements, { code: 'unknown', message })
      return
    }
    if (result.ok) {
      showModel(elements, result.model, view)
    } else {
      view.issueView?.abort()
      view.issueView = null
      showError(elements, result.error)
    }
  }
}
