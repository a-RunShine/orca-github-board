# 仓库绑定

2026-12-07：用户确认，看板应自动认「当前所在的 Orca 工作区」对应的 GitHub 仓库，不需要每次手动选。入口是工作区里的标签页或面板。

2026-12-07：当前工作区不是 GitHub 仓库时，给一个仓库选择器兜底。

2026-12-07：技术上可行：Orca 的 worker 可以读 `workspace.readContext` / `workspace.list` 拿到工作区路径，再从该路径的 git remote 推导仓库。见 [Orca 插件能力](../subsystems/orca-plugin-sdk.md)。

2026-12-07：第一版一次只看一个仓库，不做跨仓库聚合。
