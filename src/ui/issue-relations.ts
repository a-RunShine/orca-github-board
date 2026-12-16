import type { BoardModel, IssueNode } from '../worker/model.ts'

export type IssueRelationView = {
  parent: number | null
  children: number[]
  blockedBy: number[]
  blocking: number[]
  duplicateOf: number[]
  relatesTo: number[]
}

/**
 * UI-side projection of the canonical issue relations. The worker already
 * normalized parent/child and blocking both ways in `model.edges`; every UI
 * surface reads its same-repo hard relations from here instead of raw IssueNode
 * fields so one-sided declarations and self references render consistently.
 */
export function issueRelations(
  model: Pick<BoardModel, 'edges'> & { issues?: readonly IssueNode[] },
  number: number
): IssueRelationView {
  let parent: number | null = null
  const children: number[] = []
  const blockedBy: number[] = []
  const blocking: number[] = []
  const duplicateOf: number[] = []
  const relatesTo: number[] = []

  for (const edge of model.edges) {
    if (edge.kind === 'parent') {
      if (edge.to === number) parent = edge.from
      if (edge.from === number) children.push(edge.to)
    } else if (edge.kind === 'blocks') {
      if (edge.to === number) blockedBy.push(edge.from)
      if (edge.from === number) blocking.push(edge.to)
    } else if (edge.kind === 'duplicate') {
      if (edge.from === number) duplicateOf.push(edge.to)
    } else if (edge.kind === 'relates') {
      if (edge.from === number) relatesTo.push(edge.to)
      else if (edge.to === number) relatesTo.push(edge.from)
    }
  }

  // Edges only cover visible endpoints. Hidden parents/blockers/children still
  // appear as chips in the existing UI, so keep raw refs only for hidden numbers
  // that no edge can carry.
  const issues = model.issues ?? []
  const visible = new Set(issues.map((entry) => entry.number))
  const node = issues.find((entry) => entry.number === number)
  const addHidden = (list: number[], value: number | null): void => {
    if (value === null || value === number || visible.has(value) || list.includes(value)) return
    list.push(value)
  }
  if (node) {
    if (parent === null && node.parent !== null && node.parent !== number && !visible.has(node.parent)) {
      parent = node.parent
    }
    for (const child of node.subIssues) addHidden(children, child)
    for (const blocker of node.blockedBy) addHidden(blockedBy, blocker)
    for (const blocked of node.blocking) addHidden(blocking, blocked)
    addHidden(duplicateOf, node.duplicateOf)
    for (const related of node.relatesTo) addHidden(relatesTo, related)
  }

  return {
    parent,
    children: children.sort(ascending),
    blockedBy: blockedBy.sort(ascending),
    blocking: blocking.sort(ascending),
    duplicateOf: [...new Set(duplicateOf)].sort(ascending),
    relatesTo: [...new Set(relatesTo)].sort(ascending)
  }
}

function ascending(left: number, right: number): number {
  return left - right
}

/**
 * Nearest visible ancestor used for tree indentation. Edges only cover visible
 * endpoints, so a hidden intermediate parent is walked through by matching the
 * raw hidden ref against a visible parent's listed sub-issues.
 */
export function visibleParent(
  model: Pick<BoardModel, 'edges'> & { issues?: readonly IssueNode[] },
  number: number
): number | null {
  const direct = issueRelations(model, number).parent
  const issues = model.issues ?? []
  const visible = new Set(issues.map((entry) => entry.number))
  if (direct !== null && visible.has(direct)) return direct
  if (direct === null) return null
  const parent = issues.find((entry) => entry.subIssues.includes(direct))
  return parent && parent.number !== number ? parent.number : null
}
