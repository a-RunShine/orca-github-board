import { element } from './dom.ts'

export type MutationError = { code: string; message: string }

export type AddCommentFn = (
  kind: 'issue' | 'pr',
  number: number,
  body: string
) => Promise<{ ok: true } | { ok: false; error: MutationError }>

export type SubmittedBadgeState = 'approved' | 'changes_requested' | 'commented'

export type SubmitReviewFn = (
  number: number,
  event: 'APPROVE' | 'REQUEST_CHANGES' | 'COMMENT',
  body: string
) => Promise<{ ok: true; reviewState: SubmittedBadgeState } | { ok: false; error: MutationError }>

/** True for 401/403-style failures where the draft must survive and a hint is shown. */
export function isAuthWriteError(code: string): boolean {
  return code === 'no_token' || code === 'token_forbidden'
}

/** Permission troubleshooting copy for auth write failures; the raw message otherwise. */
export function writeErrorText(error: MutationError): string {
  if (error.code === 'no_token') {
    return '没有可用的写入凭证：在设置里填写 GitHub token，或允许读取本机 gh 的 token 后重试。草稿已保留。'
  }
  if (error.code === 'token_forbidden') {
    return 'GitHub 拒绝了写入（403）：token 可能只有只读权限，或单点登录的仓库尚未授权。草稿已保留，排查后重试。'
  }
  return error.message
}

/**
 * Why Approve / Request Changes are unavailable, or null when all verdicts apply:
 * the viewer is the PR author, or the PR is already merged/closed.
 */
export function reviewBlockReason(
  author: string | null | undefined,
  viewerLogin: string | null | undefined,
  state: 'open' | 'closed' | 'merged'
): string | null {
  const viewer = typeof viewerLogin === 'string' ? viewerLogin.trim().toLowerCase() : ''
  const owner = typeof author === 'string' ? author.trim().toLowerCase() : ''
  if (viewer && owner && viewer === owner) {
    return '这是你自己提的 PR，GitHub 不允许评审自己的 PR，只能留言。'
  }
  if (state === 'merged') {
    return 'PR 已合并，只能留言，不能再批准或要求修改。'
  }
  if (state === 'closed') {
    return 'PR 已关闭，只能留言，不能再批准或要求修改。'
  }
  return null
}

function mutationErrorBox(): HTMLElement {
  const box = element('div', 'ghb-mutation-error')
  box.hidden = true
  box.setAttribute('role', 'alert')
  return box
}

/** Fills the banner in place (never touches the draft inputs) and adds an open-in-GitHub shortcut. */
function showMutationError(
  box: HTMLElement,
  error: MutationError,
  open: { url: string; openExternal: (url: string) => void }
): void {
  box.replaceChildren()
  box.hidden = false
  box.append(element('p', 'ghb-mutation-error-text', writeErrorText(error)))
  if (isAuthWriteError(error.code)) {
    box.append(
      element(
        'p',
        'ghb-mutation-error-hint',
        '排查：确认 token 有该仓库的写入权限（repo scope）；单点登录的仓库需要在 GitHub 上授权该 token。'
      )
    )
  }
  const openBtn = element('button', 'ghb-mutation-open', '在 GitHub 打开')
  openBtn.type = 'button'
  openBtn.addEventListener('click', () => open.openExternal(open.url))
  box.append(openBtn)
}

function hideMutationError(box: HTMLElement): void {
  box.replaceChildren()
  box.hidden = true
}

export type CommentBoxOptions = {
  kind: 'issue' | 'pr'
  number: number
  getUrl: () => string
  addComment: AddCommentFn
  openExternal: (url: string) => void
  onSuccess: () => void
}

/**
 * The comment composer both drawers share. Success clears the box and asks the
 * drawer to refetch; any failure leaves the draft text exactly as typed.
 */
export function createCommentBox(options: CommentBoxOptions): HTMLElement {
  const box = element('div', 'ghb-drawer-section ghb-comment-box')
  box.append(element('h3', 'ghb-drawer-section-title', '发表评论'))
  const input = element('textarea', 'ghb-comment-input')
  input.placeholder = '写下你的评论…'
  input.setAttribute('aria-label', '发表评论')
  const error = mutationErrorBox()
  const row = element('div', 'ghb-comment-actions')
  const submit = element('button', 'ghb-comment-submit', '发送评论')
  submit.type = 'button'
  row.append(submit)
  box.append(input, error, row)

  let busy = false
  submit.addEventListener('click', () => {
    if (busy) return
    if (!input.value.trim()) {
      showMutationError(
        error,
        { code: 'empty', message: '先写点内容再发送。' },
        { url: options.getUrl(), openExternal: options.openExternal }
      )
      return
    }
    busy = true
    submit.disabled = true
    submit.textContent = '发送中…'
    void options.addComment(options.kind, options.number, input.value).then((result) => {
      busy = false
      submit.disabled = false
      submit.textContent = '发送评论'
      if (result.ok) {
        input.value = ''
        hideMutationError(error)
        options.onSuccess()
        return
      }
      showMutationError(error, result.error, {
        url: options.getUrl(),
        openExternal: options.openExternal
      })
    })
  })
  return box
}

export type ReviewPanelOptions = {
  number: number
  author: string | null | undefined
  viewerLogin?: string | null | undefined
  state: 'open' | 'closed' | 'merged'
  getUrl: () => string
  submitReview: SubmitReviewFn
  openExternal: (url: string) => void
  onSuccess: (reviewState: SubmittedBadgeState) => void
}

const REVIEW_OPTIONS: { value: 'APPROVE' | 'REQUEST_CHANGES' | 'COMMENT'; text: string }[] = [
  { value: 'APPROVE', text: 'Approve' },
  { value: 'REQUEST_CHANGES', text: 'Request Changes' },
  { value: 'COMMENT', text: 'Comment' }
]

/**
 * The PR 评审 panel: verdict radios + summary + submit. When the viewer is the
 * author or the PR is merged/closed, Approve and Request Changes are disabled
 * with a short reason while Comment stays available.
 */
export function createReviewPanel(options: ReviewPanelOptions): HTMLElement {
  const form = element('div', 'ghb-review-form')
  const reason = reviewBlockReason(options.author, options.viewerLogin, options.state)
  const blocked = reason !== null

  const radiosBox = element('div', 'ghb-review-options')
  radiosBox.setAttribute('role', 'radiogroup')
  radiosBox.setAttribute('aria-label', '评审结论')
  let verdict: 'APPROVE' | 'REQUEST_CHANGES' | 'COMMENT' = 'COMMENT'
  for (const choice of REVIEW_OPTIONS) {
    const label = element('label', 'ghb-review-choice')
    const radio = element('input', 'ghb-review-option')
    radio.type = 'radio'
    radio.name = `ghb-review-${options.number}`
    radio.value = choice.value
    const disabled = blocked && choice.value !== 'COMMENT'
    radio.disabled = disabled
    if (disabled) label.classList.add('ghb-review-choice-disabled')
    if (choice.value === 'COMMENT') radio.checked = true
    radio.addEventListener('change', () => {
      if (radio.checked) verdict = choice.value
    })
    label.append(radio, element('span', '', choice.text))
    if (disabled) {
      label.title = reason ?? ''
    }
    radiosBox.append(label)
  }
  form.append(radiosBox)
  if (blocked) {
    form.append(element('p', 'ghb-review-blocked', reason ?? ''))
  }

  const summary = element('textarea', 'ghb-review-body')
  summary.placeholder = '写下评审总评…'
  summary.setAttribute('aria-label', '评审总评')
  const error = mutationErrorBox()
  const submit = element('button', 'ghb-review-submit', '提交评审')
  submit.type = 'button'
  form.append(summary, error, submit)

  let busy = false
  submit.addEventListener('click', () => {
    if (busy) return
    if (verdict !== 'APPROVE' && !summary.value.trim()) {
      showMutationError(
        error,
        { code: 'empty', message: '请先写评审总评：要求修改与留言需要附带说明。' },
        { url: options.getUrl(), openExternal: options.openExternal }
      )
      return
    }
    busy = true
    submit.disabled = true
    submit.textContent = '提交中…'
    void options.submitReview(options.number, verdict, summary.value).then((result) => {
      busy = false
      submit.disabled = false
      submit.textContent = '提交评审'
      if (result.ok) {
        summary.value = ''
        hideMutationError(error)
        options.onSuccess(result.reviewState)
        return
      }
      showMutationError(error, result.error, {
        url: options.getUrl(),
        openExternal: options.openExternal
      })
    })
  })
  return form
}
