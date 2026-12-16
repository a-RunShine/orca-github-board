# PR 关系视图

PR 视图把同一仓库的 PR 按 PR 栈、共同关联 issue 和独立 PR 分组，提供依赖树与聚焦两种布局，展示草稿/开放/评审/合并/关闭状态、评审状态和关闭 issue 的芯片。

## Sub-features

- `pr-tree`：PR 依赖树按 `PR 栈 #A → #C`、`关联 issue #N`、`独立 PR` 分组，栈内行缩进并用连线表示相邻栈关系。
- `pr-focus`：PR 聚焦布局显示上游/焦点/下游 PR、关联 issue 芯片、栈关系和小地图，可重置焦点。
- `pr-status`：每行显示 PR 状态徽标与评审状态徽标；草稿、评审中、合并、关闭等来自模型。
- `pr-issue-chip`：PR 行上的 `关闭 #N` 芯片展示该 PR 关闭的 issue；Issues 视图里的关联 PR 芯片可跳到 PR 抽屉。
- `pr-open-drawer`：点击 GitHub 模式 PR 行打开 PR 详情抽屉（见详情抽屉功能）。

## How to get to it (user POV)

- 打开右侧栏面板或编辑器看板，在顶栏视图分段点 `PR`。
- 点布局 `依赖树` 或 `聚焦`；点行尾 `聚焦` 进入该 PR 的聚焦布局；直接点 PR 行打开 PR 详情抽屉。
- PR 行上可点 `关闭 #N` 芯片查看对应 issue，或点栈内上下 PR 邻接卡片移动焦点。

## Driving it with board-harness

Preconditions:

- 已完成 `launch` 且 `$H doctor` 输出 `doctor: healthy`（示例数据默认开启）。
- 命令从仓库根目录执行，`H=.claude/skills/verify-github-board/scripts/board-harness.sh`。

- **打开 PR 依赖树。** 运行 `$H set-worker board.setUiState '{"view":"pr","prLayout":"tree"}'`，再运行 `$H shoot pr-tree 1200`。截图顶栏 `PR` 和 `依赖树` 为选中态；正文包含分组 `PR 栈 #201 → #203`（行 `#201`、`#202`、`#203`，栈内缩进并带栈连线）、`关联 issue #108`（`#204`、`#205`）、`独立 PR`（`#206`）；行内有状态徽标、评审徽标和 `关闭 #N` 芯片。
- **核对 PR 模型。** 运行 `$H set-worker board.get '{}'`，再运行 `jq -e '.result.result.model.prs | (map(.number) | (index(201) != null and index(202) != null and index(203) != null and index(204) != null and index(205) != null and index(206) != null)) and (map(select(.number == 201 and .reviewState == "approved")) | length == 1) and (map(select(.number == 202 and .status == "draft")) | length == 1)' "$($H evidence-dir)/board.get.json"`。退出码 0；同时模型 `prGroups` 的标题与截图三个分组一致。
- **打开 PR 聚焦布局。** 运行 `$H set-worker board.setUiState '{"view":"pr","prLayout":"focus","focus":{"pr":202}}'`，再运行 `$H shoot pr-focus-202 1200`。截图中心卡片为 `#202`、`仓库覆盖与选择器`，上游显示 `#201`，下游显示 `#203`，尾部关联 issue 显示 `#103`；顶部面包屑是 `关系图 › #202` 和 `重置焦点` 按钮，底部小地图标签是 `小地图 6 个 PR`。
- **窄栏压缩。** 运行 `$H set-worker board.setUiState '{"view":"pr","prLayout":"tree"}'`，再运行 `$H shoot pr-tree-narrow 380`。截图窄栏隐藏负责人/评审状态等次要信息，保留 PR 编号、标题、状态和芯片，无横向溢出。

## Gotchas

- `board.setUiState` 的 `prLayout` 只接受 `tree` 或 `focus`；`focus.pr` 只接受正整数，没有清空焦点的字段。
- 示例数据里的 PR 结构固定：栈是 `#201 → #202 → #203`，同 issue 组是 `#204`/`#205`（都关闭 `#108`），独立 PR 是 `#206`；用其他编号断言前先读 `prs`。
- 示例数据模式只验证关系渲染；PR 行的真实点击打开抽屉、行内评审写操作需要真实 GitHub token，见 [详情抽屉](./detail-drawer.md)。
- 面板截图不支持 `--act`，不能通过 CLI 真实点击 PR 行或 `聚焦` 按钮；布局与焦点用 `board.setUiState` 驱动，真实点击路径未验证时在报告里注明。PR 分组选择器是 `.ghb-pr-group[data-kind]`（`data-pr` 只挂在 `.ghb-pr-row` 上）。
