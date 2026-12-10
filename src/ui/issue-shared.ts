import '../protocol.ts'
import type { BoardModel, IssueNode } from '../worker/model.ts'
import { element } from './dom.ts'

/** Below this width the Issue layouts hide secondary row metadata. */
export const NARROW_WIDTH = 480

/** The Issue tree's wide-page threshold; lines, the rail and the gutter are wide-only. */
const WIDE_WIDTH = 900

/**
 * The one wide-page measurement: the board's toggles and the tree's gutter both
 * read the frame width, so they flip at the same 900px boundary.
 */
export function isWidePage(): boolean {
  return typeof document !== 'undefined' && document.body.clientWidth >= WIDE_WIDTH
}

/**
 * Runs `measure` at most once per animation frame and re-runs it when the frame
 * width changes. Observing `document.body` avoids feeding a layout this code
 * mutates back into its own observation.
 */
export function watchBodyWidth(measure: () => void, signal?: AbortSignal): void {
  let scheduled = false
  const run = (): void => {
    if (scheduled) return
    scheduled = true
    const fire = (): void => {
      scheduled = false
      measure()
    }
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(fire)
    else queueMicrotask(fire)
  }

  if (typeof ResizeObserver === 'function') {
    const observer = new ResizeObserver(run)
    observer.observe(document.body)
    signal?.addEventListener('abort', () => observer.disconnect())
  }
  run()
}

/** Calls the worker to open a workspace-relative file in the Orca editor. */
export function openBoardFile(path: string, workspaceId?: string): void {
  if (!path) return
  void orca.panels?.request('board.openFile', workspaceId ? { path, workspaceId } : { path })
}

/** Opens a local issue file in Orca, or falls back to opening the GitHub URL. */
export function openIssueTarget(
  issue: Pick<IssueNode, 'localPath' | 'url'>,
  workspaceId?: string
): void {
  if (issue.localPath) {
    openBoardFile(issue.localPath, workspaceId)
    return
  }
  if (issue.url) {
    void orca.shell?.openExternal(issue.url)
  }
}

/** Display badge for an issue: `#NN` in local mode or `#N` on GitHub. */
export function issueDisplayId(issue: Pick<IssueNode, 'number' | 'displayId'>): string {
  return issue.displayId ?? `#${issue.number}`
}

/** Tooltip for an issue row: workspace-relative path in local mode, URL otherwise. */
export function issueTooltip(issue: Pick<IssueNode, 'localPath' | 'url'>): string {
  return issue.localPath || issue.url
}

/** Empty-state copy for a local feature directory with no visible issues. */
export function localGroupEmptyText(hiddenCount?: number): string {
  return hiddenCount && hiddenCount > 0
    ? `该目录下有 ${hiddenCount} 个已关闭的 issue 被隐藏；打开「显示已关闭」可以查看。`
    : '暂无本地议题'
}

/** Renders the feature directory's `spec.md` / `map.md` quick-open button when present. */
export function groupDocButton(
  docPath?: string,
  docLabel?: string,
  workspaceId?: string
): HTMLButtonElement | null {
  if (!docPath || !docLabel) return null
  const button = element('button', 'ghb-group-doc-btn', `打开 ${docLabel}`)
  button.type = 'button'
  button.title = docPath
  button.setAttribute('aria-label', `打开 ${docLabel}（${docPath}）`)
  button.addEventListener('click', (event) => {
    event.stopPropagation()
    openBoardFile(docPath, workspaceId)
  })
  button.addEventListener('keydown', (event) => {
    event.stopPropagation()
  })
  return button
}

/** Builds a map from internal issue number to its feature directory title for disambiguation. */
export function groupTitleByIssue(model: Pick<BoardModel, 'issueGroups'>): Map<number, string> {
  const map = new Map<number, string>()
  for (const group of model.issueGroups) {
    for (const number of group.issueNumbers) {
      if (!map.has(number)) map.set(number, group.title)
    }
  }
  return map
}

/** `owner/repo#N` → the issue URL in that repository. A malformed ref does nothing. */
export function openReference(reference: string): void {
  const hash = reference.lastIndexOf('#')
  if (hash <= 0) return
  const repo = reference.slice(0, hash)
  const number = reference.slice(hash + 1)
  if (!/^\d+$/.test(number)) return
  void orca.shell?.openExternal(`https://github.com/${repo}/issues/${number}`)
}

/**
 * One GitHub label: a colour dot plus its name. The name carries the full text
 * as a tooltip and is ellipsised by `.ghb-label-name` when space runs out.
 */
export function labelChip(name: string, color: string): HTMLElement {
  const chip = element('span', 'ghb-label')
  chip.title = name
  const dot = element('i', 'ghb-label-dot')
  dot.style.background = /^[0-9a-f]{6}$/i.test(color) ? `#${color}` : 'currentColor'
  chip.append(dot, element('span', 'ghb-label-name', name))
  return chip
}

/** Assignee names for a row, or 未分配 when nobody is assigned. */
export function peopleText(people: IssueNode['assignees']): string {
  return people.length > 0
    ? people.map((person) => person.name ?? person.login).join('、')
    : '未分配'
}

/** Appends assignees to a row, omitting 未分配 in local mode when empty. */
export function appendIssuePeople(
  row: HTMLElement,
  model: Pick<BoardModel, 'source'>,
  issue: Pick<IssueNode, 'assignees'>
): void {
  if (model.source !== 'local' || issue.assignees.length > 0) {
    row.append(element('span', 'ghb-issue-people', peopleText(issue.assignees)))
  }
}

/** Appends sub-issue or local checklist progress bar when `subIssueProgress` is non-empty. */
export function appendIssueProgress(
  row: HTMLElement,
  model: Pick<BoardModel, 'source'>,
  issue: Pick<IssueNode, 'subIssueProgress'>
): void {
  const progress = issue.subIssueProgress
  if (!progress || progress.total <= 0) return
  const isLocal = model.source === 'local'
  const box = element('span', 'ghb-issue-progress')
  const bar = element('span', 'ghb-progress-bar')
  const fill = element('i', '')
  fill.style.width = `${Math.round((progress.done / progress.total) * 100)}%`
  bar.append(fill)
  box.title = isLocal
    ? `验收完成 ${progress.done}/${progress.total}`
    : `子 issue 完成 ${progress.done}/${progress.total}`
  box.append(
    bar,
    element('span', '', isLocal ? `验收 ${progress.done}/${progress.total}` : `子 ${progress.done}/${progress.total}`)
  )
  row.append(box)
}

/** The epic root number stored in a group key such as `epic:18`. */
export function epicRoot(key: string): number | null {
  if (!key.startsWith('epic:')) return null
  const number = Number(key.slice('epic:'.length))
  return Number.isFinite(number) ? number : null
}

/** Appends one interactive relation chip, keeping row activation off its clicks and keys. */
export function addRelationChip(
  line: HTMLElement,
  className: string,
  text: string,
  title: string,
  onClick: () => void
): void {
  const node = element('button', `ghb-rel-chip ${className}`, text)
  node.type = 'button'
  node.title = title
  node.setAttribute('aria-label', title)
  node.addEventListener('click', (event) => {
    event.stopPropagation()
    onClick()
  })
  // Keep Enter / Space on the chip from also activating the row's open action.
  node.addEventListener('keydown', (event) => {
    event.stopPropagation()
  })
  line.append(node)
}
