import type { RawGitHubData, RawIssue, RawIssueRef, RawPullRequest } from './github.ts'
import { buildModel } from './build.ts'
import type { BoardModel, RepoRef } from './model.ts'

/**
 * A synthetic repository used by the demo mode and the screenshot set. Nothing in
 * here mirrors a real repository: the people, labels, titles and numbers are all
 * invented, and every link points at this fake repository.
 */
export const DEMO_REPO: RepoRef = {
  owner: 'example-org',
  name: 'waypoint',
  url: 'https://github.com/example-org/waypoint'
}

/** `empty` shows an empty repository, `stale` shows data plus the stale banner. */
export type DemoVariant = 'default' | 'empty' | 'stale'

export type DemoOptions = {
  includeClosed: boolean
  variant?: DemoVariant
  currentBranch?: string
  now?: Date
}

const PEOPLE = {
  lin: { login: 'lin-k', name: '林可' },
  zhou: { login: 'zhou-mu', name: '周牧' },
  chen: { login: 'chen-yu', name: '陈屿' },
  wu: { login: 'wu-tong', name: '吴桐' },
  he: { login: 'he-qing', name: '何青' }
} as const

const LABELS = {
  area: { name: '界面', color: '1f6feb' },
  core: { name: '核心', color: '0e8a16' },
  data: { name: '数据', color: '5319e7' },
  bug: { name: '缺陷', color: 'd73a4a' },
  docs: { name: '文档', color: '0075ca' },
  perf: { name: '性能', color: 'fbca04' }
} as const

const UPDATED = '2026-12-06T18:30:00Z'

/** A reference to an issue in this demo repository, or in another repository. */
function ref(number: number, owner = DEMO_REPO.owner, name = DEMO_REPO.name): RawIssueRef {
  return { number, repository: { nameWithOwner: `${owner}/${name}` } }
}

function same(number: number): RawIssueRef {
  return ref(number)
}

function issue(
  number: number,
  title: string,
  overrides: Partial<RawIssue> = {}
): RawIssue {
  return {
    number,
    title,
    url: `${DEMO_REPO.url}/issues/${number}`,
    state: 'OPEN',
    updatedAt: UPDATED,
    assignees: { nodes: [] },
    labels: { nodes: [] },
    parent: null,
    subIssues: { nodes: [] },
    subIssuesSummary: null,
    blockedBy: { nodes: [] },
    blocking: { nodes: [] },
    duplicateOf: null,
    relatesTo: { nodes: [] },
    closedByPullRequestsReferences: { nodes: [] },
    ...overrides
  }
}

function pr(
  number: number,
  title: string,
  overrides: Partial<RawPullRequest> = {}
): RawPullRequest {
  return {
    number,
    title,
    url: `${DEMO_REPO.url}/pull/${number}`,
    state: 'OPEN',
    isDraft: false,
    reviewDecision: null,
    updatedAt: UPDATED,
    author: PEOPLE.lin,
    baseRefName: 'main',
    headRefName: `feature-${number}`,
    closingIssuesReferences: { nodes: [] },
    stack: null,
    ...overrides
  }
}

/** The native stacked-pull-request shape GitHub returns for a three-PR stack. */
function stackOf(numbers: number[]): RawPullRequest['stack'] {
  return {
    number: 300,
    entries: {
      nodes: numbers.map((number, position) => ({
        position,
        pullRequest: { number }
      }))
    }
  }
}

/**
 * The fixture behind the screenshots: two epics with nested children, orphans,
 * a blocking chain, a duplicate and related links, cross-repository references,
 * a three-PR stack, two PRs closing the same issue, a standalone PR and every PR
 * status (draft, open, review, merged, closed).
 */
export function demoRawData(): RawGitHubData {
  const stack = [201, 202, 203]

  const issues: RawIssue[] = [
    issue(101, '工作区与仓库绑定', {
      assignees: { nodes: [PEOPLE.lin, PEOPLE.zhou] },
      labels: { nodes: [LABELS.core, LABELS.area] },
      subIssues: { nodes: [same(102), same(103), same(104)] },
      subIssuesSummary: { total: 3, completed: 1 },
      updatedAt: '2026-12-06T10:00:00Z'
    }),
    issue(102, '解析 git remote', {
      assignees: { nodes: [PEOPLE.lin] },
      labels: { nodes: [LABELS.core] },
      parent: same(101),
      blocking: { nodes: [same(103), same(106)] },
      closedByPullRequestsReferences: { nodes: [{ number: 201, state: 'OPEN' }] },
      updatedAt: '2026-12-05T15:20:00Z'
    }),
    issue(103, '仓库覆盖与选择器', {
      assignees: { nodes: [PEOPLE.zhou] },
      labels: { nodes: [LABELS.area, LABELS.bug] },
      parent: same(101),
      blockedBy: { nodes: [same(102), ref(21, 'infra-org', 'gateway')] },
      closedByPullRequestsReferences: { nodes: [{ number: 202, state: 'OPEN' }] },
      updatedAt: '2026-12-04T11:05:00Z'
    }),
    issue(104, '多工作区切换', {
      assignees: { nodes: [PEOPLE.chen] },
      labels: { nodes: [LABELS.area] },
      parent: same(101),
      subIssues: { nodes: [same(110)] },
      subIssuesSummary: { total: 1, completed: 0 },
      // A soft duplicate relation, so the 重复 #x chip has synthetic data.
      duplicateOf: same(110),
      closedByPullRequestsReferences: { nodes: [{ number: 203, state: 'OPEN' }] },
      updatedAt: '2026-12-03T08:40:00Z'
    }),
    issue(110, '工作区列表读取', {
      assignees: { nodes: [PEOPLE.chen] },
      labels: { nodes: [LABELS.data] },
      parent: same(104),
      updatedAt: '2026-11-30T16:15:00Z'
    }),
    issue(105, '关系视图', {
      assignees: { nodes: [PEOPLE.wu] },
      labels: { nodes: [LABELS.area, LABELS.docs] },
      subIssues: { nodes: [same(106), same(107), same(108)] },
      subIssuesSummary: { total: 3, completed: 1 },
      updatedAt: '2026-12-06T09:10:00Z'
    }),
    issue(106, 'Issue 依赖树', {
      assignees: { nodes: [PEOPLE.wu, PEOPLE.he] },
      labels: { nodes: [LABELS.area] },
      parent: same(105),
      blockedBy: { nodes: [same(102)] },
      blocking: { nodes: [same(107)] },
      relatesTo: { nodes: [same(107)] },
      closedByPullRequestsReferences: { nodes: [{ number: 208, state: 'CLOSED' }] },
      updatedAt: '2026-12-02T13:25:00Z'
    }),
    issue(107, 'PR 栈分组', {
      assignees: { nodes: [PEOPLE.he] },
      labels: { nodes: [LABELS.core] },
      parent: same(105),
      blockedBy: { nodes: [same(106)] },
      closedByPullRequestsReferences: { nodes: [{ number: 207, state: 'MERGED' }] },
      updatedAt: '2026-12-01T10:00:00Z'
    }),
    issue(108, '聚焦布局', {
      assignees: { nodes: [PEOPLE.lin] },
      labels: { nodes: [LABELS.area, LABELS.perf] },
      parent: same(105),
      blocking: { nodes: [same(109), ref(44, 'design-org', 'handoff')] },
      closedByPullRequestsReferences: {
        nodes: [
          { number: 204, state: 'OPEN' },
          { number: 205, state: 'OPEN' }
        ]
      },
      updatedAt: '2026-12-06T18:10:00Z'
    }),
    issue(109, '视图互通', {
      assignees: { nodes: [PEOPLE.zhou] },
      labels: { nodes: [LABELS.area] },
      blockedBy: { nodes: [same(108)] },
      relatesTo: { nodes: [ref(42, 'other-org', 'platform')] },
      updatedAt: '2026-12-05T09:30:00Z'
    }),
    issue(111, '跨视图跳转', {
      assignees: { nodes: [PEOPLE.chen] },
      labels: { nodes: [LABELS.area] },
      // Deliberately cyclic with #112 so the execution-order layout can show its
      // cycle hint on synthetic data; the two also relate softly.
      blockedBy: { nodes: [same(112)] },
      relatesTo: { nodes: [same(112)] },
      updatedAt: '2026-11-29T14:00:00Z'
    }),
    issue(112, '深色主题对比度', {
      assignees: { nodes: [PEOPLE.he] },
      labels: { nodes: [LABELS.area, LABELS.bug] },
      blockedBy: { nodes: [same(111)] },
      relatesTo: { nodes: [same(111)] },
      updatedAt: '2026-11-28T11:45:00Z'
    }),
    issue(113, '窄栏信息压缩', {
      assignees: { nodes: [PEOPLE.wu] },
      labels: { nodes: [LABELS.area, LABELS.perf] },
      // The closed #90 no longer blocks it, so the execution order ignores the edge.
      blockedBy: { nodes: [same(90)] },
      relatesTo: { nodes: [same(112), ref(7, 'another-org', 'design')] },
      updatedAt: '2026-11-27T17:20:00Z'
    }),
    issue(90, '旧版单列表', {
      state: 'CLOSED',
      assignees: { nodes: [PEOPLE.lin] },
      labels: { nodes: [LABELS.area] },
      closedByPullRequestsReferences: { nodes: [{ number: 209, state: 'MERGED' }] },
      updatedAt: '2026-11-20T10:00:00Z'
    })
  ]

  const prs: RawPullRequest[] = [
    pr(201, '解析工作区的 git remote', {
      reviewDecision: 'APPROVED',
      author: PEOPLE.lin,
      baseRefName: 'main',
      headRefName: 'feat/remote',
      closingIssuesReferences: { nodes: [same(102)] },
      stack: stackOf(stack),
      updatedAt: '2026-12-05T16:00:00Z'
    }),
    pr(202, '仓库覆盖与选择器', {
      isDraft: true,
      author: PEOPLE.zhou,
      baseRefName: 'feat/remote',
      headRefName: 'feat/override',
      closingIssuesReferences: { nodes: [same(103)] },
      stack: stackOf(stack),
      updatedAt: '2026-12-06T08:15:00Z'
    }),
    pr(203, '多工作区切换与列表读取', {
      reviewDecision: 'REVIEW_REQUIRED',
      author: PEOPLE.chen,
      baseRefName: 'feat/override',
      headRefName: 'feat/workspaces',
      closingIssuesReferences: { nodes: [same(104)] },
      stack: stackOf(stack),
      updatedAt: '2026-12-06T12:00:00Z'
    }),
    pr(204, '聚焦布局：上下游与面包屑', {
      reviewDecision: 'REVIEW_REQUIRED',
      author: PEOPLE.lin,
      baseRefName: 'main',
      headRefName: 'feat/focus',
      closingIssuesReferences: { nodes: [same(108)] },
      updatedAt: '2026-12-06T18:20:00Z'
    }),
    pr(205, '聚焦布局：小地图补充', {
      isDraft: true,
      author: PEOPLE.wu,
      baseRefName: 'main',
      headRefName: 'feat/minimap',
      closingIssuesReferences: { nodes: [same(108)] },
      updatedAt: '2026-12-04T09:00:00Z'
    }),
    pr(206, '升级构建脚本', {
      reviewDecision: 'APPROVED',
      author: PEOPLE.he,
      baseRefName: 'main',
      headRefName: 'chore/build',
      closingIssuesReferences: { nodes: [ref(42, 'another-org', 'design')] },
      updatedAt: '2026-12-03T15:30:00Z'
    }),
    pr(207, 'PR 栈分组与排序', {
      state: 'MERGED',
      reviewDecision: 'APPROVED',
      author: PEOPLE.he,
      baseRefName: 'main',
      headRefName: 'feat/stacks',
      closingIssuesReferences: { nodes: [same(107)] },
      updatedAt: '2026-11-26T10:10:00Z'
    }),
    pr(208, '旧版依赖树', {
      state: 'CLOSED',
      author: PEOPLE.wu,
      baseRefName: 'main',
      headRefName: 'feat/old-tree',
      closingIssuesReferences: { nodes: [same(106)] },
      updatedAt: '2026-11-22T14:45:00Z'
    }),
    pr(209, '移除单列表视图', {
      state: 'MERGED',
      reviewDecision: 'APPROVED',
      author: PEOPLE.lin,
      baseRefName: 'main',
      headRefName: 'chore/remove-list',
      closingIssuesReferences: { nodes: [same(90)] },
      updatedAt: '2026-11-20T09:00:00Z'
    })
  ]

  return { issues, prs }
}

/**
 * The demo board. It runs the same `buildModel` as real data, so the demo exercises
 * the actual grouping, edge and focus logic instead of a hand-written model.
 */
export function demoModel(options: DemoOptions): BoardModel {
  const now = options.now ?? new Date()
  const variant: DemoVariant = options.variant ?? 'default'

  if (variant === 'empty') {
    const model = buildModel({
      issues: [],
      prs: [],
      repo: DEMO_REPO,
      includeClosed: options.includeClosed,
      fetchedAt: now.toISOString(),
      currentBranch: options.currentBranch
    })
    return { ...model, demo: true }
  }

  const model = buildModel({
    ...demoRawData(),
    repo: DEMO_REPO,
    includeClosed: options.includeClosed,
    fetchedAt: now.toISOString(),
    currentBranch: options.currentBranch ?? 'feat/override'
  })

  if (variant !== 'stale') return { ...model, demo: true }

  return {
    ...model,
    demo: true,
    stale: true,
    fetchedAt: new Date(now.getTime() - 12 * 60 * 1000).toISOString(),
    lastError: { code: 'network', message: '示例：无法连接 GitHub，显示的是上一次的数据。' }
  }
}

export function isDemoVariant(value: unknown): value is DemoVariant {
  return value === 'default' || value === 'empty' || value === 'stale'
}
