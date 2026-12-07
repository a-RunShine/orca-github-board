# 界面截图

这些图是用插件的**示例数据**模式拍的，数据全部是合成内容（仓库 `example-org/waypoint`），不是任何真实仓库的 issue 或 PR。界面右上角的「示例数据」徽章就是提示。

宽图按 1200px 拍摄，窄图按 380px 拍摄。截图命令实际报告的宽度是面板内容区宽度（宽图 1191px），高度随面板。

2026-12-07（T11）重拍了全部 11 张：修掉 `box-sizing` 导致的 20px 横向溢出后，跨仓库 chip（如 `other-org/platform#42`）在宽栏和 380px 窄栏里都完整显示，过长时换行或省略，不再被右边缘裁掉。

| 文件 | 视图 | 布局 | 宽度 | 状态 |
| --- | --- | --- | --- | --- |
| `issues-tree-wide.png` | Issue | 依赖树 | 1200 | 默认示例数据，宽页 |
| `issues-tree-narrow.png` | Issue | 依赖树 | 380 | 默认示例数据，窄栏 |
| `issues-focus-wide.png` | Issue | 聚焦 | 1200 | 焦点 #108「聚焦布局」 |
| `issues-focus-narrow.png` | Issue | 聚焦 | 380 | 焦点 #108，单列 |
| `pr-tree-wide.png` | PR | 依赖树 | 1200 | PR 栈 #201 → #203、同 issue 的 #204/#205、独立 PR #206 |
| `pr-tree-narrow.png` | PR | 依赖树 | 380 | 同上，窄栏隐藏评审状态和负责人 |
| `pr-focus-wide.png` | PR | 聚焦 | 1200 | 焦点 #202（栈中间的 PR） |
| `pr-focus-narrow.png` | PR | 聚焦 | 380 | 焦点 #202，单列 |
| `empty.png` | Issue | 依赖树 | 1200 | 示例数据的 `empty` 分支：仓库里没有 issue / PR |
| `error.png` | Issue | 依赖树 | 1200 | 关掉示例数据、没有 token 时的错误状态（token 输入 + gh 同意 + 重试） |
| `stale.png` | Issue | 依赖树 | 1200 | 示例数据的 `stale` 分支：保留上次数据并显示「已过期」 |

空状态用中性虚线框，错误状态用红色左侧边框和红色背景，过期状态用琥珀色左侧边框的横幅，三种状态在视觉上是分开的。

## 主题

这组图都是当时 Orca 的**浅色**主题。拍窄栏时试过 `--theme dark`，但 Orca 窗口处于可见状态，`orca plugin shot` 返回 `themeApplied: false`（原因：窗口可见，不在前台重绘应用），所以没有生成深色截图。深色配色来自样式里的 `html.dark` 变量，没有伪造深色图；把 Orca 窗口隐藏或最小化后，用同样的命令加 `--theme dark` 可以补拍。

## 复现方式

先加载开发插件并批准，然后：

```sh
orca plugin dev request . board.setDemo --data '{"on":true}'
orca plugin dev request . board.setUiState --data '{"view":"issue","issueLayout":"tree","focus":{"issue":108}}'
orca plugin shot local.github-board --panel board --width 1200 --out docs/shots/issues-tree-wide.png
```

对应关系：

- `issues-tree-*`：`view=issue`、`issueLayout=tree`。
- `issues-order-*`（v0.2.0 待补拍）：`view=issue`、`issueLayout=order`。
- `issues-focus-*`：`view=issue`、`issueLayout=focus`、`focus.issue=108`。
- `pr-tree-*`：`view=pr`、`prLayout=tree`。
- `pr-focus-*`：`view=pr`、`prLayout=focus`、`focus.pr=202`。
- `empty.png`：`board.setDemo {"on":true,"variant":"empty"}`。
- `stale.png`：`board.setDemo {"on":true,"variant":"stale"}`。
- `error.png`：`board.setDemo {"on":false}`，再设一个仓库覆盖（`board.setRepoOverride`）但不提供 token。

`board.setUiState` 写的就是界面平时记布局用的同一套 storage 键（`view.active`、`view.issueLayout`、`view.prLayout`、`view.focusIssue`、`view.focusPr`、`view.issueLines`、`view.issueRail`、`view.issuePinned`），没有另一套状态。`view.issueLayout` 可取 `tree`、`focus`、`order`；`view.prLayout` 仍只有 `tree`、`focus`。`view.issueLines`（显示关系线）和 `view.issueRail`（依赖轨道）只在宽页（≥900px）的依赖树里出现，默认都是 `false`。

## 执行顺序（v0.2.0，待补拍）

Issue 视图的第三种布局「执行顺序」用 `issueLayout=order` 复现，示例数据已包含三条以上波次、跨 epic 阻塞、跨仓库阻塞和一条阻塞环。发布验收时需要补拍：

- `issues-order-wide.png`：`view=issue`、`issueLayout=order`，示例数据，1200px。
- `issues-order-narrow.png`：同上，380px。
- `issues-order-cycle.png`：示例数据里成环的「未归入 epic」区块，宽页或聚焦该区块。
- `issues-order-dark.png`：深色主题下的执行顺序，宽页。

## 依赖轨道（v0.2.0，待补拍）

宽页依赖树的「依赖轨道」开关用 `issueRail=true` 复现；窄页（380px）不显示轨道和开关。需要补拍：

- `issues-rail-wide.png`：`view=issue`、`issueLayout=tree`、`issueRail=true`，示例数据，1200px。
- `issues-rail-hover-wide.png`：同上，悬停或聚焦一行（示例数据里可用 `#108`），其余轨道边淡出。
- `issues-rail-dark.png`：深色主题下的依赖轨道，宽页。
- `issues-rail-narrow.png`：`issueRail=true`、380px，确认轨道和开关都不出现、没有横向溢出。
