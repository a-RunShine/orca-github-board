# I wanna see the issues! — Wiki

本 wiki 记录这个项目的决定、调研和未决问题。所有结论都带日期；代码相关结论带提交号。来源（issue、调研、对话）只引用，不复制。

## 当前状态

2026-12-12：v0.4.0 发布（PR #46 `fae93e7`、PR #52 `be1c604`、PR #53 `53b0f17`）。合入 Spec #40（Issue/PR **详情抽屉**、双栏工作台自适应、顶部关联历史栈、PR 改动文件 Diff 与已有**行内评审评论**、评论发表与 **PR 评审**提交）与 Spec #47（**局部关系图**与所属父级/关联 PR 顶条、可逐层展开执行顺序流、**执行顺序**波次阶梯缩进与双布局分组折叠、顶部快搜与四档已关闭范围、按工作区隔离会话状态）。决策见 [ADR-0008](../adr/0008-drawer-comments-review-scope.md) 与 [ADR-0009](../adr/0009-wave-stepped-indent-and-workspace-state.md)。

2026-12-11：v0.3.0 准备发布。新增基于 `.scratch/` 的本地 issue 查看模式（数据源切换、`/to-tickets` 与 `/wayfinder` 解析、按功能目录筛选、点击打开本地 `.md`、目录防抖监听刷新；PR #38、议题 #32–#37，决策见 [ADR-0007](../adr/0007-local-scratch-data-source.md)）。

2026-12-11：spec #40 立项：Issue/PR **详情抽屉**与 PR 轻量评审（读的默认入口收进抽屉，写只开普通评论与 **PR 评审** 两个口子，决策见 [ADR-0008](../adr/0008-drawer-comments-review-scope.md)）。子 issue #41 先落地只读闭环：领域术语（**详情抽屉**、**PR 评审**、**行内评审评论**）、GitHub Issue 抽屉骨架（按需拉取正文/标签/评论、会话缓存 + 手动刷新、安全 Markdown 渲染、`Esc`/关闭按钮/遮罩关闭）。

2026-12-08：v0.2.5 发布。显示名改为 `I wanna see the issues! (unofficial)`，补了非官方声明；安装包从 8.1 MB 压到约 1.3 MB。背景见 [issue #29](https://github.com/a-RunShine/orca-github-board/issues/29)。

## 项目与决定

- [项目一句话与当前阶段](project/brief.md) — 要做什么、现在到哪一步
- [关系范围](decisions/relationship-scope.md) — 第一版只画哪些关系
- [仓库绑定](decisions/repo-binding.md) — 看板如何决定看哪个仓库
- [只读第一版](decisions/read-only-v1.md) — 为什么先不做写操作
- [UI 形态](decisions/ui-shape.md) — C+B、Issue/PR 分开、双布局、双入口、状态推导

## 子系统与调研

- [Orca 插件能力](subsystems/orca-plugin-sdk.md) — 能做/不能做什么，推荐架构
- [GitHub 关系数据](subsystems/github-relations.md) — 哪些关系有官方字段、取数成本

## 流程

- [仓库设置](process/repo-setup.md) — issue tracker、标签、领域文档
- [v0.1.0 spec 与 tickets](process/spec-v1.md) — spec #1、11 张子 issue 与阻塞边
- [v0.1.0 实现与验收](process/implementation.md) — 提交范围、两个入口、真实仓库冒烟、用户故事逐段结论
- [发版节奏](process/release-cadence.md) — 什么时候发版、怎么定版本号

## 未决

暂无。v0.1.0 已实现并完成自用验收；深色截图、实机点击和限流等未覆盖项记录在[实现与验收](process/implementation.md)。
