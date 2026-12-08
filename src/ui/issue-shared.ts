import type { IssueNode } from '../worker/model.ts'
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
