# GitHub issue / PR 关系数据调研（2026-12-07）

调研对象：GitHub.com 当前 GraphQL schema 与官方文档；部分结论用 `gh api` 对公开仓库做了实测。除标注「推断 / 未验证」外，字段与行为都已核对。

## 结论

GitHub 现在把大部分关系建模成了显式字段，不需要解析正文去猜：

- 父子 issue
- 阻塞 / 被阻塞
- 重复 / 相关
- issue 类型、状态
- PR 关闭的 issue
- PR 套 PR（stacked PRs，公共预览）

一个 200 issue + 50 PR 的仓库，整轮刷新约 12–20 个 GraphQL 配额点；上限是每小时 5000 点。

## Issue ↔ issue

| 关系 | GraphQL | REST | 性质 |
|---|---|---|---|
| 父 / 子 issue | `Issue.parent`、`Issue.subIssues`、`Issue.subIssuesSummary` | `GET/POST /repos/{o}/{r}/issues/{n}/sub_issues` | 一等公民，GA；最多 100 个子 issue，8 层嵌套；同一 owner 下可跨仓库 |
| 阻塞 / 被阻塞 | `Issue.blockedBy`、`Issue.blocking`、`Issue.issueDependenciesSummary` | `GET/POST /issues/{n}/dependencies/blocked_by`、`GET .../blocking` | 一等公民 |
| 重复 | `Issue.duplicateOf`、`MarkedAsDuplicateEvent` | 只有 `state_reason: "duplicate"` | 一等公民，但主要靠 GraphQL；不要只看 `state_reason` 推断 |
| 相关 | `Issue.relatesTo`、`addRelatesTo` / `removeRelatesTo` | 未找到 REST 端点 | 一等公民，文档较少 |
| issue 类型 | `Issue.issueType`、`Repository.issueTypes` | `GET /orgs/{org}/issue-types` 等 | 一等公民；默认 Task / Bug / Feature |
| 状态 | `Issue.status` → `PlanningStatus` | issue 上的 `status` 对象 | 公共预览，逐步推送；与 Projects Status 双向同步 |
| 标签 / 负责人 / 里程碑 | `labels`、`assignees`、`milestone` | 同左 | 一等公民 |
| Projects v2 归属 | `Issue.projectItems`、`projectItems.fieldValues` | 无（GraphQL-only） | 一等公民 |
| 任务列表 | `Issue.trackedIssues`、`trackedInIssues` | 无 | 从正文任务列表派生，已持久化 |
| 交叉引用 / 提及 | `timelineItems(itemTypes:[CROSS_REFERENCED_EVENT])` | `GET /issues/{n}/timeline` | 从文本派生，但存成事件 |
| 关联分支 | `Issue.linkedBranches` | Development 面板 | 一等公民 |

## PR ↔ issue

- 批量取：`PullRequest.closingIssuesReferences(first:10)`。REST 的 PR 对象没有关联 issue 字段，批量只能走 GraphQL。
- 反向：`Issue.closedByPullRequestsReferences`。schema 描述说「open pull requests」，实测会返回已合并的 PR，以实际行为为准。
- Development 面板 = 手动链接 + 关闭关键词 + 分支。限制：每个 PR 最多 10 个 issue，每个 issue 最多 10 个 PR；关键词自动关闭只在 PR 目标分支是默认分支时生效；支持跨仓库关键词（`Fixes owner/repo#123`）。
- 不要用时间线的 `willCloseTarget` 作为主信号，实测合并后的 PR 也可能是 `false`。

## PR ↔ PR

- 原生 stack：`PullRequest.stack`、`PullRequest.stackEntry`；REST 有 `stack` 对象和 Stacks API。2026-07-29 起公共预览，只支持同仓库，不支持跨 fork。GraphQL 只读，创建/修改走 REST。
- 分支链：`baseRefName`、`headRefName`、`baseRefOid`、`headRefOid`、`isCrossRepository` 都是原生字段；但「链」本身要在没有 stack 时用 `baseRefName == 另一个 PR 的 headRefName` 推断。
- 同一个 issue 的多个 PR：把每个 PR 的 `closingIssuesReferences` 建索引后分组，数据原生，分组是派生。
- 改动同一批文件：`PullRequest.files`，纯推断，较贵。
- 评审：`reviews`、`reviewRequests`、`reviewThreads`、`reviewDecision`、`latestOpinionatedReviews`，原生。

## 批量取数

实测：50 个 issue 带标签、负责人、里程碑、子 issue、阻塞、重复、类型、父 issue、关联 PR、Projects 字段，约 4 点；50 个 PR 带关联 issue、stack、评审、文件，约 2 点。

查询形状（示意）：

```graphql
repository(owner: $owner, name: $name) {
  issues(first: 100, after: $cursor, states: [OPEN]) {
    pageInfo { hasNextPage endCursor }
    nodes {
      number state stateReason
      issueType { name }
      parent { number }
      subIssues(first: 100) { nodes { number state } }
      blockedBy(first: 50) { nodes { number } }
      blocking(first: 50) { nodes { number } }
      duplicateOf { number }
      relatesTo(first: 50) { nodes { number } }
      labels(first: 20) { nodes { name } }
      assignees(first: 10) { nodes { login } }
      milestone { number }
      closedByPullRequestsReferences(first: 10) { nodes { number state } }
      projectItems(first: 10) {
        nodes { project { number } fieldValues(first: 20) { nodes { ... on ProjectV2ItemFieldSingleSelectValue { name } } } }
      }
    }
  }
  rateLimit { cost remaining }
}
```

贵的地方，从高到低：`timelineItems`（100 事件 × 200 issue 约 200 点）、`files`、`reviews` / `reviewThreads`、嵌套的 `projectItems.fieldValues`。其余都很便宜。

省钱的混合做法：先 `GET /repos/{o}/{r}/issues?state=all&per_page=100` 拿到 `sub_issues_summary` 和 `issue_dependencies_summary` 计数（2 次调用），只对计数非零的 issue 发 GraphQL。

## 可用性注意

- 只能 GraphQL 读：`duplicateOf`、`relatesTo`、`trackedIssues`、Projects v2 条目/字段。
- 公共预览：issue 状态、stacked PRs（2026-07-29 起）。
- GitHub Enterprise Server 的字段可用性和 github.com 有冲突，目标不是 GHES 时不用管。
- 权限：`repo`（私有仓库读）、`read:org`（组织 issue 类型）、`read:project`（读 Projects v2）、`project`（写）。
- 当前 REST API 版本：`2026-03-10`。

## Projects v2

GraphQL only。`ProjectV2.items` → `ProjectV2Item.content`（Issue / PullRequest / DraftIssue）、`fieldValues`、`type`；`ProjectV2.fields` → `ProjectV2Field` / `ProjectV2SingleSelectField{options}` / `ProjectV2IterationField`；看板布局是 `ProjectV2View.layout`（`BOARD_LAYOUT`）和 `groupByFields`。列顺序的还原未验证。

## 第一版建议显示的关系

只显示显式链接：

1. `parent` / `subIssues`
2. `blockedBy` / `blocking`
3. `duplicateOf`
4. `relatesTo`
5. `issueType`
6. PR `closingIssuesReferences` + issue `closedByPullRequestsReferences`
7. `stack`（非空时）
8. milestone / labels / assignees / project Status

不做：解析正文里的 `Fixes #`、按改动文件重叠推断关系。前者有官方字段，后者噪声大。

## 参考

- [sub-issues REST](https://docs.github.com/en/rest/issues/sub-issues)
- [issue dependencies REST](https://docs.github.com/en/rest/issues/issue-dependencies)
- [timeline REST](https://docs.github.com/en/rest/issues/timeline)
- [issue types](https://docs.github.com/en/rest/orgs/issue-types)
- [GraphQL Issue](https://docs.github.com/en/graphql/reference/objects#issue)
- [GraphQL limits](https://docs.github.com/en/graphql/overview/resource-limitations)
- [REST limits](https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api)
- [Projects v2 API](https://docs.github.com/en/issues/planning-and-tracking-with-projects/automating-your-project/using-the-api-to-manage-projects)
- [stacked PRs](https://docs.github.com/en/pull-requests/get-started/about-stacked-prs)
- [stacked PR API](https://docs.github.com/en/pull-requests/reference/stacked-pull-requests-apis-and-webhooks)
