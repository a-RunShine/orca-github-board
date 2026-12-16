# Issue 关系视图

Issue 视图把 issue 按父级/epic 组织成关系图，提供依赖树、聚焦、执行顺序三种布局；宽页依赖树还能显示关系线、依赖轨道和钉住行，分组可折叠并记住折叠状态。

## Sub-features

- `issue-tree`：依赖树按 epic/父级分组，行内显示编号、标题、标签、负责人、工作状态、阻塞/重复/相关芯片、关联 PR 芯片和子项进度。
- `issue-focus`：聚焦布局把当前 issue 放在中间，列出上游阻塞、下游被阻塞、关联 PR，并带焦点历史和小地图。
- `issue-order`：执行顺序按阻塞关系分波次，保留 epic 分组、跨 epic 阻塞、阻塞环提示，分组可折叠。
- `issue-lines`：宽页依赖树打开「显示关系线」后画出当前行/钉住行的入边和出边，非活跃行淡出。
- `issue-rail`：宽页依赖树打开「依赖轨道」后右侧显示所有阻塞边的分道线与箭头，悬停/钉住行高亮对应边。
- `issue-pin`：点击行内「钉住 #N」把该行关系线保持常显，再点取消钉住。
- `issue-group-collapse`：点击分组折叠按钮收起/展开该分组。

## How to get to it (user POV)

- 在 Orca 编辑器打开命令面板执行「打开 issue 看板」，或打开 `.orca/board.ghboard` 标签页（主入口，全宽）。
- 在 Orca 右侧栏点「I wanna see the issues!」图标打开面板（辅助入口，窄栏）。
- 顶栏点视图 `Issue`，再点布局 `依赖树` / `聚焦` / `执行顺序`。
- 宽页（≥900px）依赖树下勾选 `显示关系线` 或 `依赖轨道`；点行尾 `聚焦` 进入聚焦布局；点行内 `钉住 #106` 钉住关系线。
- 点分组标题前的 `折叠 <组名>` / `展开 <组名>` 按钮切换折叠；带根 issue 的 epic 分组该按钮是 `button.ghb-group-chevron`，孤儿分组则是整个 `[role=button]` 分组头（title 为 `折叠该分组`/`展开该分组`）。

## Driving it with board-harness

Preconditions:

- 已完成 `launch` 且 `$H doctor` 输出 `doctor: healthy`（示例数据默认开启，Issues 13 个、PR 6 个）。
- 命令均在仓库根目录执行，`H=.claude/skills/verify-github-board/scripts/board-harness.sh`。

- **打开依赖树（主入口编辑器证据）。** 运行 `$H set-worker board.setUiState '{"view":"issue","issueLayout":"tree","issueLines":false,"issueRail":false,"issuePinned":null}'`，再运行 `$H shoot issue-tree 1200 --editor`（主入口编辑器页，1200px 宽）。截图顶部 `Issue` 和 `依赖树` 为选中态；正文出现分组 `工作区与仓库绑定`、`关系视图`、`未归入 epic`，行内可见 `#101`…`#113`、标签色点、`#201` 等关联 PR 芯片和阻塞芯片。需要辅助面板对照时再运行 `$H shoot issue-tree-panel 1200`。
- **核对模型数据。** 运行 `$H set-worker board.setUiState '{"view":"issue","issueLayout":"tree"}'`；再运行 `$H set-worker board.get '{}'`，然后运行 `jq -e '.result.result.model | (.demo == true) and (.issues | map(.number) | (index(101) != null and index(113) != null)) and (.edges | length) > 0' "$($H evidence-dir)/board.get.json"`。退出码 0，`board.get.json` 保存完整模型。
- **打开聚焦布局。** 运行 `$H set-worker board.setUiState '{"view":"issue","issueLayout":"focus","focus":{"issue":108}}'`，再运行 `$H shoot issue-focus-108 1200`。截图中心卡片标题为 `#108`、`聚焦布局`，上游显示 `#105`，下游显示 `#109 视图互通`，尾部关联显示 `#204`/`#205`，底部有 `13 个节点` 小地图。
- **打开执行顺序。** 运行 `$H set-worker board.setUiState '{"view":"issue","issueLayout":"order"}'`，再运行 `$H shoot issue-order 1200`。截图出现 `工作区与仓库绑定`、`关系视图`、`未归入 epic` 三个区块，每组有 `N 波 / N 项` 摘要、波次编号圆点和横向阶梯行；800px 高面板截到前两组和 `未归入 epic` 开头（可见 `#113`、`#109`，阻塞环提示位于区块更下方，需滚动查看，静态面板截图可能截断）。
- **显示关系线并钉住行。** 运行 `$H set-worker board.setUiState '{"view":"issue","issueLayout":"tree","issueLines":true,"issueRail":false,"issuePinned":106}'`，再运行 `$H shoot issue-lines-pinned-106 1200`。截图中 `#106` 行显示 `已钉住`；`#102` 到 `#106` 的入边为红色、`#106` 到 `#107` 的出边为蓝色，其余行淡出。
- **打开依赖轨道并钉住。** 运行 `$H set-worker board.setUiState '{"view":"issue","issueLayout":"tree","issueLines":true,"issueRail":true,"issuePinned":106}'`，再运行 `$H shoot issue-rail-pinned-106 1200`。截图中依赖树右侧出现独立轨道列，顶部标 `#N`，箭头指向被阻塞行，`#106` 相关边高亮、其余变淡。
- **窄栏不显示轨道/关系线开关。** 运行 `$H set-worker board.setUiState '{"view":"issue","issueLayout":"tree","issueLines":true,"issueRail":true,"issuePinned":null}'`，再运行 `$H shoot issue-tree-narrow 380`。截图无横向溢出，顶栏不出现 `显示关系线`/`依赖轨道`，轨道列隐藏。

## Gotchas

- 视图状态只在面板/编辑器挂载时读一次；直接 `orca plugin shot` 会拍到旧布局或「正在读取工作区…」。始终用 `$H shoot`（默认内部先 `touch src/editor.ts` + `orca plugin dev reload .` + 预热 `board.get`；`--editor` 还会打开 `.orca/board.ghboard` 并等页面就绪）。
- 关系线和依赖轨道只在**宽页（≥900px）的 Issue 依赖树**出现；500/380 宽或聚焦/执行顺序布局都不显示。`--panel` 截图宽度上限是 1191px，传 1200 会显示 1191（`--editor` 是 1200px）。
- `board.setUiState` 的 `focus` 只接受正整数，`{"issue":null}` 不会清除已保存的焦点；切回 `tree` 布局时隐藏聚焦不影响树视图，但不要靠它断言「焦点已清空」。
- 行尾的 `聚焦` 按钮和行本身（打开详情抽屉）是不同入口；命令行状态设置只能证明布局/关系线渲染，不能证明真实点击/悬停/分组折叠。折叠状态没有 `board.setUiState` 字段，需用真实 UI 或现有测试验证；若用 Orca GUI 点击了折叠，截图用 `$H shoot <name> 1200 --no-remount`，不要触发重挂。
- 在 Orca 1.4.310 上编辑器页 `orca plugin shot --editor` 单独调用可能停在「正在读取工作区…」；`$H shoot ... --editor` 已内置预热 `board.get`、打开编辑器和重试，仍失败时才把编辑器入口记为已知覆盖缺口，并说明用的是辅助面板证据。
