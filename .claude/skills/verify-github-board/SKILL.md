---
name: verify-github-board
description: 在 Orca 里验证「I wanna see the issues!」插件（a-runshine.github-board，issue/PR 关系看板，含编辑器标签页与右侧栏面板）的真实行为。用于证明看板视图、示例数据、本地 .scratch/ 数据源、详情抽屉与筛选等用户功能；需要启动插件、检查实例是否可驱动、截取真实界面或读取 worker 模型时使用。
---

# 验证「I wanna see the issues!」

这个插件没有独立网页或常驻端口：它由 Orca 桌面应用承载，包含一个 trusted worker（`src/worker/main.ts`）、一个右侧栏 HTML 面板（`src/panel.ts`）和一个 `.ghboard` 自定义编辑器（`src/editor.ts`）。验证通过仓库已有的 Orca 插件 CLI 完成：worker 用 `orca plugin dev request` 调与界面相同的 `plugin.request` 桥，界面由 Orca 真实渲染并截图。主入口是编辑器标签页（`.orca/board.ghboard`），右侧栏面板是同一套界面的辅助入口。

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

`launch` 依次执行真实的启动与种子步骤：先记录 `.orca/types` 与 `.orca/board.ghboard` 在启动前是否存在到 `.orca/verify/<run-id>/session.json` → `orca plugin dev load .` 加载开发插件 → `orca plugin open a-runshine.github-board --panel board` 打开辅助面板 → `board.setRepoOverride {"repo":""}` → `board.setDemo {"on":true}`（固定合成数据 `example-org/waypoint`，不联网、不要 token）→ `board.setUiState` 恢复默认 Issue 依赖树 → `touch src/editor.ts` + `orca plugin dev reload .` 重挂面板并预热 worker。退出码 0 且打印 `launched a-runshine.github-board 0.4.0`、`evidence: ...` 即启动完成；面板可用性的确认再用下面的 Doctor。

启动状态：示例数据模式开启，Issue 视图、依赖树布局、仅开放范围（要求插件设置 `显示已关闭` / `showClosed` 保持默认 `false` 且没有工作区会话恢复出的范围），无仓库覆盖。`launch` 不会修改 `showClosed` 设置：如果宿主上原本把 `showClosed` 设为 `true`，界面初始会是「全」而不是「仅开」；需要默认 `仅开` 截图时先在 Orca 插件设置里临时关闭它，结束后恢复。查看现有开发插件列表可运行 `orca plugin list --json`（其中应有 `a-runshine.github-board`、`isDev: true`）。

启动会覆盖这些按插件 key 全局共享的设置/存储，原值不会被自动快照：设置 `repoOverride`（清空），storage 键 `demo`、`demo.variant`、`view.active`、`view.issueLayout`、`view.prLayout`、`view.focusIssue`、`view.focusPr`、`view.issueLines`、`view.issueRail`、`view.issuePinned`。如果宿主上已有自定义的仓库覆盖、默认显示已关闭或界面偏好，验证后需要在 Orca 插件设置/界面里手动改回（`cleanup` 只恢复到下述基线，不还原运行前的个人值）。`showClosed` 设置本身不被修改。一个 Orca 主机上同一个插件 key 只有一个开发目录和一份插件 storage；不要同时跑两个验证实例，也不要在别的验证运行正在使用该插件时对它执行 `launch` 或 `cleanup`。

Teardown 用 Cleanup 一节。

## Doctor

只读检查当前实例是否值得驱动：

```sh
$H doctor
```

它检查 Orca CLI 可达、插件是已加载的开发插件且状态为 `running`/`idle`、加载版本与 `orca-plugin.json` 一致（当前 0.4.0）、manifest 校验通过、worker 的 `board.get {}` 返回默认示例仓库 `example-org/waypoint` 的完整默认模型（`demo=true`、非 stale/empty/无 lastError，13 个 issue、6 个 PR、20 条关系边），并运行 `orca plugin test .` 与 `orca plugin check .`。最后一行必须是 `doctor: healthy`，退出码 0。任何一项 `FAIL` 时不要继续驱动：未加载/版本不符就重新 `launch`，测试或静态检查失败先修仓库，示例数据不对（例如停在空/过期变体）重新 `launch`。

Doctor 只能看 worker 模型，看不到纯界面设置（例如 `showClosed` 或当前选中的已关闭范围）；界面初始是否为「仅开」按 Launch 的说明核对。

## Drive

稳定入口和句柄（都来自真实界面）：

- 入口：主入口是编辑器标签页，指针文件 `.orca/board.ghboard`，打开命令为 `orca plugin open a-runshine.github-board --editor .orca/board.ghboard`；截图用 `$H shoot <name> [width] --editor`（helper 会创建缺失的指针文件并打开编辑器页，随后按启动记录决定清理时是否删除）。辅助入口是右侧栏面板（`--panel board`，同一套界面，宽度可调）。两者有真实差异（例如「已固定仓库 / 跟随工作区」只在面板显示）。
- 顶栏：数据源分段 `role=group aria-label="数据源"`（按钮 `GitHub` / `本地 .scratch/`）；视图 `aria-label="视图"`（`Issue` / `PR`）；布局 `aria-label="布局"`（`依赖树` / `聚焦` / `执行顺序`）；搜索框 `aria-label="按编号或标题筛选"`；清空搜索按钮 `aria-label="清空搜索"`；已关闭范围组 `aria-label="已关闭范围"`（按钮 `仅开` `3天` `7天` `30天` `全`）；开关 `aria-label="显示关系线"`、`aria-label="依赖轨道"`；刷新按钮 `aria-label="刷新"`；示例徽章文字 `示例数据`。
- Issue 行：`.ghb-issue-row[data-issue="106"]`（`role=button`，`aria-label` 为「`#106 Issue 依赖树，待办`」）；行内芯片 `.ghb-pr-chip`、`.ghb-rel-in`、`.ghb-rel-out`、`.ghb-rel-soft`；按钮 `聚焦`、`钉住 #106 的关系线`（钉住后文字 `已钉住`）；分组折叠：带根 issue 的 epic 分组用按钮 `button.ghb-group-chevron`（`aria-label` 为 `折叠 <组名>` / `展开 <组名>`、`aria-expanded`），孤儿/无根分组是整个 `[role=button]` 的 `.ghb-issue-group-head`（`title` 为 `折叠该分组`/`展开该分组`、`aria-expanded`），其中的 `.ghb-group-chevron` 只是无 `aria-label` 的 `span`。
- 执行顺序行：`.ghb-wave-row[data-issue="109"]`（`aria-label` 末尾带 `第 N 波`）；波次区块 `.ghb-wave`，波次编号 `.ghb-wave-num`；分组 `.ghb-wave-group`。
- PR 行：`.ghb-pr-row[data-pr="202"]`（`aria-label` 为「`#202 仓库覆盖与选择器，草稿，未评审`」）；PR 分组 `.ghb-pr-group[data-kind="stack|issue|standalone"]`（`data-pr` 只在该行上，不在分组上）；聚焦按钮 `.ghb-pr-focus-btn`；关联 issue 芯片 `.ghb-pr-chip--issue`（文字 `关闭 #108`）。
- 详情抽屉：`aside.ghb-drawer[role="dialog"]`（`aria-label` 为 `Issue #N 标题 详情` 或 `PR #N 标题 详情`）；标签页 `role=tab`（`正文` / `讨论` / `改动文件`）；关闭 `aria-label="关闭详情抽屉"`；关系图 `aria-label="局部关系图"`；评论框 `aria-label="发表评论"`、按钮 `发送评论`；失败时在表单内显示 `role=alert` 的 `.ghb-mutation-error` 文案和 `在 GitHub 打开` 按钮（没有单独的「重试」按钮，按钮恢复可点、草稿保留）；评审组 `role=radiogroup aria-label="评审结论"`（`Approve` / `Request Changes` / `Comment`）、总评 `aria-label="评审总评"`、按钮 `提交评审`。
- 本地模式：功能目录下拉 `aria-label="筛选功能目录"`；组文档按钮 `aria-label="打开 spec.md（.scratch/<功能>/spec.md）"`；本地行是 `#NN 标题，<状态>`。

驱动约定：界面在挂载时**只读一次** storage，所以任何 `board.setUiState` / `board.setDemo` / `board.setDataSource` 之后都必须重挂页面再截图。辅助脚本的 `shoot` 默认自动完成「`touch src/editor.ts` → `orca plugin dev reload .` → 预热 `board.get` → `orca plugin shot --panel board --width <px>`（或加 `--editor` 用编辑器页，可配 `--height <px>`）→ 重试到非加载页且无错误」，不要跳过它直接 `orca plugin shot`，否则容易拍到旧状态或「正在读取工作区…」。但**真实 GUI 点击产生的内存态**（打开的详情抽屉、搜索词、已关闭范围按钮、分组折叠）在重挂时会丢失：先用 Orca GUI（`orca computer` 或用户手动）点击目标，再运行 `$H shoot <name> [width] --no-remount`（可加 `--editor`）直接截当前页面，不要触发重载。

真实 GitHub 写操作（`board.addComment`、`board.submitPrReview`）只能通过 `$H set-worker` 且必须导出 `TEST_OWNER`、`TEST_NAME`、`TEST_NUMBER` 三个变量，并与请求 JSON 里的 `owner`/`name`/`number` 完全一致；helper 会拒绝缺失、不匹配、本工作区仓库或维护仓库 `a-RunShine/orca-github-board` 的目标，并在发出请求前打印校验后的目标仓库（同时记入证据目录的 `mutation-target.log`）。不要绕过 helper 直接用 `orca plugin dev request` 调写方法。

## Evidence

每次 `launch` 在 `.orca/verify/<run-id>/` 建一个证据目录（当前目录用 `$H evidence-dir` 打印；`RUN_ID=... $H launch` 可固定名字）。该目录在 `.orca/` 下，已被根 `.gitignore` 忽略，不要提交。`shoot <name> [width] [--editor] [--height <px>] [--no-remount]` 写入：

- `.orca/verify/<run-id>/<name>.png`：Orca 真实绘制的面板截图（默认）或编辑器标签页截图（`--editor`）；
- `.orca/verify/<run-id>/<name>.json`：`orca plugin shot --json` 的元数据（宽度、主题、`errors: []`、`settled: true`）；判定「页面已就绪」用与仓库 `scripts/shots.sh` 相同的正文裁剪区（y=120..860）与至少 3000 个前景像素，前景按页面自身主背景色的相对差值计算以兼容浅色/深色主题，并保留浅色主题下的宿主粉色错误卡检查（深色主题还依赖 JSON `errors` 为空）；
- `set-worker <method> <json>` 把 worker 回复写入 `.orca/verify/<run-id>/<method>.json`（`board.get.json` 是完整模型）；写操作另记 `mutation-target.log`；本地 fixture 记录在 `local-fixture.json`；
- `launch-*.json`、`session.json`（`loadedByRun`、`typesExisted`、`pointerExisted`）、`cleanup.log` 记录启动与清理。

证明标准：

1. 走真实用户路径：用铺好的示例数据或本地 fixture，通过编辑器主入口（或作为辅助的面板）实际渲染的界面截图证明可见结果；worker 请求只用于观察同一份模型与副作用。至少留一条主入口编辑器截图证据；在 Orca 1.4.310 上若 `--editor` 重试后仍卡在加载页，把编辑器入口列为已知覆盖缺口，不能拿面板结果冒充编辑器已验证。
2. 同时留下「动作」和「结果」：先记录写入的状态或请求回复 JSON，再截图结果状态；不要只截最终画面。
3. 核对副作用：模型 JSON 里的 issue/PR 编号、分组、边、`demo`/`stale`/`source` 字段要与截图对应；真实评论/评审必须重新读取详情或 GitHub 页面确认已落库，不能只看按钮变灰。
4. 示例数据模式是产品自带模式，用它可以不联网验证渲染与关系模型；它不证明真实 GitHub 拉取、token 权限或写操作成功。
5. 命令行无法真实点击 HTML 面板（`orca plugin shot --act` 拒绝 HTML 面板）；`board.setUiState` / `board.setDemo` / `board.setRepoOverride` 是仓库截图流程一直在用的正式写状态入口，写入的就是界面自己用的 storage 键。只能通过真实点击/键盘完成的路径（详情抽屉打开、搜索框输入、已关闭范围按钮、分组折叠）若未用 Orca GUI 驱动，报告为未验证并写明原因，不要用状态设置伪装成已点击验证。

## Cleanup

```sh
$H cleanup
```

它会：把示例数据关掉（`board.setDemo {"on":false}`）、UI 状态恢复默认（Issue / 依赖树 / 无关系线、无轨道、无钉住）、清空仓库覆盖；若本次运行调用过 `set-worker board.setDataSource` 或创建过本地 fixture，则把数据源恢复为 `github`；若本次 `launch` 自己加载了开发插件则执行 `orca plugin dev unload .` 并确认插件不再是开发插件，原本就加载着则保留；只删除**本次运行新建**的文件：`.orca/types/` 与 `.orca/board.ghboard`（仅当 `session.json` 记录启动前不存在）以及 `.scratch/verify-ghb`（仅当用 `create-local-fixture` 创建并记录，且 `.scratch` 本身也是本次才创建才继续删空目录）；**不动 `.orca/verify/`**。每一步都检查 worker/CLI 返回结果：任何重置、恢复数据源或卸载失败都会在 `cleanup.log` 记 `FAIL`、标准错误输出 `cleanup: incomplete` 并以非零退出，不能把失败当成已清理。

清理不会还原运行前已有的个人全局设置/存储（`repoOverride`、`demo`、`view.*`、数据源偏好），只恢复上述确定性基线；`showClosed` 设置不被修改。如果运行前你在 Orca 插件设置里自定义过这些值，请在清理后手动改回（例如恢复仓库覆盖、重新打开默认显示已关闭或原来的视图偏好）。

清理后确认证据仍在：

```sh
ls "$($H evidence-dir)"
```

应仍能看到截图和 JSON，`cleanup.log` 末尾有 `kept evidence: ...` 且没有 `FAIL`。本地 `.scratch/` 验证使用 `$H create-local-fixture` 创建 fixture：它写出真实的换行内容并把目录记录到 `local-fixture.json`，`cleanup` 会自动恢复数据源并删除该 fixture（不覆盖已有同名目录）。如果绕过 helper 手动创建了 `.scratch/<临时功能目录>`，则需先手动恢复并删除：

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
.claude/skills/verify-github-board/scripts/board-harness.sh shoot <name> [width] [--editor] [--height <px>] [--no-remount]
.claude/skills/verify-github-board/scripts/board-harness.sh set-worker <method> <json>
.claude/skills/verify-github-board/scripts/board-harness.sh create-local-fixture
.claude/skills/verify-github-board/scripts/board-harness.sh evidence-dir
.claude/skills/verify-github-board/scripts/board-harness.sh cleanup
```

依赖：`orca`（桌面 Orca 正在运行，当前验证环境 1.4.310）、`jq`、`python3` 与 Pillow（仓库 `scripts/shots.sh` 同样依赖 Pillow）。脚本内 `ROOT` 按自身位置解析到仓库根，`ORCA_CLI_COMMAND` 可覆盖 orca 可执行文件，`RUN_ID` 可固定证据目录名。写操作方法 `board.addComment` / `board.submitPrReview` 还要求 `TEST_OWNER`、`TEST_NAME`、`TEST_NUMBER`；`set-worker` 会在请求前做目标校验并拒绝维护仓库/本工作区仓库。

功能地图在 `features/README.md`；验证完成后可按 `/maintain-verification-skill` 维护它。
