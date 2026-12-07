import '../protocol.ts'
import type { BoardError, BoardModel, BoardResult } from '../worker/model.ts'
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

function showPlaceholder(elements: Elements, model: BoardModel): void {
  elements.repo.textContent = `${model.repo.owner}/${model.repo.name}`
  elements.repo.title = model.repo.url
  elements.demo.hidden = !model.demo

  const box = el('div', 'ghb-placeholder')
  box.append(
    el('div', 'ghb-mark', '#'),
    el('h2', 'ghb-empty-title', '看板骨架已就绪'),
    el(
      'p',
      'ghb-empty-text',
      '还没有读取 GitHub 数据。issue、PR 和它们之间的关系会显示在这里。'
    )
  )
  elements.body.replaceChildren(box)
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

/**
 * Mounts the one placeholder board both entries render. Real GitHub data replaces the
 * placeholder body later; the surface only changes spacing and which secondary text shows.
 */
export function mountBoard(root: HTMLElement, options: { surface: BoardSurface }): void {
  installFrameStyles()
  followTheme()
  const elements = buildShell(root, options.surface)
  showLoading(elements)

  void load()

  async function load(): Promise<void> {
    let result: BoardResult
    try {
      result = await orca.plugin.request('board.get', {})
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      showError(elements, { code: 'unknown', message })
      return
    }
    if (result.ok) {
      showPlaceholder(elements, result.model)
    } else {
      showError(elements, result.error)
    }
  }
}
