# GitHub 关系数据

2026-12-07：核对 GitHub.com 当前 GraphQL schema 与官方文档。完整字段表和查询形状见 [`docs/research/2026-12-07-github-relations.md`](../../research/2026-12-07-github-relations.md)。

## 有官方字段的关系

2026-12-07：

- 父子 issue：`Issue.parent` / `Issue.subIssues`
- 阻塞：`Issue.blockedBy` / `Issue.blocking`
- 重复：`Issue.duplicateOf`（GraphQL-only；不要只看 `state_reason`）
- 相关：`Issue.relatesTo`
- PR 关闭的 issue：`PullRequest.closingIssuesReferences`；反向 `Issue.closedByPullRequestsReferences`
- PR 套 PR：`PullRequest.stack` / `stackEntry`（公共预览，2026-07-29 起，同仓库）
- issue 类型、状态、标签、负责人、里程碑、Projects v2 字段

## 取数成本

2026-12-07：200 issue + 50 PR 整轮刷新约 12–20 个 GraphQL 配额点，上限每小时 5000 点。贵的是 `timelineItems`、`files`、`reviews`。先用 REST 的计数接口筛选，再对非零项发 GraphQL，可以更省。

## 注意

2026-12-07：issue 状态和 stacked PRs 是公共预览；GitHub Enterprise Server 的字段可用性与 github.com 有冲突。目标是自己账号下的 github.com 仓库时，这些限制不构成阻碍。

相关：[关系范围](../decisions/relationship-scope.md)。
