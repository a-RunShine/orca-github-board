import { element } from './dom.ts'
import { renderMarkdown } from './markdown.ts'
import type { PrFileChange, PrInlineComment } from '../worker/detail.ts'

export type { PrFileChange, PrInlineComment }

/** Files whose changed lines exceed this collapse behind 「展开」 by default. */
export const PR_FILE_COLLAPSE_LINES = 300

const LOCKFILE_NAMES = new Set([
  'package-lock.json',
  'yarn.lock',
  'pnpm-lock.yaml',
  'bun.lock',
  'bun.lockb',
  'cargo.lock',
  'poetry.lock',
  'pipfile.lock',
  'composer.lock',
  'gemfile.lock',
  'go.sum',
  'package.resolved',
  'pubspec.lock'
])

/** True for generated lockfiles (by exact name or `*.lock` / `*.lockb` suffix). */
export function isLockfileName(filename: string): boolean {
  const base = filename.split('/').pop()?.toLowerCase() ?? ''
  if (!base) return false
  if (LOCKFILE_NAMES.has(base)) return true
  return base.endsWith('.lock') || base.endsWith('.lockb')
}

export function changedLinesOf(file: Pick<PrFileChange, 'additions' | 'deletions'>): number {
  return file.additions + file.deletions
}

export type FileCollapseReason = 'oversize' | 'binary' | 'lockfile' | null

/** Why a file starts collapsed; null means it renders open. */
export function collapseReasonOf(file: PrFileChange): FileCollapseReason {
  if (file.patch === null) return 'binary'
  if (isLockfileName(file.filename)) return 'lockfile'
  if (changedLinesOf(file) > PR_FILE_COLLAPSE_LINES) return 'oversize'
  return null
}

export function collapseHintOf(file: PrFileChange, reason: FileCollapseReason): string {
  if (reason === 'binary') return '二进制文件或超大文件，不显示 Diff'
  if (reason === 'lockfile') return '锁文件默认折叠'
  return `该文件改动 ${changedLinesOf(file)} 行，默认折叠`
}

export type DiffLineKind = 'hunk' | 'context' | 'add' | 'del' | 'noeol'

export type DiffLine = {
  kind: DiffLineKind
  oldNo: number | null
  newNo: number | null
  text: string
}

const HUNK_HEAD = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@(.*)$/

/** Parses a unified patch into hunk headers and numbered lines for rendering. */
export function parsePatch(patch: string): DiffLine[] {
  const out: DiffLine[] = []
  let oldNo = 0
  let newNo = 0
  for (const raw of patch.split('\n')) {
    const hunk = HUNK_HEAD.exec(raw)
    if (hunk) {
      oldNo = Number(hunk[1])
      newNo = Number(hunk[2])
      out.push({ kind: 'hunk', oldNo: null, newNo: null, text: raw })
      continue
    }
    if (raw.startsWith('--- ') || raw.startsWith('+++ ')) continue
    if (raw.startsWith('\\')) {
      out.push({ kind: 'noeol', oldNo: null, newNo: null, text: raw })
      continue
    }
    const marker = raw.charAt(0)
    if (marker === '+') {
      out.push({ kind: 'add', oldNo: null, newNo: newNo, text: raw.slice(1) })
      newNo += 1
    } else if (marker === '-') {
      out.push({ kind: 'del', oldNo: oldNo, newNo: null, text: raw.slice(1) })
      oldNo += 1
    } else if (marker === ' ') {
      out.push({ kind: 'context', oldNo: oldNo, newNo: newNo, text: raw.slice(1) })
      oldNo += 1
      newNo += 1
    } else if (raw === '') {
      out.push({ kind: 'context', oldNo: oldNo, newNo: newNo, text: '' })
      oldNo += 1
      newNo += 1
    } else {
      out.push({ kind: 'context', oldNo: null, newNo: null, text: raw })
    }
  }
  return out
}

function statusText(status: string): string {
  if (status === 'added') return '新增'
  if (status === 'removed') return '删除'
  if (status === 'renamed') return '重命名'
  if (status === 'copied') return '复制'
  return '修改'
}

export type PrFilesData = {
  files: PrFileChange[]
  page: number
  hasMore: boolean
  inlineComments: PrInlineComment[]
  /** Link target for 「在 GitHub 查看完整 Diff」. */
  prUrl: string
}

export type PrFilesPageResult =
  | { ok: true; files: PrFileChange[]; hasMore: boolean }
  | { ok: false; error: { message: string } }

export type PrFilesDeps = {
  /** Loads the next files page; defaults to `orca.plugin.request('board.getPrFiles', …)`. */
  fetchMore?: (page: number) => Promise<PrFilesPageResult>
  /** Defaults to `orca.shell.openExternal`; injected in tests. */
  openExternal?: (url: string) => void
}

/**
 * The PR drawer's 改动文件 section: file list with +additions / -deletions,
 * a unified Diff with line numbers per file, default-collapsed oversize /
 * binary / lockfiles with 「展开」, existing 行内评审评论 filed under their
 * file with filename + line badges, and 「加载更多」 past 30 files.
 */
export function renderPrFilesSection(data: PrFilesData, deps: PrFilesDeps = {}): HTMLElement {
  const section = element('div', 'ghb-drawer-section ghb-drawer-files')
  const title = element('h3', 'ghb-drawer-section-title', '')
  section.append(title)

  const list = element('div', 'ghb-files-list')
  section.append(list)

  const commentsByPath = new Map<string, PrInlineComment[]>()
  for (const comment of data.inlineComments) {
    const group = commentsByPath.get(comment.path) ?? []
    group.push(comment)
    commentsByPath.set(comment.path, group)
  }

  let loaded = data.files.length
  let page = data.page
  let hasMore = data.hasMore

  const paintTitle = (): void => {
    title.textContent = hasMore
      ? `改动文件（已加载 ${loaded} 个，还有更多）`
      : `改动文件（${loaded}）`
  }

  const openExternal =
    deps.openExternal ??
    ((url: string) => {
      void orca.shell?.openExternal(url)
    })
  const fetchMore =
    deps.fetchMore ??
    ((next: number) =>
      orca.plugin.request('board.getPrFiles', { page: next }) as Promise<PrFilesPageResult>)

  const filesUrl = data.prUrl.endsWith('/files') ? data.prUrl : `${data.prUrl}/files`

  function appendFile(file: PrFileChange): void {
    const reason = collapseReasonOf(file)
    const card = element('div', 'ghb-file')
    card.dataset.filename = file.filename
    card.dataset.collapsed = reason === null ? 'false' : 'true'

    const head = element('div', 'ghb-file-head')
    const name = element('span', 'ghb-file-name', file.filename)
    name.title = file.filename
    const status = element('span', 'ghb-file-status', statusText(file.status))
    status.dataset.status = file.status
    const stats = element('span', 'ghb-file-stats', `+${file.additions} / -${file.deletions}`)
    stats.title = `新增 ${file.additions} 行，删除 ${file.deletions} 行`
    head.append(name, status, stats)

    if (reason !== null) {
      const hint = element('span', 'ghb-file-hint', collapseHintOf(file, reason))
      head.append(hint)
      const toggle = element('button', 'ghb-file-toggle', '展开')
      toggle.type = 'button'
      toggle.addEventListener('click', () => {
        const collapsed = card.dataset.collapsed !== 'false'
        card.dataset.collapsed = collapsed ? 'false' : 'true'
        toggle.textContent = collapsed ? '收起' : '展开'
      })
      head.append(toggle)
      const external = element('button', 'ghb-file-external', '在 GitHub 查看完整 Diff')
      external.type = 'button'
      external.addEventListener('click', () => openExternal(filesUrl))
      head.append(external)
    }
    card.append(head)

    const diffBox = element('div', 'ghb-file-diff')
    if (file.patch !== null) {
      for (const line of parsePatch(file.patch)) {
        diffBox.append(renderDiffLine(line))
      }
    } else {
      diffBox.append(
        element('p', 'ghb-drawer-empty', '二进制文件或超大文件，这里不显示 Diff。')
      )
    }
    card.append(diffBox)

    const inline = commentsByPath.get(file.filename) ?? []
    if (inline.length > 0) {
      const box = element('div', 'ghb-file-comments')
      box.append(element('h4', 'ghb-file-comments-title', `行内评审评论（${inline.length}）`))
      for (const comment of inline) {
        box.append(renderInlineComment(file.filename, comment, openExternal))
      }
      card.append(box)
    }
    list.append(card)
  }

  for (const file of data.files) appendFile(file)

  const moreWrap = element('div', 'ghb-files-more-wrap')
  const renderMore = (): void => {
    moreWrap.replaceChildren()
    if (!hasMore) return
    const more = element('button', 'ghb-files-more', '加载更多')
    more.type = 'button'
    more.addEventListener('click', () => {
      more.disabled = true
      more.textContent = '加载中…'
      void fetchMore(page + 1).then((result) => {
        if (!result.ok) {
          more.disabled = false
          more.textContent = '加载更多'
          more.title = result.error.message
          return
        }
        page += 1
        loaded += result.files.length
        for (const file of result.files) appendFile(file)
        hasMore = result.hasMore
        paintTitle()
        renderMore()
      })
    })
    moreWrap.append(more)
  }

  paintTitle()
  if (data.files.length === 0 && !hasMore) {
    list.append(element('p', 'ghb-drawer-empty', '这个 PR 没有改动文件。'))
  }
  section.append(moreWrap)
  renderMore()
  return section
}

function renderDiffLine(line: DiffLine): HTMLElement {
  if (line.kind === 'hunk') {
    const hunk = element('div', 'ghb-diff-line ghb-diff-hunk', line.text)
    hunk.dataset.kind = 'hunk'
    return hunk
  }
  if (line.kind === 'noeol') {
    const marker = element('div', 'ghb-diff-line ghb-diff-noeol', line.text)
    marker.dataset.kind = 'noeol'
    return marker
  }
  const row = element('div', `ghb-diff-line ghb-diff-${line.kind}`)
  row.dataset.kind = line.kind
  const oldNo = element('span', 'ghb-diff-no ghb-diff-old', line.oldNo === null ? '' : String(line.oldNo))
  const newNo = element('span', 'ghb-diff-no ghb-diff-new', line.newNo === null ? '' : String(line.newNo))
  const text = element('span', 'ghb-diff-text', line.text === '' ? ' ' : line.text)
  row.append(oldNo, newNo, text)
  return row
}

/** One existing 行内评审评论 with its filename + line badge. */
export function renderInlineComment(
  filename: string,
  comment: PrInlineComment,
  openExternal?: (url: string) => void
): HTMLElement {
  const card = element('div', 'ghb-inline-comment')
  const head = element('div', 'ghb-inline-comment-head')
  const badge = element(
    'span',
    'ghb-inline-badge',
    `${filename}#L${comment.line ?? comment.originalLine ?? '?'}`
  )
  badge.title = `${comment.path} 第 ${comment.line ?? comment.originalLine ?? '?'} 行`
  head.append(badge)
  head.append(element('span', 'ghb-drawer-comment-author', comment.author))
  const time = element('span', 'ghb-drawer-comment-time', formatTime(comment.createdAt))
  head.append(time)
  card.append(head)
  const content = element('div', 'ghb-drawer-md')
  renderMarkdown(content, comment.body)
  card.append(content)
  if (comment.url) {
    const link = element('button', 'ghb-inline-open', '在 GitHub 打开这条评论')
    link.type = 'button'
    link.addEventListener('click', () => {
      if (openExternal) openExternal(comment.url)
      else void orca.shell?.openExternal(comment.url)
    })
    card.append(link)
  }
  return card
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
