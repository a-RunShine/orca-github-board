# I wanna see the issues! — Wiki

本 wiki 记录这个项目的决定、调研和未决问题。所有结论都带日期；代码相关结论带提交号。来源（issue、调研、对话）只引用，不复制。

## 当前状态

2026-12-12：局部关系图真实语义打磨（`integration/spec-47-ux-upgrades` 未提交）：父级归属从上游被阻堆里拆出，顶部单独一条**所属父级**（芯片保留 `ghb-drawer-rel-chip` / `data-band="upstream"` / `data-edge="hard"`，边数不变，抽屉内跳转与历史不变）；上下游按“关系组 → 编号”稳定排序；已关闭节点降透明度 + 删除线 + `✓`；下游 PR 紫色调、软关系虚线边框；窄栏（约 340–420px）快搜可收缩、已关闭下拉限宽，换行无横向溢出；波次/分组折叠箭头统一 22px 宽、组头统一居中对齐；关系图展开/折叠保留滚动位置、`overscroll-behavior: contain` 防抖动。

2026-12-12：spec #47（子 issue #48–#51）在 `integration/spec-47-ux-upgrades` 完成：#48 领域文档沉淀与按工作区隔离会话状态（抽屉快照/搜索词/已关闭范围/折叠分组）；#49 执行顺序波次阶梯缩进与依赖树/波次双布局分组折叠（默认展开）；#50 看板关键词快搜（本地过滤）与已关闭四档范围（仅开放 / 近 7 天 / 近 30 天 / 全部）；#51 详情抽屉顶部固定区升级与 1 跳局部关系图（上游/当前/下游三列，硬实软虚，仓内跳转走历史栈，跨仓外部打开）。基线为 PR #46 `fae93e7`（spec #40 详情抽屉与 PR 轻量评审）。术语表新增**局部关系图**并同步**详情抽屉**定义，决策见 [ADR-0009](../adr/0009-wave-stepped-indent-and-workspace-state.md)（取代 ADR-0006 的左对齐规则线，改用带上限阶梯缩进 + 按工作区隔离会话状态）。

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
