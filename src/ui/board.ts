import '../protocol.ts'
import type { BoardError, BoardModel, BoardResult } from '../worker/model.ts'
import { renderErrorState } from './errors.ts'
import { renderIssueView } from './issues.ts'
import { createPrViewState, renderPrView, type PrViewState } from './prs.ts'
import { followTheme, installFrameStyles } from './styles.ts'

export type BoardSurface = 'panel' | 'editor'

type Elements = {
  root: HTMLElement
  repo: HTMLElement
  demo: HTMLElement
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

  header.append(heading, demo, repo, toggleLabel)

  const body = el('main', 'ghb-body')
  body.setAttribute('aria-live', 'polite')

  root.append(header, body)
  return { root, repo, demo, showClosed, body }
}

function showLoading(elements: Elements): void {
  elements.body.replaceChildren(el('p', 'ghb-status', '正在读取工作区…'))
}

function showModel(
  elements: Elements,
  model: BoardModel,
  surface: BoardSurface,
  view: ViewState
): void {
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
    signal: view.issueView.signal
  })

  const children: HTMLElement[] = [counts, issueView]

  children.push(el('h2', 'ghb-section-title', `PR（${model.prs.length}）`))
  const prHost = el('div', 'ghb-pr-host')
  children.push(prHost)

  view.prView ??= createPrViewState(model)

  const paintPr = (): void => {
    prHost.replaceChildren(
      renderPrView(model, {
        surface,
        state: view.prView ?? createPrViewState(model),
        onChange: paintPr
      })
    )
  }

  elements.body.replaceChildren(...children)
  paintPr()
}

function formatTime(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '未知时间'
  return date.toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
}

function showError(elements: Elements, error: BoardError, reload: () => void): void {
  if (error.code !== 'empty_repo') {
    elements.repo.textContent = '未绑定仓库'
    elements.repo.title = error.message
  }
  elements.demo.hidden = true
  renderErrorState(elements.body, error, { reload })
}

type ViewState = {
  showClosed: boolean
  issueView: AbortController | null
  prView: PrViewState | null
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

  const view: ViewState = { showClosed: false, issueView: null, prView: null }

  void start()

  elements.showClosed.addEventListener('change', () => {
    view.showClosed = elements.showClosed.checked
    void load()
  })

  async function start(): Promise<void> {
    try {
      view.showClosed = (await orca.settings.get('showClosed')) === true
    } catch {
      view.showClosed = false
    }
    elements.showClosed.checked = view.showClosed
    await load()
  }

  /** Retries after someone saves a token or picks a repo; force a fresh fetch. */
  function reload(): void {
    void load(true)
  }

  async function load(refresh = false): Promise<void> {
    let result: BoardResult
    try {
      result = await orca.plugin.request('board.get', {
        includeClosed: view.showClosed,
        refresh
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      view.issueView?.abort()
      view.issueView = null
      showError(elements, { code: 'unknown', message }, reload)
      return
    }
    if (result.ok) {
      showModel(elements, result.model, options.surface, view)
    } else {
      view.issueView?.abort()
      view.issueView = null
      showError(elements, result.error, reload)
    }
  }
}
