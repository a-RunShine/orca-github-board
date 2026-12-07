# Orca GitHub 关系看板

一个 Orca 插件：把 GitHub issue 与 PR 之间的关系显式画出来，而不是平铺成互不相干的卡片。

- 当前阶段：设计已定，待写 spec 和 tickets
- 项目 wiki（决定与调研索引）：[`docs/wiki/`](docs/wiki/index.md)
- 调研笔记：[`docs/research/`](docs/research/)
- 原型：[`prototype/`](prototype/)
- 项目约定：[`AGENTS.md`](AGENTS.md)

## 关系范围（当前决定）

第一版只展示 GitHub 原生记录的关系：

- 父子 issue（sub-issues）
- 阻塞 / 被阻塞（issue dependencies）
- PR 关闭的 issue（closing references）
- PR 套 PR（stacked PRs）
- 重复 / 相关（duplicate / relates-to），以虚线区分

同一里程碑、同标签、同负责人等间接关系不画线，避免噪声。第一版只读。
