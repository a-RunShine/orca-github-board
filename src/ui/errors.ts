import type { BoardError } from '../worker/model.ts'

/** What the person can do about a failure, in the order the UI renders the controls. */
export type ErrorActionKind = 'wait' | 'token-input' | 'allow-gh' | 'repo-picker' | 'retry'

export type ErrorDescription = {
  title: string
  detail: string
  actions: ErrorActionKind[]
  /** Only for rate limiting: how long until GitHub accepts requests again. */
  waitText?: string
  /** True when this is a legitimate empty repository rather than a failure. */
  empty?: boolean
}

/**
 * The single mapping from a stable worker error code to what the person sees and
 * can do next. Kept pure so the mapping is tested without a DOM.
 */
export function describeError(error: BoardError): ErrorDescription {
  switch (error.code) {
    case 'no_workspace':
      return {
        title: '没有打开的工作区',
        detail: '选择一个 GitHub 仓库，或先在 Orca 里打开一个工作区。',
        actions: ['repo-picker', 'retry']
      }
    case 'no_remote':
      return {
        title: '工作区没有 git remote',
        detail: '从下面选择一个仓库，或在设置里填写仓库覆盖（owner/name）。',
        actions: ['repo-picker', 'retry']
      }
    case 'not_github_remote':
      return {
        title: '当前工作区不是 GitHub 仓库',
        detail: '选择下面一个 GitHub 仓库，或在设置里填写仓库覆盖（owner/name）。',
        actions: ['repo-picker', 'retry']
      }
    case 'repo_not_found':
      return {
        title: '找不到这个仓库',
        detail: '确认 owner/name 拼写正确，并且这个 token 能看到它。也可以换一个仓库。',
        actions: ['repo-picker', 'retry']
      }
    case 'no_token':
      return {
        title: '还没有 GitHub token',
        detail: '粘贴一个 token，或允许插件执行 gh auth token 读取本机的 token。',
        actions: ['token-input', 'allow-gh', 'retry']
      }
    case 'token_forbidden':
      return {
        title: 'GitHub token 权限不足',
        detail:
          '读私有仓库需要 repo scope；读组织级 issue 类型需要 read:org。换一个权限足够的 token 后重试。',
        actions: ['token-input', 'retry']
      }
    case 'rate_limited':
      return {
        title: 'GitHub 请求被限流',
        detail: 'GitHub 暂时拒绝请求，等限流窗口过去后重试。',
        actions: ['wait', 'retry'],
        waitText: waitTextOf(error.retryAfterMs)
      }
    case 'network':
      return {
        title: '连不上 GitHub',
        detail: '检查网络或代理设置后重试。',
        actions: ['retry']
      }
    case 'empty_repo':
      return {
        title: '仓库里还没有内容',
        detail: '这个仓库目前没有 issue 或 PR。',
        actions: ['retry'],
        empty: true
      }
    case 'unknown':
    default:
      return {
        title: '读取仓库失败',
        detail: '稍后重试；如果一直失败，看看 Orca 的插件日志。',
        actions: ['retry']
      }
  }
}

/** "约 1 分 30 秒后才能再次请求。" — used by the rate-limited state. */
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

export type ErrorStateActions = {
  /** Re-runs board.get with a forced refresh. */
  reload: () => void
}

/**
 * Renders the actionable state for one error: the explanation plus only the
 * controls that can fix it (repo picker, token input, gh consent, wait, retry).
 */
export function renderErrorState(
  container: HTMLElement,
  error: BoardError,
  actions: ErrorStateActions
): void {
  const described = describeError(error)

  if (described.empty) {
    const box = el('div', 'ghb-placeholder')
    box.append(
      el('div', 'ghb-mark', '#'),
      el('h2', 'ghb-empty-title', described.title),
      el('p', 'ghb-empty-text', described.detail),
      actionButton('重试', actions.reload)
    )
    container.replaceChildren(box)
    return
  }

  const box = el('div', 'ghb-error')
  box.append(
    el('p', 'ghb-error-title', described.title),
    el('p', 'ghb-error-text', `${described.detail}（${error.message}）`)
  )

  const controls = el('div', 'ghb-error-actions')

  if (described.actions.includes('wait') && described.waitText) {
    controls.append(el('p', 'ghb-error-wait', described.waitText))
  }
  if (described.actions.includes('token-input')) {
    controls.append(tokenForm(actions.reload))
  }
  if (described.actions.includes('allow-gh')) {
    controls.append(allowGhControl(actions.reload))
  }
  if (described.actions.includes('repo-picker')) {
    controls.append(repoPicker(actions.reload))
  }
  controls.append(actionButton('重试', actions.reload))

  box.append(controls)
  container.replaceChildren(box)
}

function tokenForm(reload: () => void): HTMLElement {
  const form = el('div', 'ghb-token-form')

  const input = el('input', 'ghb-input')
  input.type = 'password'
  input.placeholder = '粘贴 GitHub token'
  input.autocomplete = 'off'
  input.spellcheck = false

  const hint = el('p', 'ghb-field-hint', 'token 只保存在 Orca 的加密 secrets 里，不会写进日志或文件。')

  const save = actionButton('保存 token 并重试', () => {
    void submit()
  })

  async function submit(): Promise<void> {
    const value = input.value.trim()
    if (!value) {
      hint.textContent = '先粘贴一个 token。'
      return
    }
    save.disabled = true
    try {
      await orca.secrets.set('githubToken', value)
      input.value = ''
      hint.textContent = 'token 已保存，正在重试…'
      reload()
    } catch (error) {
      save.disabled = false
      hint.textContent = `保存失败：${messageOf(error)}`
    }
  }

  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      void submit()
    }
  })

  form.append(input, save, hint)
  return form
}

function allowGhControl(reload: () => void): HTMLElement {
  const wrap = el('div', 'ghb-allow-gh')
  const note = el(
    'p',
    'ghb-field-hint',
    '点下面的按钮会执行 gh auth token，把本机 gh 的 token 当作 GitHub token 使用。只有你点了才会开启。'
  )

  const allow = actionButton('读取本机 gh 的 token', () => {
    void allowGh()
  })

  async function allowGh(): Promise<void> {
    allow.disabled = true
    try {
      await orca.settings.set('allowGhToken', true)
      note.textContent = '已允许，正在读取并重试…'
      reload()
    } catch (error) {
      allow.disabled = false
      note.textContent = `开启失败：${messageOf(error)}`
    }
  }

  wrap.append(allow, note)
  return wrap
}

function repoPicker(reload: () => void): HTMLElement {
  const wrap = el('div', 'ghb-repo-picker')

  const select = el('select', 'ghb-select')
  const loading = el('option', '', '正在读取工作区…')
  loading.value = ''
  select.append(loading)

  const manual = el('input', 'ghb-input')
  manual.type = 'text'
  manual.placeholder = '手动输入 owner/name'
  manual.autocomplete = 'off'
  manual.spellcheck = false

  const apply = actionButton('使用手动输入的仓库', () => {
    void choose(manual.value)
  })

  const hint = el('p', 'ghb-field-hint', '')

  async function choose(value: string): Promise<void> {
    const repo = value.trim()
    if (!/^[^/\s]+\/[^/\s]+$/.test(repo)) {
      hint.textContent = '仓库格式应为 owner/name。'
      return
    }
    apply.disabled = true
    select.disabled = true
    try {
      await orca.plugin.request('board.setRepoOverride', { repo })
      hint.textContent = `已切换到 ${repo}，正在读取…`
      reload()
    } catch (error) {
      apply.disabled = false
      select.disabled = false
      hint.textContent = `保存仓库失败：${messageOf(error)}`
    }
  }

  select.addEventListener('change', () => {
    if (select.value) void choose(select.value)
  })

  manual.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      void choose(manual.value)
    }
  })

  void (async () => {
    try {
      const result = await orca.plugin.request('board.listRepos')
      const placeholder = el('option', '', '选择工作区里的 GitHub 仓库…')
      placeholder.value = ''
      const options: HTMLOptionElement[] = [placeholder]
      for (const repo of result.repos) {
        const option = el('option', '', `${repo.owner}/${repo.name} · ${repo.displayName}`)
        option.value = `${repo.owner}/${repo.name}`
        options.push(option)
      }
      select.replaceChildren(...options)
      if (result.repos.length === 0) {
        hint.textContent = '没有找到带 GitHub remote 的工作区，可以手动输入 owner/name。'
      }
    } catch {
      select.replaceChildren()
      const option = el('option', '', '读取工作区列表失败，请手动输入')
      option.value = ''
      select.append(option)
      select.disabled = true
      hint.textContent = '读取工作区列表失败，可以手动输入 owner/name。'
    }
  })()

  wrap.append(select, manual, apply, hint)
  return wrap
}

function actionButton(label: string, onClick: () => void): HTMLButtonElement {
  const button = el('button', 'ghb-action', label)
  button.type = 'button'
  button.addEventListener('click', onClick)
  return button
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

function messageOf(error: unknown): string {
  if (error instanceof Error) return error.message
  return String(error)
}
