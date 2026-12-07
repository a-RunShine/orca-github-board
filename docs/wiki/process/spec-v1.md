# v0.1.0 spec 与 tickets

2026-12-07：v0.1.0 spec 发布为 [issue #1](https://github.com/a-RunShine/orca-github-board/issues/1)，标签 `ready-for-agent`。spec 覆盖问题、方案、用户故事、实现决定、测试决定、范围和备注。

2026-12-07：按 `to-tickets` 拆成 11 张 tracer-bullet tickets，全部是 #1 的子 issue，带 `ready-for-agent` 和原生 blocked-by 边：

| Ticket | 标题 | Blocked by |
|---|---|---|
| [#2](https://github.com/a-RunShine/orca-github-board/issues/2) | 插件骨架与两个入口 | 无 |
| [#3](https://github.com/a-RunShine/orca-github-board/issues/3) | 工作区仓库、token 与真实数据 | #2 |
| [#4](https://github.com/a-RunShine/orca-github-board/issues/4) | Issue 视图：依赖树 | #3 |
| [#5](https://github.com/a-RunShine/orca-github-board/issues/5) | Issue 视图：聚焦 | #4 |
| [#6](https://github.com/a-RunShine/orca-github-board/issues/6) | PR 视图：依赖树 | #3 |
| [#7](https://github.com/a-RunShine/orca-github-board/issues/7) | PR 视图：聚焦与回退 | #6 |
| [#8](https://github.com/a-RunShine/orca-github-board/issues/8) | 视图互通与布局记忆 | #4, #5, #6, #7 |
| [#9](https://github.com/a-RunShine/orca-github-board/issues/9) | 刷新、缓存与过期状态 | #3 |
| [#10](https://github.com/a-RunShine/orca-github-board/issues/10) | 错误、仓库选择器与设置 | #3 |
| [#11](https://github.com/a-RunShine/orca-github-board/issues/11) | 窄栏适配、深色主题与截图验收 | #4, #5, #6, #7 |
| [#12](https://github.com/a-RunShine/orca-github-board/issues/12) | 安装、真实仓库冒烟与 v0.1.0 验收 | #8, #9, #10, #11 |

2026-12-07：唯一的测试缝是 worker 的 `board.get` 请求：喂合成 GitHub fixture，断言看板模型；UI 用截图验收。细节见 spec 的 Testing Decisions。

2026-12-07：实现尚未开始。 frontier 是 #2（无阻塞）。

2026-12-07：T1–T11 全部实现并合入 `integration/github-board-v1`；验收记录见[实现与验收](implementation.md)。
