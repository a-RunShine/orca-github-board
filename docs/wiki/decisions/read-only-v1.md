# 只读第一版

2026-12-07：第一版只读。可以浏览、筛选、跳回 GitHub，但不在看板上评论、改标签、关 issue、合并 PR。

2026-12-07：理由：写操作要处理权限、误操作、并发冲突和 GitHub 侧的副作用；先把「看得清」做好。用户已确认。

2026-12-11：边界移动见 [ADR-0008](../../adr/0008-drawer-comments-review-scope.md)：读的默认入口收进**详情抽屉**，写只开两个口子（抽屉内普通评论、**PR 评审** Approve / Request Changes / Comment + 总评）；改标签、改 assignee、改标题正文、开关 issue/PR、删评论、dismiss 评审、新建或回复**行内评审评论**仍不在看板里做。子 issue #41 先落地其中的只读闭环（Issue 抽屉骨架 + 领域文档）。

相关：[关系范围](relationship-scope.md)、[UI 形态](ui-shape.md)。
