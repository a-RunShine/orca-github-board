# 项目一句话与当前阶段

2026-12-07：用户提出要做一个 Orca 插件，是一个「优化过的 GitHub 看板」。痛点是 issue 和 PR 都平铺并排，彼此的关系看不出来；希望把 issue ↔ issue、PR ↔ issue、PR ↔ PR 的关系显式呈现。

2026-12-07：定下的边界：

- 先自用，不先做发布、登录引导、多账号。
- 第一版一次看一个仓库，不跨仓库。
- 第一版只读；点卡片跳回 GitHub 操作。
- 形态是 Orca 插件，不是独立网页。

2026-12-07：项目仓库为公开仓库 `a-RunShine/orca-github-board`，本地工作区 `/Users/sunshine/orca/workspaces/orca-github看板/起源`。

2026-12-07：当前阶段是产品设计与 UI 原型；实现尚未开始。

2026-12-07：设计树已清空。UI 形态定在 `prototype/index.html` 的 B 和 C 两种布局，Issue / PR 分成两个视图，每个视图都能切两种布局；入口是编辑器标签页为主、右侧栏为辅。下一步是写 spec 和 tickets，实现仍未开始。

2026-12-07：v0.1.0 spec 发布为 [issue #1](https://github.com/a-RunShine/orca-github-board/issues/1)，拆成 11 张子 issue（#2–#12），带原生阻塞边。实现仍未开始，frontier 是 #2。

2026-12-07：v0.1.0 实现完成并通过自用验收；两个入口、真实仓库和截图都跑通，记录见[实现与验收](../process/implementation.md)。

2026-12-08：为通过社区目录审核（[issue #29](https://github.com/a-RunShine/orca-github-board/issues/29)），v0.2.5 把显示名改为 `I wanna see the issues! (unofficial)` 并在描述和 README 里写明非官方；同时把安装包从 8.1 MB 压到约 1.3 MB。目录状态见 [wiki 首页](../index.md) 的「当前状态」。

2026-12-08：发布后收尾：v0.2.5 已合并进 `main`（`e8be374`），本地分支已删；仓库 About 同步改成「非官方 Orca 插件：把 GitHub issue / PR 之间的显式关系画出来。」。

相关：[关系范围](../decisions/relationship-scope.md)、[仓库绑定](../decisions/repo-binding.md)、[只读第一版](../decisions/read-only-v1.md)、[UI 形态](../decisions/ui-shape.md)。
