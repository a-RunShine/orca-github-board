# 界面截图

这些图是用插件的**示例数据**模式拍的，数据全部是合成内容（仓库 `example-org/waypoint`），不是任何真实仓库的 issue 或 PR。界面右上角的「示例数据」徽章就是提示。

宽图按 1200px 请求，窄图按 380px（右侧栏常见宽度用 500px）。面板内容区实际是 1191px，编辑器页就是 1200px。截图统一用 `.orca/board.ghboard` 编辑器标签页拍摄：界面和右侧栏面板是同一套，编辑器页还能指定高度，执行顺序的宽图才能一屏放下所有区块。

2026-12-07（T11）重拍了 v0.1.0 的 11 张：修掉 `box-sizing` 导致的 20px 横向溢出后，跨仓库 chip（如 `other-org/platform#42`）在宽栏和 380px 窄栏里都完整显示，过长时换行或省略，不再被右边缘裁掉。

2026-12-07（v0.2.0）补拍了依赖树 chip、关系线、依赖轨道和执行顺序。这组图是 Orca 当时的**深色**主题；`issues-tree-wide/narrow` 已换成深色新图，其余 v0.1.0 的图仍是浅色。深色是在窗口可见状态下按当前主题拍的（`themeApplied: false`），没有伪造；浅色主题的 v0.2.0 图需要把 Orca 窗口隐藏或最小化后用 `--theme light` 补拍。2026-12-08（v0.2.1）重拍了 `issues-order-*`，这一轮是浅色主题。

2026-12-08（v0.2.5）改名后全部重拍：页头从「GitHub 关系看板」换成 `I wanna see the issues!`，输出也从 PNG 改成 WebP（`cwebp -q 82`）。同版本把 `prototype/shots` 移出了主分支，控制安装包体积。

宽度低于 900px（右侧栏、窄编辑器）时标签不再隐藏：标签放在标题和关系 chip 下面单独一行，用色点 + 文字，和可点的关系 chip 区分；900px 及以上回到标题右侧。代价是有标签的行会多一层，`issues-tree-panel-500.webp` 是 500px 的基准图。

| 文件 | 视图 | 布局 | 宽度 | 状态 |
| --- | --- | --- | --- | --- |
| `issues-tree-wide.webp` | Issue | 依赖树 | 1200 | 默认示例数据，宽页；行内关系 chip，无全局连线 |
| `issues-tree-narrow.webp` | Issue | 依赖树 | 380 | 默认示例数据，窄栏；chip 换行、无横向溢出 |
| `issues-tree-panel-500.webp` | Issue | 依赖树 | 500 | 右侧栏常见宽度：标签在关系 chip 下一行，色点 + 文字，行高相应变高 |
| `issues-focus-wide.webp` | Issue | 聚焦 | 1200 | 焦点 #108「聚焦布局」 |
| `issues-focus-narrow.webp` | Issue | 聚焦 | 380 | 焦点 #108，单列 |
| `issues-lines-wide.webp` | Issue | 依赖树 | 1200 | 打开「显示关系线」，未悬停/钉住 |
| `issues-lines-pinned-wide.webp` | Issue | 依赖树 | 1200 | 钉住 #106：#102 的入边红色、#107 的出边蓝色，其余行淡出 |
| `issues-rail-wide.webp` | Issue | 依赖树 | 1200 | 打开「依赖轨道」，所有阻塞边分道显示，箭头指向被阻塞行 |
| `issues-rail-active-wide.webp` | Issue | 依赖树 | 1200 | 轨道 + 关系线同时打开，钉住 #106；轨道上 #106 的边高亮，其余淡出 |
| `issues-rail-narrow.webp` | Issue | 依赖树 | 380 | `issueRail=true` 但窄栏不显示轨道和开关，无横向溢出 |
| `issues-order-wide.webp` | Issue | 执行顺序 | 1200×1500 | 每个 epic 一个区块；波次编号落在时间轴的圆点上，横线从圆点向右淡出；每行标题下是标签（和外部阻塞 chip）；含跨 epic 和外部阻塞 |
| `issues-order-narrow.webp` | Issue | 执行顺序 | 380 | 同上，编号栏和行内容一起压缩 |
| `issues-order-cycle.webp` | Issue | 执行顺序 | 1200 | 从 `issues-order-wide.webp` 裁出的「未归入 epic」区块：阻塞环提示和同波项 |
| `pr-tree-wide.webp` | PR | 依赖树 | 1200 | PR 栈 #201 → #203、同 issue 的 #204/#205、独立 PR #206 |
| `pr-tree-narrow.webp` | PR | 依赖树 | 380 | 同上，窄栏隐藏评审状态和负责人 |
| `pr-focus-wide.webp` | PR | 聚焦 | 1200 | 焦点 #202（栈中间的 PR） |
| `pr-focus-narrow.webp` | PR | 聚焦 | 380 | 焦点 #202，单列 |
| `empty.webp` | Issue | 依赖树 | 1200 | 示例数据的 `empty` 分支：仓库里没有 issue / PR |
| `error.webp` | Issue | 依赖树 | 1200 | 关掉示例数据、仓库覆盖指向一个不存在的仓库（`example-org/waypoint`）时的「找不到这个仓库」错误 |
| `stale.webp` | Issue | 依赖树 | 1200 | 示例数据的 `stale` 分支：保留上次数据并显示「已过期」 |

空状态用中性虚线框，错误状态用红色左侧边框和红色背景，过期状态用琥珀色左侧边框的横幅，三种状态在视觉上是分开的。

## 没有单独拍的状态

- **依赖树的悬停高亮（原型 A）**：`board.setUiState` 没有「当前悬停行」字段，面板又是 html 面板，`--act` 不能悬停。同一套相关行高亮在 `issues-lines-pinned-wide.webp`（钉住 #106）和 `issues-rail-active-wide.webp` 里可见。
- **浅色主题的 v0.2.0 图**：窗口可见时 `--theme light` 不生效。把 Orca 窗口隐藏或最小化后，用下文的命令加 `--theme light` 可以补拍。

## 复现方式

先加载开发插件并批准，然后：

```sh
orca plugin dev request . board.setDemo --data '{"on":true}'
orca plugin dev request . board.setUiState --data '{"view":"issue","issueLayout":"tree","focus":{"issue":108}}'

# 推荐直接跑脚本：它按 manifest 的 publisher.id 找插件，拍完 PNG 自动转 WebP。
sh scripts/shots.sh issues-tree-wide

# 手动单拍时（编辑器页）：
orca plugin shot "$(jq -r '.publisher + "." + .id' orca-plugin.json)" \
  --editor .orca/board.ghboard --width 1200 --height 889 --out /tmp/shot.png
cwebp -q 82 -metadata none /tmp/shot.png -o docs/shots/issues-tree-wide.webp
```

脚本不生成 `error.webp`：它要关掉示例数据并把仓库覆盖设成一个不存在的仓库，按下面「对应关系」里的说明单独拍。

**改完界面状态要让页面重挂**：`board.setUiState` 只写 storage，已经打开的页面不会重新读取 `view.*`。脚本的做法是先写 state，再 `touch` 源文件并 `dev reload`，让编辑器页重挂后读到新状态；手动拍时也要按这个顺序。

## 宿主行为与故障排查

- **状态只读一次**：界面状态在页面挂载时读入，之后改 storage 不会生效。必须重挂页面，见上一段。
- **面板页会积累**：连续卸载/加载开发插件时，面板页不会释放，宿主的请求配额会被用光，表现为插件自己的「读取仓库失败（too many panel requests）」错误卡。恢复方法：`orca plugin system off && orca plugin system on`。脚本因此统一用编辑器页拍摄。
- **面板不能指定高度**：`--panel` 不接受 `--height`；要把执行顺序这种长页面一屏拍完，只能用 `--editor`。
- **编辑器页不等数据**：`--editor` 只等文档握手和首帧，不等 `board.get`。先 `orca plugin dev request . board.get --data '{}'` 预热 worker，再等几秒拍摄；否则会拍到「正在读取工作区…」。
- **主题**：`--theme light|dark` 只在 Orca 窗口隐藏或最小化时生效，JSON 里的 `themeApplied` / `themeReason` 会说明实际用了哪个主题。
- **判断拍坏了**：错误卡固定出现在正文左上（约 30%–69% 宽、14%–27% 高的一片粉色）；空白加载页的正文区几乎没有深色像素。脚本的 `shot_settled` 就是按这两条重试的。

对应关系：

- `issues-tree-*`：`view=issue`、`issueLayout=tree`。
- `issues-tree-panel-500.webp`：同 `issues-tree-*`，宽度 500px，用来核对右侧栏的标签行。
- `issues-order-*`：`view=issue`、`issueLayout=order`。宽图用编辑器：`orca plugin shot "$(jq -r '.publisher + "." + .id' orca-plugin.json)" --editor .orca/board.ghboard --width 1200 --height 1500`。
- `issues-focus-*`：`view=issue`、`issueLayout=focus`、`focus.issue=108`。
- `issues-lines-*`：`issueLayout=tree`、`issueLines=true`；钉住那张再加 `issuePinned=106`。
- `issues-rail-*`：`issueLayout=tree`、`issueRail=true`；高亮那张再加 `issueLines=true`、`issuePinned=106`。
- `pr-tree-*`：`view=pr`、`prLayout=tree`。
- `pr-focus-*`：`view=pr`、`prLayout=focus`、`focus.pr=202`。
- `empty.webp`：`board.setDemo {"on":true,"variant":"empty"}`。
- `stale.webp`：`board.setDemo {"on":true,"variant":"stale"}`。
- `error.webp`：`board.setDemo {"on":false}`，再把仓库覆盖设成一个不存在的仓库（`board.setRepoOverride {"repo":"example-org/waypoint"}`），看「找不到这个仓库」的错误卡片。

`board.setUiState` 写的就是界面平时记布局用的同一套 storage 键（`view.active`、`view.issueLayout`、`view.prLayout`、`view.focusIssue`、`view.focusPr`、`view.issueLines`、`view.issueRail`、`view.issuePinned`），没有另一套状态。`view.issueLayout` 可取 `tree`、`focus`、`order`；`view.prLayout` 仍只有 `tree`、`focus`。`view.issueLines`（显示关系线）和 `view.issueRail`（依赖轨道）只在宽页（≥900px）的依赖树里出现，默认都是 `false`。

## 执行顺序

Issue 视图的第三种布局「执行顺序」用 `issueLayout=order` 复现。示例数据里，`#101` 和 `#105` 只作为区块标题，波次从各自第 1 波开始；`未归入 epic` 区块含跨 epic 阻塞（#109 被 #108 阻塞）和一条阻塞环（#111 ↔ #112，同一波并显示提示）。

## 依赖轨道

宽页依赖树的「依赖轨道」开关用 `issueRail=true` 复现。轨道用正交分道线画所有阻塞边，链色区分，起点标 `#N`，箭头指向被阻塞行；悬停或钉住一行时只高亮它的边。窄页（380px）不显示轨道和开关。
