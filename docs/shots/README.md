# 界面截图

这些图是用插件的**示例数据**模式拍的，数据全部是合成内容（仓库 `example-org/waypoint`），不是任何真实仓库的 issue 或 PR。界面右上角的「示例数据」徽章就是提示。

宽图按 1200px 拍摄，窄图按 380px 拍摄。截图命令实际报告的宽度是面板内容区宽度（宽图 1191px），高度随面板；执行顺序的宽图用自定义编辑器按 1200×1500 拍，才能一屏放下所有区块。

2026-12-07（T11）重拍了 v0.1.0 的 11 张：修掉 `box-sizing` 导致的 20px 横向溢出后，跨仓库 chip（如 `other-org/platform#42`）在宽栏和 380px 窄栏里都完整显示，过长时换行或省略，不再被右边缘裁掉。

2026-12-07（v0.2.0）补拍了依赖树 chip、关系线、依赖轨道和执行顺序。这组图是 Orca 当时的**深色**主题；`issues-tree-wide/narrow` 已换成深色新图，其余 v0.1.0 的图仍是浅色。深色是在窗口可见状态下按当前主题拍的（`themeApplied: false`），没有伪造；浅色主题的 v0.2.0 图需要把 Orca 窗口隐藏或最小化后用 `--theme light` 补拍。2026-12-08（v0.2.1）重拍了 `issues-order-*`，这一轮是浅色主题。

宽度低于 900px（右侧栏、窄编辑器）时标签不再隐藏：标签放在标题和关系 chip 下面单独一行，用色点 + 文字，和可点的关系 chip 区分；900px 及以上回到标题右侧。代价是有标签的行会多一层，`issues-tree-panel-500.png` 是 500px 的基准图。

| 文件 | 视图 | 布局 | 宽度 | 状态 |
| --- | --- | --- | --- | --- |
| `issues-tree-wide.png` | Issue | 依赖树 | 1200 | 默认示例数据，宽页；行内关系 chip，无全局连线 |
| `issues-tree-narrow.png` | Issue | 依赖树 | 380 | 默认示例数据，窄栏；chip 换行、无横向溢出 |
| `issues-tree-panel-500.png` | Issue | 依赖树 | 500 | 右侧栏常见宽度：标签在关系 chip 下一行，色点 + 文字，行高相应变高 |
| `issues-focus-wide.png` | Issue | 聚焦 | 1200 | 焦点 #108「聚焦布局」 |
| `issues-focus-narrow.png` | Issue | 聚焦 | 380 | 焦点 #108，单列 |
| `issues-lines-wide.png` | Issue | 依赖树 | 1200 | 打开「显示关系线」，未悬停/钉住 |
| `issues-lines-pinned-wide.png` | Issue | 依赖树 | 1200 | 钉住 #106：#102 的入边红色、#107 的出边蓝色，其余行淡出 |
| `issues-rail-wide.png` | Issue | 依赖树 | 1200 | 打开「依赖轨道」，所有阻塞边分道显示，箭头指向被阻塞行 |
| `issues-rail-active-wide.png` | Issue | 依赖树 | 1200 | 轨道 + 关系线同时打开，钉住 #106；轨道上 #106 的边高亮，其余淡出 |
| `issues-rail-narrow.png` | Issue | 依赖树 | 380 | `issueRail=true` 但窄栏不显示轨道和开关，无横向溢出 |
| `issues-order-wide.png` | Issue | 执行顺序 | 1200×1500 | 每个 epic 一个区块；波次编号落在时间轴的圆点上，横线从圆点向右淡出；每行标题下是标签（和外部阻塞 chip）；含跨 epic 和外部阻塞 |
| `issues-order-narrow.png` | Issue | 执行顺序 | 380 | 同上，编号栏和行内容一起压缩 |
| `issues-order-cycle.png` | Issue | 执行顺序 | 1200 | 从 `issues-order-wide.png` 裁出的「未归入 epic」区块：阻塞环提示和同波项 |
| `pr-tree-wide.png` | PR | 依赖树 | 1200 | PR 栈 #201 → #203、同 issue 的 #204/#205、独立 PR #206 |
| `pr-tree-narrow.png` | PR | 依赖树 | 380 | 同上，窄栏隐藏评审状态和负责人 |
| `pr-focus-wide.png` | PR | 聚焦 | 1200 | 焦点 #202（栈中间的 PR） |
| `pr-focus-narrow.png` | PR | 聚焦 | 380 | 焦点 #202，单列 |
| `empty.png` | Issue | 依赖树 | 1200 | 示例数据的 `empty` 分支：仓库里没有 issue / PR |
| `error.png` | Issue | 依赖树 | 1200 | 关掉示例数据、没有 token 时的错误状态（token 输入 + gh 同意 + 重试） |
| `stale.png` | Issue | 依赖树 | 1200 | 示例数据的 `stale` 分支：保留上次数据并显示「已过期」 |

空状态用中性虚线框，错误状态用红色左侧边框和红色背景，过期状态用琥珀色左侧边框的横幅，三种状态在视觉上是分开的。

## 没有单独拍的状态

- **依赖树的悬停高亮（原型 A）**：`board.setUiState` 没有「当前悬停行」字段，面板又是 html 面板，`--act` 不能悬停。同一套相关行高亮在 `issues-lines-pinned-wide.png`（钉住 #106）和 `issues-rail-active-wide.png` 里可见。
- **浅色主题的 v0.2.0 图**：窗口可见时 `--theme light` 不生效。把 Orca 窗口隐藏或最小化后，用下文的命令加 `--theme light` 可以补拍。

## 复现方式

先加载开发插件并批准，然后：

```sh
orca plugin dev request . board.setDemo --data '{"on":true}'
orca plugin dev request . board.setUiState --data '{"view":"issue","issueLayout":"tree","focus":{"issue":108}}'
orca plugin shot local.github-board --panel board --width 1200 --out docs/shots/issues-tree-wide.png
```

**改完界面状态要重挂面板**：`board.setUiState` 只写 storage，已经打开的面板不会重新读取 `view.*`。截图前先 `orca plugin dev unload <dir> && orca plugin dev load <dir>`，或者用编辑器标签页（它会重新加载）。否则会拍到上一次的状态。

对应关系：

- `issues-tree-*`：`view=issue`、`issueLayout=tree`。
- `issues-tree-panel-500.png`：同 `issues-tree-*`，宽度 500px，用来核对右侧栏的标签行。
- `issues-order-*`：`view=issue`、`issueLayout=order`。宽图用编辑器：`orca plugin shot local.github-board --editor .orca/board.ghboard --width 1200 --height 1500`。
- `issues-focus-*`：`view=issue`、`issueLayout=focus`、`focus.issue=108`。
- `issues-lines-*`：`issueLayout=tree`、`issueLines=true`；钉住那张再加 `issuePinned=106`。
- `issues-rail-*`：`issueLayout=tree`、`issueRail=true`；高亮那张再加 `issueLines=true`、`issuePinned=106`。
- `pr-tree-*`：`view=pr`、`prLayout=tree`。
- `pr-focus-*`：`view=pr`、`prLayout=focus`、`focus.pr=202`。
- `empty.png`：`board.setDemo {"on":true,"variant":"empty"}`。
- `stale.png`：`board.setDemo {"on":true,"variant":"stale"}`。
- `error.png`：`board.setDemo {"on":false}`，再设一个仓库覆盖（`board.setRepoOverride`）但不提供 token。

`board.setUiState` 写的就是界面平时记布局用的同一套 storage 键（`view.active`、`view.issueLayout`、`view.prLayout`、`view.focusIssue`、`view.focusPr`、`view.issueLines`、`view.issueRail`、`view.issuePinned`），没有另一套状态。`view.issueLayout` 可取 `tree`、`focus`、`order`；`view.prLayout` 仍只有 `tree`、`focus`。`view.issueLines`（显示关系线）和 `view.issueRail`（依赖轨道）只在宽页（≥900px）的依赖树里出现，默认都是 `false`。

## 执行顺序

Issue 视图的第三种布局「执行顺序」用 `issueLayout=order` 复现。示例数据里，`#101` 和 `#105` 只作为区块标题，波次从各自第 1 波开始；`未归入 epic` 区块含跨 epic 阻塞（#109 被 #108 阻塞）和一条阻塞环（#111 ↔ #112，同一波并显示提示）。

## 依赖轨道

宽页依赖树的「依赖轨道」开关用 `issueRail=true` 复现。轨道用正交分道线画所有阻塞边，链色区分，起点标 `#N`，箭头指向被阻塞行；悬停或钉住一行时只高亮它的边。窄页（380px）不显示轨道和开关。
