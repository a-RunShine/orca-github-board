import '../protocol.ts'
import type { BoardError, BoardModel, BoardResult, IssueNode, IssueWorkState } from '../worker/model.ts'
import { renderErrorState } from './errors.ts'
import { renderPrView } from './prs.ts'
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

const ISSUE_STATE_LABELS: Record<IssueWorkState, string> = {
  todo: '待办',
  in_progress: '进行中',
  in_review: '待评审',
  closed: '已关闭'
}

function showModel(elements: Elements, model: BoardModel, surface: BoardSurface): void {
  elements.repo.textContent = `${model.repo.owner}/${model.repo.name}`
  elements.repo.title = model.repo.url
  elements.demo.hidden = !model.demo

  if (model.issues.length === 0 && model.prs.length === 0) {
    const box = el('div', 'ghb-placeholder')
    box.append(
      el('div', 'ghb-mark', '#'),
      el('h2', 'ghb-empty-title', model.empty ? '还没有 open issue 或 PR' : '没有可显示的项'),
      el(
        'p',
        'ghb-empty-text',
        model.empty
          ? '这个仓库目前没有打开的 issue 或 PR。'
          : '打开「显示已关闭」后才能看到已关闭的项。'
      )
    )
    elements.body.replaceChildren(box)
    return
  }

  const counts = el(
    'p',
    'ghb-counts',
    `开放 issue ${model.counts.openIssues} · 开放 PR ${model.counts.openPrs} · 刷新于 ${formatTime(model.fetchedAt)}`
  )
  const children: HTMLElement[] = [counts]

  if (model.issues.length > 0) {
    children.push(el('h2', 'ghb-section-title', `Issue（${model.issues.length}）`))
    const list = el('div', 'ghb-list')
    for (const issue of model.issues) list.append(issueRow(issue))
    children.push(list)
  }

  children.push(el('h2', 'ghb-section-title', `PR（${model.prs.length}）`))
  children.push(renderPrView(model, { surface }))

  elements.body.replaceChildren(...children)
}

function issueRow(issue: IssueNode): HTMLElement {
  const row = rowButton(issue.url)
  row.append(
    el('span', 'ghb-row-number', `#${issue.number}`),
    el('span', 'ghb-row-title', issue.title),
    el('span', 'ghb-row-state', ISSUE_STATE_LABELS[issue.workState] ?? issue.workState),
    el('span', 'ghb-row-people', peopleText(issue.assignees.map((person) => person.name ?? person.login)))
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

function showError(elements: Elements, error: BoardError, reload: () => void): void {
  if (error.code !== 'empty_repo') {
    elements.repo.textContent = '未绑定仓库'
    elements.repo.title = error.message
  }
  elements.demo.hidden = true
  renderErrorState(elements.body, error, { reload })
}

/**
 * Mounts the one placeholder board both entries render. Real GitHub data replaces the
 * placeholder body later; the surface only changes spacing and which secondary text shows.
 */
export function mountBoard(root: HTMLElement, options: { surface: BoardSurface }): void {
  installFrameStyles()
  followTheme()
  const elements = buildShell(root, options.surface)
  let includeClosed = false
  showLoading(elements)

  void start()

  async function start(): Promise<void> {
    try {
      includeClosed = (await orca.settings.get('showClosed')) === true
    } catch {
      includeClosed = false
    }
    elements.showClosed.checked = includeClosed
    await load()
  }

  elements.showClosed.addEventListener('change', () => {
    includeClosed = elements.showClosed.checked
    void load()
  })

  /** Retries after someone saves a token or picks a repo; force a fresh fetch. */
  function reload(): void {
    void load(true)
  }

  async function load(refresh = false): Promise<void> {
    let result: BoardResult
    try {
      result = await orca.plugin.request('board.get', { includeClosed, refresh })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      showError(elements, { code: 'unknown', message }, reload)
      return
    }
    if (result.ok) {
      showModel(elements, result.model, options.surface)
    } else {
      showError(elements, result.error, reload)
    }
  }
}
