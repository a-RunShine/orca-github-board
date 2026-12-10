import { readdir, readFile, stat } from 'node:fs/promises'
import { join, posix } from 'node:path'
import {
  buildIssueGraph,
  type IssueGroupMeta,
  type StandardIssueInput
} from './issue-graph.ts'
import type { BoardModel, IssueWorkState, Label } from './model.ts'

export type ReadLocalBoardOptions = {
  workspacePath: string
  workspaceName: string
  includeClosed: boolean
  currentBranch?: string
  fetchedAt?: string
}

type FeatureDirEntry = {
  slug: string
  dirPath: string
  docLabel?: 'spec.md' | 'map.md'
  docPath?: string
  issueFiles: { fileName: string; fullPath: string; relativePath: string; mtimeMs: number }[]
  latestMtimeMs: number
}

/** Returns true when `<workspacePath>/.scratch` exists as a directory. */
export async function hasLocalScratch(workspacePath: string): Promise<boolean> {
  try {
    const info = await stat(join(workspacePath, '.scratch'))
    return info.isDirectory()
  } catch {
    return false
  }
}

/**
 * Scans `<workspacePath>/.scratch/<feature>/` directories, parses `/to-tickets`
 * and `/wayfinder` markdown issues, and feeds them through `buildIssueGraph`.
 */
export async function readLocalBoard(options: ReadLocalBoardOptions): Promise<BoardModel> {
  const scratchRoot = join(options.workspacePath, '.scratch')
  const features = await scanFeatureDirs(scratchRoot)
  features.sort((a, b) => {
    if (b.latestMtimeMs !== a.latestMtimeMs) return b.latestMtimeMs - a.latestMtimeMs
    return a.slug.localeCompare(b.slug)
  })

  const groups = new Map<string, IssueGroupMeta>()
  const parsedByFeature: {
    groupKey: string
    issues: ParsedLocalIssue[]
  }[] = []

  let nextNumber = 1
  for (let index = 0; index < features.length; index++) {
    const feature = features[index]
    const groupKey = `feature:${feature.slug}`
    groups.set(groupKey, {
      key: groupKey,
      title: feature.slug,
      kind: 'epic',
      order: index,
      ...(feature.docPath ? { docPath: feature.docPath } : {}),
      ...(feature.docLabel ? { docLabel: feature.docLabel } : {})
    })

    const issues: ParsedLocalIssue[] = []
    for (const file of feature.issueFiles) {
      const content = await readFile(file.fullPath, 'utf8')
      issues.push(parseLocalIssue(content, file, nextNumber))
      nextNumber += 1
    }
    parsedByFeature.push({ groupKey, issues })
  }

  const standardIssues: StandardIssueInput[] = []
  const closedBlockerNumbers = new Set<number>()

  for (const { groupKey, issues } of parsedByFeature) {
    const byLocalNum = new Map<number, ParsedLocalIssue>()
    for (const item of issues) {
      if (item.localNumber !== null && !byLocalNum.has(item.localNumber)) {
        byLocalNum.set(item.localNumber, item)
      }
    }

    for (const item of issues) {
      for (const blockerLocalNum of item.blockedByLocalNums) {
        const blocker = byLocalNum.get(blockerLocalNum)
        if (!blocker || blocker.number === item.number) continue
        if (blocker.state === 'closed') {
          closedBlockerNumbers.add(blocker.number)
        }
        if (!options.includeClosed && (blocker.state === 'closed' || item.state === 'closed')) {
          continue
        }
        if (!item.blockedBy.includes(blocker.number)) {
          item.blockedBy.push(blocker.number)
        }
        if (!blocker.blocking.includes(item.number)) {
          blocker.blocking.push(item.number)
        }
      }
    }

    for (const item of issues) {
      standardIssues.push({
        kind: 'issue',
        number: item.number,
        displayId: item.displayId,
        localPath: item.localPath,
        title: item.title,
        url: '',
        state: item.state,
        workState: item.workState,
        assignees: [],
        labels: item.labels,
        parent: null,
        subIssues: [],
        ...(item.subIssueProgress ? { subIssueProgress: item.subIssueProgress } : {}),
        blockedBy: item.blockedBy,
        blocking: item.blocking,
        duplicateOf: null,
        relatesTo: [],
        closedByPrs: [],
        crossRepoRefs: [],
        updatedAt: item.updatedAt,
        groupKey
      })
    }
  }

  const graph = buildIssueGraph({
    issues: standardIssues,
    includeClosed: options.includeClosed,
    closedBlockerNumbers,
    groups
  })

  return {
    source: 'local',
    repo: {
      owner: 'local',
      name: options.workspaceName || 'local',
      url: ''
    },
    fetchedAt: options.fetchedAt ?? new Date().toISOString(),
    stale: false,
    ...(options.currentBranch ? { currentBranch: options.currentBranch } : {}),
    issues: graph.issues,
    prs: [],
    issueGroups: graph.issueGroups,
    issueWaveGroups: graph.issueWaveGroups,
    prGroups: [],
    edges: graph.edges,
    issueFocus: graph.issueFocus,
    prFocus: {},
    counts: {
      ...graph.counts,
      openPrs: 0,
      hiddenPrs: 0
    },
    empty: graph.counts.openIssues === 0 && graph.issueGroups.length === 0,
    demo: false
  }
}

async function scanFeatureDirs(scratchRoot: string): Promise<FeatureDirEntry[]> {
  let entries
  try {
    entries = await readdir(scratchRoot, { withFileTypes: true })
  } catch {
    return []
  }

  const features: FeatureDirEntry[] = []
  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    const slug = entry.name
    const dirPath = join(scratchRoot, slug)

    let docLabel: 'spec.md' | 'map.md' | undefined
    let latestMtimeMs = 0

    for (const candidate of ['spec.md', 'map.md'] as const) {
      const candidateStat = await safeStat(join(dirPath, candidate))
      if (candidateStat?.isFile()) {
        if (!docLabel) docLabel = candidate
        if (candidateStat.mtimeMs > latestMtimeMs) latestMtimeMs = candidateStat.mtimeMs
      }
    }

    const issueFiles = await scanIssueFiles(dirPath, slug)
    for (const file of issueFiles) {
      if (file.mtimeMs > latestMtimeMs) latestMtimeMs = file.mtimeMs
    }

    if (!docLabel && issueFiles.length === 0) continue

    features.push({
      slug,
      dirPath,
      ...(docLabel ? { docLabel, docPath: posix.join('.scratch', slug, docLabel) } : {}),
      issueFiles,
      latestMtimeMs
    })
  }

  return features
}

async function scanIssueFiles(
  dirPath: string,
  slug: string
): Promise<FeatureDirEntry['issueFiles']> {
  const issuesDir = join(dirPath, 'issues')
  let entries
  try {
    entries = await readdir(issuesDir, { withFileTypes: true })
  } catch {
    return []
  }

  const files: FeatureDirEntry['issueFiles'] = []
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.md')) continue
    const fullPath = join(issuesDir, entry.name)
    const info = await safeStat(fullPath)
    if (!info) continue
    files.push({
      fileName: entry.name,
      fullPath,
      relativePath: posix.join('.scratch', slug, 'issues', entry.name),
      mtimeMs: info.mtimeMs
    })
  }
  files.sort((a, b) => a.fileName.localeCompare(b.fileName))
  return files
}

async function safeStat(path: string) {
  try {
    return await stat(path)
  } catch {
    return null
  }
}

type ParsedLocalIssue = {
  number: number
  localNumber: number | null
  displayId: string
  localPath: string
  title: string
  state: 'open' | 'closed'
  workState: IssueWorkState
  labels: Label[]
  subIssueProgress?: { done: number; total: number }
  blockedByLocalNums: number[]
  blockedBy: number[]
  blocking: number[]
  updatedAt: string
}

function parseLocalIssue(
  content: string,
  file: FeatureDirEntry['issueFiles'][number],
  syntheticNumber: number
): ParsedLocalIssue {
  const lines = content.split(/\r?\n/)
  const fileNumMatch = /^(\d+)(?:-|\.md$)/.exec(file.fileName)
  const headingLine = lines.find((line) => /^#\s+/.test(line.trim()))
  const headingText = headingLine ? headingLine.trim().replace(/^#\s+/, '').trim() : ''
  const headingNumMatch = /^#?(\d+)\s*:\s*(.+)$/.exec(headingText)

  const rawNumPrefix = fileNumMatch?.[1] ?? headingNumMatch?.[1] ?? null
  const localNumber = rawNumPrefix !== null ? Number.parseInt(rawNumPrefix, 10) : null
  const displayId = rawNumPrefix !== null ? `#${rawNumPrefix}` : `#${syntheticNumber}`

  const title =
    (headingNumMatch ? headingNumMatch[2].trim() : headingText) ||
    file.fileName.replace(/\.md$/i, '').replace(/^\d+-/, '')

  const rawStatus = extractField(lines, 'status')
  const rawType = extractField(lines, 'type')
  const rawBlockedBy = extractField(lines, 'blocked by')

  const { state, workState } = mapStatus(rawStatus)
  const labels: Label[] = []
  if (rawStatus) {
    labels.push({ name: rawStatus, color: statusColor(rawStatus) })
  }
  if (rawType) {
    labels.push({ name: rawType, color: typeColor(rawType) })
  }

  const subIssueProgress = countCheckboxes(lines)
  const blockedByLocalNums = parseBlockedBy(rawBlockedBy)

  return {
    number: syntheticNumber,
    localNumber,
    displayId,
    localPath: file.relativePath,
    title,
    state,
    workState,
    labels,
    ...(subIssueProgress ? { subIssueProgress } : {}),
    blockedByLocalNums,
    blockedBy: [],
    blocking: [],
    updatedAt: new Date(file.mtimeMs).toISOString()
  }
}

function extractField(lines: string[], fieldName: string): string | null {
  const escaped = fieldName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')
  const pattern = new RegExp(
    `^(?:[-*]\\s*)?\\*{0,2}${escaped}\\*{0,2}\\s*:\\s*\\*{0,2}\\s*(.+?)\\s*$`,
    'i'
  )
  for (const line of lines) {
    const match = pattern.exec(line.trim())
    if (!match) continue
    const cleaned = match[1].replace(/^\*+|\*+$/g, '').replace(/^`|`$/g, '').trim()
    return cleaned || null
  }
  return null
}

function mapStatus(rawStatus: string | null): { state: 'open' | 'closed'; workState: IssueWorkState } {
  const normalized = (rawStatus ?? '').trim().toLowerCase()
  if (
    normalized === 'resolved' ||
    normalized === 'done' ||
    normalized === 'closed' ||
    normalized === 'wontfix'
  ) {
    return { state: 'closed', workState: 'closed' }
  }
  if (normalized === 'claimed' || normalized === 'in-progress' || normalized === 'in_progress') {
    return { state: 'open', workState: 'in_progress' }
  }
  if (
    normalized === 'in-review' ||
    normalized === 'in_review' ||
    normalized === 'ready-for-human'
  ) {
    return { state: 'open', workState: 'in_review' }
  }
  return { state: 'open', workState: 'todo' }
}

function statusColor(rawStatus: string): string {
  const normalized = rawStatus.trim().toLowerCase()
  if (
    normalized === 'resolved' ||
    normalized === 'done' ||
    normalized === 'closed' ||
    normalized === 'wontfix'
  ) {
    return '8250df'
  }
  if (normalized === 'claimed' || normalized === 'in-progress' || normalized === 'in_progress') {
    return '9a6700'
  }
  if (
    normalized === 'in-review' ||
    normalized === 'in_review' ||
    normalized === 'ready-for-human'
  ) {
    return '0969da'
  }
  if (normalized === 'ready-for-agent' || normalized === 'open') {
    return '1f883d'
  }
  if (normalized === 'needs-triage' || normalized === 'needs-info') {
    return 'd29922'
  }
  return '6e7781'
}

function typeColor(rawType: string): string {
  switch (rawType.trim().toLowerCase()) {
    case 'research':
      return '0969da'
    case 'prototype':
      return 'bf3989'
    case 'grilling':
      return 'd1242f'
    case 'task':
      return '1f883d'
    default:
      return '6e7781'
  }
}

function countCheckboxes(lines: string[]): { done: number; total: number } | undefined {
  let done = 0
  let total = 0
  for (const line of lines) {
    const match = /^\s*[-*]\s+\[([ xX])\]\s+/.exec(line)
    if (!match) continue
    total += 1
    if (match[1].toLowerCase() === 'x') done += 1
  }
  return total > 0 ? { done, total } : undefined
}

function parseBlockedBy(raw: string | null): number[] {
  if (!raw) return []
  const trimmed = raw.trim()
  if (!trimmed || /^(?:none|无|n\/a|-)$/i.test(trimmed)) return []

  const numbers: number[] = []
  const segments = trimmed.split(/[,，、]/)
  for (const segment of segments) {
    const part = segment.trim()
    if (!part) continue
    const titled = /^#?(\d+)\s*:/.exec(part)
    if (titled) {
      const n = Number.parseInt(titled[1], 10)
      if (!numbers.includes(n)) numbers.push(n)
      continue
    }
    for (const token of part.split(/\s+/)) {
      const match = /^#?(\d+)(?:-|$)/.exec(token.trim())
      if (!match) continue
      const n = Number.parseInt(match[1], 10)
      if (!numbers.includes(n)) numbers.push(n)
    }
  }
  return numbers
}
