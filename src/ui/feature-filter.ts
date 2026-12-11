import type { BoardModel, FocusNeighborhood } from '../worker/model.ts'

export const ALL_FEATURES_KEY = 'all'

export type FeatureOption = {
  key: string
  title: string
}

/**
 * Extracts feature-directory filter options from a local `BoardModel`.
 * Returns `[]` for GitHub mode or when no feature directories exist.
 */
export function extractFeatureOptions(model: BoardModel | null): FeatureOption[] {
  if (!model || model.source !== 'local') return []

  const seen = new Set<string>()
  const groups: FeatureOption[] = []
  const addGroup = (key: string, title: string): void => {
    if (seen.has(key)) return
    seen.add(key)
    groups.push({ key, title })
  }

  for (const group of model.issueGroups) {
    addGroup(group.key, group.title)
  }
  for (const group of model.issueWaveGroups ?? []) {
    addGroup(group.key, group.title)
  }

  if (groups.length === 0) return []
  return [{ key: ALL_FEATURES_KEY, title: '全部目录' }, ...groups]
}

/**
 * Normalizes the selected feature key against the current model: resets to `'all'`
 * when not in local mode or when the selected directory no longer exists.
 */
export function resolveFeatureFilter(model: BoardModel | null, selectedKey: string): string {
  if (!model || model.source !== 'local') return ALL_FEATURES_KEY
  if (!selectedKey || selectedKey === ALL_FEATURES_KEY) return ALL_FEATURES_KEY

  const options = extractFeatureOptions(model)
  return options.some((opt) => opt.key === selectedKey) ? selectedKey : ALL_FEATURES_KEY
}

/**
 * Returns a `BoardModel` scoped to the selected local feature directory, or the
 * original `model` unchanged when in GitHub mode, `'all'`, or unknown key.
 */
export function filterBoardByFeature(model: BoardModel, selectedKey: string): BoardModel {
  const resolvedKey = resolveFeatureFilter(model, selectedKey)
  if (resolvedKey === ALL_FEATURES_KEY) return model

  const issueGroups = model.issueGroups.filter((group) => group.key === resolvedKey)
  const issueWaveGroups = model.issueWaveGroups?.filter((group) => group.key === resolvedKey)

  const allowed = new Set<number>()
  for (const group of issueGroups) {
    for (const num of group.issueNumbers) allowed.add(num)
  }
  for (const group of issueWaveGroups ?? []) {
    for (const wave of group.waves) {
      for (const num of wave.issueNumbers) allowed.add(num)
    }
  }

  const issues = model.issues.filter((issue) => allowed.has(issue.number))
  const edges = model.edges.filter((edge) => allowed.has(edge.from) && allowed.has(edge.to))

  const issueFocus: Record<string, FocusNeighborhood> = {}
  for (const [key, neighborhood] of Object.entries(model.issueFocus)) {
    if (!allowed.has(neighborhood.focus)) continue
    issueFocus[key] = {
      focus: neighborhood.focus,
      upstream: neighborhood.upstream.filter((num) => allowed.has(num)),
      downstream: neighborhood.downstream.filter((num) => allowed.has(num)),
      tail: neighborhood.tail.filter((num) => allowed.has(num))
    }
  }

  const openIssues = issues.filter((issue) => issue.state === 'open').length
  const hiddenIssues = issueGroups.reduce((sum, group) => sum + (group.hiddenCount ?? 0), 0)

  return {
    ...model,
    issues,
    issueGroups,
    ...(issueWaveGroups ? { issueWaveGroups } : {}),
    edges,
    issueFocus,
    counts: {
      ...model.counts,
      openIssues,
      hiddenIssues
    },
    empty: openIssues === 0 && issueGroups.length === 0
  }
}
