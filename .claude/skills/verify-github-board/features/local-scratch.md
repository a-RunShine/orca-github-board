# 本地 `.scratch/` 数据源

本地数据源让用户不连 GitHub，直接查看当前工作区 `.scratch/<功能目录>/` 下的规格/地图文档与 `issues/*.md` 本地议题，按功能目录分组、解析状态/类型/阻塞关系并支持打开原文件。

## Sub-features

- `local-source-toggle`：顶栏数据源分段在 `GitHub` 与 `本地 .scratch/` 间切换；本地模式只显示 Issue 视图并隐藏 PR 与 GitHub 写入口。
- `local-scan`：扫描 `.scratch/<slug>/`；有 `spec.md`/`map.md` 或 `issues/*.md` 的目录成为功能分组，按最近修改时间倒序排列。
- `local-parse`：解析文件名/标题编号（`#01: 标题`）、`Status`、`Type`、`Blocked by` 和 `- [x]` 复选框进度；`resolved/done/closed/wontfix` 视为已关闭，`claimed`/`in-progress` 为进行中，`in-review`/`ready-for-human` 为待评审。
- `local-blockers`：同功能目录内按本地编号解析阻塞关系并画入依赖树/执行顺序；跨功能目录不互连。
- `local-feature-filter`：下拉 `筛选功能目录` 只在本地模式出现，按 `feature:<slug>` 过滤看板。
- `local-open`：点击本地议题行或 `打开文件` 用编辑器打开对应 `.md`；分组文档按钮打开 `spec.md`/`map.md`。
- `local-empty`：当前工作区没有 `.scratch/` 议题时显示引导空状态。

## How to get to it (user POV)

- 在仓库工作区创建 `.scratch/<功能目录>/spec.md`（或 `map.md`）和/或 `.scratch/<功能目录>/issues/NN-标题.md`。
- 打开看板面板/编辑器，在顶栏数据源分段点 `本地 .scratch/`；面板按当前工作区读取本地文件。
- 在 Issue 视图查看按功能目录分组的议题；用顶栏 `筛选功能目录` 下拉选择某个目录；点行打开本地 `.md`；点分组头的文档按钮打开 `spec.md`/`map.md`。

## Driving it with board-harness

Preconditions:

- 已完成 `launch` 且 `$H doctor` 输出 `doctor: healthy`。
- 本地模式读取 **Orca 当前聚焦工作区** 的 `.scratch/`；确认 Orca 当前工作区就是本仓库工作区，不要在共享 Orca 上为验证切换别人正在用的工作区。若当前聚焦的不是本工作区，本旅程前置条件不满足，报告跳过并写明原因。
- 命令从仓库根目录执行，`H=.claude/skills/verify-github-board/scripts/board-harness.sh`。

- **准备临时 fixture。** 运行 `$H create-local-fixture`（不要手写带字面 `\n` 的单行内容）。它会创建三个带真实换行的文件并记录到证据目录 `local-fixture.json`，供 Cleanup 自动删除；若 `.scratch/verify-ghb` 已存在会拒绝覆盖：
  - `.scratch/verify-ghb/issues/01-base.md`：
    ```markdown
    # 01: 验证基线

    Status: ready-for-agent
    Type: task

    - [x] 准备
    - [ ] 验证
    ```
  - `.scratch/verify-ghb/issues/02-next.md`：
    ```markdown
    # 02: 验证阻塞

    Status: claimed
    Blocked by: #01
    ```
  - `.scratch/verify-ghb/spec.md` 内容为 `# 验证规格` 一行。
- **关闭示例数据并切换本地源。** 运行 `$H set-worker board.setDemo '{"on":false}'`，再运行 `$H set-worker board.setDataSource '{"source":"local"}'`。可观察结果：回复 `result.result.ok == true` 且 `source == "local"`。
- **截取本地看板。** 运行 `$H shoot local-scratch-tree 1000`。截图顶栏 `本地 .scratch/` 选中、`PR` 按钮隐藏；右上仓库名带 `· 本地 .scratch/`；正文分组 `verify-ghb` 显示两行 `#01 验证基线`、`#02 验证阻塞`；`#02` 行显示 `被 #01 阻塞` 芯片；顶栏出现功能目录下拉。
- **核对本地模型。** 运行 `$H set-worker board.get '{"source":"local"}'`，再运行 `jq -e '.result.result.model | (.source == "local") and (.prs | length == 0) and ((.issueGroups | map(.title) | index("verify-ghb")) != null) and (.edges | length == 1)' "$($H evidence-dir)/board.get.json"`。退出码 0。
- **打开本地文件。** 运行 `$H set-worker board.openFile '{"path":".scratch/verify-ghb/issues/01-base.md"}'`。可观察结果：回复 `ok == true`（Orca 编辑器打开该文件，可在界面看到编辑器标签）。
- **恢复。** 最稳妥是运行 `$H cleanup`，它会通过记录的 `local-fixture.json` / `.datasource-touched` 把当前工作区数据源切回 `github` 并删除 `.scratch/verify-ghb`（若 `.scratch` 是本次才创建的空目录也会删掉），同时保留证据。若需要不运行 cleanup 就恢复，则运行 `$H set-worker board.setDataSource '{"source":"github"}'`，然后手动 `rm -rf .scratch/verify-ghb`；确认 `$H evidence-dir` 里的 `local-scratch-tree.png` 和 `board.get.json` 仍在。

## Gotchas

- 示例数据模式开启时 `chooseSource` 直接返回，界面无法切到本地源；必须先把 `board.setDemo {"on":false}`。`launch` 默认开启示例数据，所以本地旅程先关它。
- `.scratch/<功能>/` 只有空目录、或只有非 `spec.md`/`map.md` 且无 `issues/*.md` 时不会出现在看板；文件名/标题编号决定 `displayId`（`#01`），跨功能目录的 `#01` 互不阻塞。
- `Blocked by` 只解析同目录本地编号；`- [x]` 复选框只算进度，不会把 issue 自动标为关闭；关闭必须用 `Status: resolved/done/closed/wontfix`。
- 本地文件修改由 watcher 防抖触发刷新；CLI 写入 fixture 后若截图没更新，重新 `shoot` 会重挂。本地行点击在真实界面打开 `.md`，不会打开详情抽屉。
- 本地模式偏好按工作区 id 存在插件 storage；验证时通过 `$H set-worker` 切换会被记录，`cleanup` 会自动切回 `github`（直接绕过 helper 调用则需手动恢复），否则下次同一工作区打开会停在本地源。
- `launch`/`cleanup` 会覆盖全局插件状态但不会快照运行前的个人偏好；不要把 `.scratch/verify-ghb` 留在仓库里（根 `.gitignore` 不忽略 `.scratch/`，会污染提交），若手动创建而未用 `cleanup` 必须自己删除。
