---
name: verify-github-board
description: 在 Orca 里验证「I wanna see the issues!」插件（a-runshine.github-board，issue/PR 关系看板，含编辑器标签页与右侧栏面板）的真实行为。用于证明看板视图、示例数据、本地 .scratch/ 数据源、详情抽屉与筛选等用户功能；需要启动插件、检查实例是否可驱动、截取真实界面或读取 worker 模型时使用。
---

# 验证「I wanna see the issues!」

这个插件没有独立网页或常驻端口：它由 Orca 桌面应用承载，包含一个 trusted worker（`src/worker/main.ts`）、一个右侧栏 HTML 面板（`src/panel.ts`）和一个 `.ghboard` 自定义编辑器（`src/editor.ts`）。验证通过仓库已有的 Orca 插件 CLI 完成：worker 用 `orca plugin dev request` 调与面板相同的 `plugin.request` 桥，界面用 `orca plugin shot --panel board` 让 Orca 真实渲染并截图。

下文命令都从仓库根目录执行，并假设：

```sh
H=.claude/skills/verify-github-board/scripts/board-harness.sh
```

## Launch

首次运行或插件文件/权限变化后，Orca 会要求一次绑定指纹的批准。先运行：

```sh
$H launch
```

如果输出 `verify-board: Orca requires approval ...` 并以退出码 3 结束，按它打印的指纹批准（批准的是当前目录的开发插件，授予 manifest 里声明的内部 worker、读写工作区、自带 storage/secrets/settings 权限）：

```sh
$H launch --approve <上一步打印的 ap1-... 指纹>
```

`launch` 依次执行真实的启动与种子步骤：`orca plugin dev load .` 加载开发插件 → `orca plugin open a-runshine.github-board --panel board` 打开右侧栏面板 → `board.setRepoOverride {"repo":""}` → `board.setDemo {"on":true}`（固定合成数据 `example-org/waypoint`，不联网、不要 token）→ `board.setUiState` 恢复默认 Issue 依赖树 → `touch src/editor.ts` + `orca plugin dev reload .` 重挂面板并预热 worker。退出码 0 且打印 `launched a-runshine.github-board 0.4.0`、`evidence: ...` 即启动完成；面板可用性的确认再用下面的 Doctor。

启动状态：示例数据模式开启，Issue 视图、依赖树布局、仅开放范围，无仓库覆盖。查看现有开发插件列表可运行 `orca plugin list --json`（其中应有 `a-runshine.github-board`、`isDev: true`）。

Teardown 用 Cleanup 一节。一个 Orca 主机上同一个插件 key 只有一个开发目录和一份插件 storage（`demo`、`*.view.*` 等键全局共享）；不要同时跑两个验证实例，也不要在别的验证运行正在使用该插件时对它执行 `launch` 或 `cleanup`。

## Doctor

只读检查当前实例是否值得驱动：

```sh
$H doctor
```

它检查 Orca CLI 可达、插件是已加载的开发插件且状态为 `running`/`idle`、加载版本与 `orca-plugin.json` 一致（当前 0.4.0）、manifest 校验通过、worker 的 `board.get {}` 返回示例仓库 `example-org/waypoint` 的完整模型（有 issue、PR、关系边），并运行 `orca plugin test .` 与 `orca plugin check .`。最后一行必须是 `doctor: healthy`，退出码 0。任何一项 `FAIL` 时不要继续驱动：未加载/版本不符就重新 `launch`，测试或静态检查失败先修仓库，示例数据不对重新 `launch`。

## Drive

稳定入口和句柄（都来自真实界面）：

- 入口：右侧栏面板（`--panel board`，同一套界面，宽度可调）；编辑器入口的指针文件是 `.orca/board.ghboard`，打开命令为 `orca plugin open a-runshine.github-board --editor .orca/board.ghboard`。
- 顶栏：数据源分段 `role=group aria-label="数据源"`（按钮 `GitHub` / `本地 .scratch/`）；视图 `aria-label="视图"`（`Issue` / `PR`）；布局 `aria-label="布局"`（`依赖树` / `聚焦` / `执行顺序`）；搜索框 `aria-label="按编号或标题筛选"`；清空搜索按钮 `aria-label="清空搜索"`；已关闭范围组 `aria-label="已关闭范围"`（按钮 `仅开` `3天` `7天` `30天` `全`）；开关 `aria-label="显示关系线"`、`aria-label="依赖轨道"`；刷新按钮 `aria-label="刷新"`；示例徽章文字 `示例数据`。
- Issue 行：`.ghb-issue-row[data-issue="106"]`（`role=button`，`aria-label` 为「`#106 Issue 依赖树，待办`」）；行内芯片 `.ghb-pr-chip`、`.ghb-rel-in`、`.ghb-rel-out`、`.ghb-rel-soft`；按钮 `聚焦`、`钉住 #106 的关系线`（钉住后文字 `已钉住`）；分组折叠按钮 `.ghb-group-chevron`（`aria-label` 为 `折叠 <组名>` / `展开 <组名>`）。
- 执行顺序行：`.ghb-wave-row[data-issue="109"]`（`aria-label` 末尾带 `第 N 波`）；波次区块 `.ghb-wave`，波次编号 `.ghb-wave-num`；分组 `.ghb-wave-group`。
- PR 行：`.ghb-pr-row[data-pr="202"]`（`aria-label` 为「`#202 仓库覆盖与选择器，草稿，未评审`」）；PR 分组 `.ghb-pr-group[data-pr]`；聚焦按钮 `.ghb-pr-focus-btn`；关联 issue 芯片 `.ghb-pr-chip--issue`（文字 `关闭 #108`）。
- 详情抽屉：`aside.ghb-drawer[role="dialog"]`（`aria-label` 为 `Issue #N 标题 详情` 或 `PR #N 标题 详情`）；标签页 `role=tab`（`正文` / `讨论` / `改动文件`）；关闭 `aria-label="关闭详情抽屉"`；关系图 `aria-label="局部关系图"`；评论框 `aria-label="发表评论"`、按钮 `发送评论`；评审组 `role=radiogroup aria-label="评审结论"`（`Approve` / `Request Changes` / `Comment`）、总评 `aria-label="评审总评"`、按钮 `提交评审`。
- 本地模式：功能目录下拉 `aria-label="筛选功能目录"`；组文档按钮 `aria-label="打开 spec.md（.scratch/<功能>/spec.md）"`；本地行是 `#NN 标题，<状态>`。

驱动约定：界面在挂载时**只读一次** storage，所以任何 `board.setUiState` / `board.setDemo` / `board.setDataSource` 之后都必须重挂页面再截图。辅助脚本的 `shoot` 已自动完成「`touch src/editor.ts` → `orca plugin dev reload .` → 预热 `board.get` → `orca plugin shot --panel board --width <px>` → 重试到非加载页且无错误」，不要跳过它直接 `orca plugin shot`，否则容易拍到旧状态或「正在读取工作区…」。

## Evidence

每次 `launch` 在 `.orca/verify/<run-id>/` 建一个证据目录（当前目录用 `$H evidence-dir` 打印；`RUN_ID=... $H launch` 可固定名字）。该目录在 `.orca/` 下，已被根 `.gitignore` 忽略，不要提交。`shoot <name> [width]` 写入：

- `.orca/verify/<run-id>/<name>.png`：Orca 真实绘制的面板截图；
- `.orca/verify/<run-id>/<name>.json`：`orca plugin shot --json` 的元数据（宽度、`errors: []`、`settled: true`）；
- `set-worker <method> <json>` 把 worker 回复写入 `.orca/verify/<run-id>/<method>.json`（`board.get.json` 是完整模型）；
- `launch-*.json`、`session.json`、`cleanup.log` 记录启动与清理。

证明标准：

1. 走真实用户路径：用铺好的示例数据或本地 fixture，通过面板/编辑器实际渲染的界面截图证明可见结果；worker 请求只用于观察同一份模型与副作用。
2. 同时留下「动作」和「结果」：先记录写入的状态或请求回复 JSON，再截图结果状态；不要只截最终画面。
3. 核对副作用：模型 JSON 里的 issue/PR 编号、分组、边、`demo`/`stale`/`source` 字段要与截图对应；真实评论/评审必须重新读取详情或 GitHub 页面确认已落库，不能只看按钮变灰。
4. 示例数据模式是产品自带模式，用它可以不联网验证渲染与关系模型；它不证明真实 GitHub 拉取、token 权限或写操作成功。
5. 命令行无法真实点击 HTML 面板（`orca plugin shot --act` 明确拒绝 HTML 面板）；`board.setUiState` / `board.setDemo` / `board.setRepoOverride` 是仓库截图流程一直在用的正式写状态入口，写入的就是界面自己用的 storage 键。只能通过真实点击/键盘完成的路径（详情抽屉打开、搜索框输入、已关闭范围按钮、分组折叠）若未用 Orca GUI 驱动，报告为未验证并写明原因，不要用状态设置伪装成已点击验证。

## Cleanup

```sh
$H cleanup
```

它会：把示例数据关掉（`board.setDemo {"on":false}`）、UI 状态恢复默认（Issue / 依赖树 / 无关系线、无轨道、无钉住）、清空仓库覆盖；若本次 `launch` 自己加载了开发插件则执行 `orca plugin dev unload .`，原本就加载着则保留；删除本次验证脚手架 `.orca/types/` 和 `.orca/board.ghboard`；**不动 `.orca/verify/`**。清理后确认证据仍在：

```sh
ls "$($H evidence-dir)"
```

应仍能看到截图和 JSON，`cleanup.log` 末尾有 `kept evidence: ...`。如果验证中切换到本地 `.scratch/` 数据源，先手动恢复该工作区数据源并删除临时 fixture：

```sh
orca plugin dev request . board.setDataSource --data '{"source":"github"}' --json
rm -rf .scratch/<临时功能目录>
```

（仅当该空目录是本次创建的，才继续 `rmdir .scratch`。）不要按进程名杀进程；本技能只通过 `orca plugin dev unload` 和 Orca CLI 管理自己加载的插件。

## Helpers

唯一脚本 `.claude/skills/verify-github-board/scripts/board-harness.sh`（已加可执行位），可运行子命令：

```sh
.claude/skills/verify-github-board/scripts/board-harness.sh launch [--approve <fingerprint>]
.claude/skills/verify-github-board/scripts/board-harness.sh doctor
.claude/skills/verify-github-board/scripts/board-harness.sh shoot <name> [width]
.claude/skills/verify-github-board/scripts/board-harness.sh set-worker <method> <json>
.claude/skills/verify-github-board/scripts/board-harness.sh evidence-dir
.claude/skills/verify-github-board/scripts/board-harness.sh cleanup
```

依赖：`orca`（桌面 Orca 正在运行，当前验证环境 1.4.310）、`jq`、`python3` 与 Pillow（仓库 `scripts/shots.sh` 同样依赖 Pillow）。脚本内 `ROOT` 按自身位置解析到仓库根，`ORCA_CLI_COMMAND` 可覆盖 orca 可执行文件，`RUN_ID` 可固定证据目录名。

功能地图在 `features/README.md`；验证完成后可按 `/maintain-verification-skill` 维护它。
