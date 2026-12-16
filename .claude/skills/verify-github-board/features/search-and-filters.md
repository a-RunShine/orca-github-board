# 搜索、已关闭范围与工作区会话

看板顶部提供编号/标题本地快搜、五档已关闭范围切换、本地功能目录筛选、仓库覆盖与「跟随工作区」，并按工作区隔离暂存与恢复抽屉、搜索词、已关闭范围、分组折叠和视图状态。

## Sub-features

- `search-local`：搜索框按编号（`#39` / `39` / 本地 `#01`）或标题子串（大小写不敏感）即时过滤已加载模型；空查询恢复全量；无匹配显示「没有匹配的条目」空状态和 `清空筛选`。
- `closed-range`：五档分段 `仅开` / `3天` / `7天` / `30天` / `全`；除 `仅开` 外向 worker 请求 `includeClosed: true`，按 `updatedAt` 近似关闭时间筛选已关闭 issue/PR。
- `feature-filter`：本地 `.scratch/` 模式下顶栏出现 `筛选功能目录` 下拉，只显示所选功能目录的 issue 与相关边。
- `repo-override`：设置 `repoOverride` 固定仓库时顶栏显示 `已固定仓库` 与 `跟随工作区` 按钮，点击 `跟随工作区` 清空覆盖回到当前工作区仓库；覆盖变化关闭旧抽屉并清理历史。
- `workspace-session`：面板跟随当前工作区切换仓库并按工作区恢复/暂存界面会话；编辑器页绑定打开时的工作区，不跟随焦点切换搬走仓库。
- `repo-only-ui`：只服务单个仓库，不跨仓库聚合；跨仓库关联只显示 `owner/repo#N` 外链芯片。

## How to get to it (user POV)

- 顶栏搜索框（占位文案 `搜索 #编号 / 标题`，`aria-label="按编号或标题筛选"`），右侧 `×` 清空按钮 `aria-label="清空搜索"`。
- 顶栏分段组 `已关闭范围` 的五个按钮 `仅开` / `3天` / `7天` / `30天` / `全`。
- 本地模式下顶栏下拉 `筛选功能目录`，选项为 `全部目录` 与各 `feature:<slug>` 分组标题。
- 在插件设置填写 `repoOverride`，或调用 worker `board.setRepoOverride`；固定后点顶栏 `跟随工作区` 清空。
- 在 Orca 中切换聚焦工作区观察面板仓库变化；编辑器页只在重新聚焦打开它的工作区时刷新。

## Driving it with board-harness

Preconditions:

- 已完成 `launch` 且 `$H doctor` 输出 `doctor: healthy`（示例数据开启，演示模型默认只含开放项，共 13 issue / 6 PR）。
- 默认 `仅开` 范围要求插件设置 `showClosed` 为默认 `false`；`launch` 不修改它，若宿主上原本是 `true`，界面挂载时会变成 `全`，请先在 Orca 设置里临时关闭并在验证后恢复。面板和编辑器的初始状态也依赖没有同工作区的界面会话恢复值（重载后是全新页面）。
- 命令从仓库根目录执行，`H=.claude/skills/verify-github-board/scripts/board-harness.sh`。

- **worker 侧已关闭数据。** 运行 `$H set-worker board.get '{"includeClosed":true}'`，再运行 `jq -e '.result.result.model | (.issues | length == 14) and (.prs | length == 9) and ([.issues[] | select(.state == "closed") | .number] | index(90) != null) and ([.prs[] | select(.state != "open") | .number] | (index(207) != null and index(208) != null and index(209) != null))' "$($H evidence-dir)/board.get.json"`。退出码 0；对照默认 `board.get '{}'` 只有 13 issue / 6 PR，证明范围请求确实改变 worker 返回的数据。
- **worker 侧默认范围隐藏。** 运行 `$H set-worker board.get '{}'`，再运行 `jq -e '.result.result.model | (.issues | length == 13) and (.prs | length == 6) and (.counts.hiddenIssues == 1)' "$($H evidence-dir)/board.get.json"`。退出码 0。
- **搜索与范围按钮（需要真实输入）。** 这两组控件没有 worker 状态写入入口，`orca plugin shot --act` 也拒绝 HTML 面板；在没有用 Orca GUI 真实点击/输入时，运行 `orca plugin test .` 证明 `board-filter` / `feature-filter` 的纯逻辑，并把界面路径报告为未验证。若用 GUI 驱动：在面板搜索框输入 `#106`，截图应只剩 `#106 Issue 依赖树`；清空后输入 `不存在的关键词`，截图出现 `没有匹配的条目` 和 `清空筛选`；点 `全` 应请求 `includeClosed` 后显示已关闭 issue `#90` 与合并/关闭 PR。GUI 点击后截图必须用 `$H shoot <name> 1200 --no-remount`（不要触发默认重挂，否则内存里的搜索词/范围会丢）。
- **固定仓库与跟随工作区（需要真实工作区）。** 运行 `$H set-worker board.setDemo '{"on":false}'` 后运行 `$H set-worker board.setRepoOverride '{"repo":"example-org/waypoint"}'`；面板重挂后截图应出现 `已固定仓库` 和 `跟随工作区`（注意示例仓库不存在，正文会显示对应错误/无 token 状态，不证明真实仓库数据）。再运行 `$H set-worker board.setRepoOverride '{"repo":""}'` 清空覆盖；`cleanup` 也会清空。不要为了验证切换用户正在使用的工作区焦点。
- **工作区会话隔离（测试层）。** 运行 `orca plugin test .`；其中 `workspace-session`、`workspace-follow`、`view-state`、`board-filter`、`feature-filter` 测试覆盖按工作区暂存/恢复抽屉与筛选、跟随/固定规则；这不等同于真实 Orca 多工作区界面验证，报告时注明只过了单测。

## Gotchas

- 搜索只筛已加载的模型，不请求远端；纯数字查询按编号精确匹配（`01` 与 `1` 相同），其他按标题/显示编号子串匹配。默认 `仅开` 范围下已关闭项本来就不在模型里，搜索找不到已关闭 issue 属正常。
- 已关闭范围的 `3天/7天/30天` 用 `updatedAt` 近似关闭时间；示例数据的固定时间（2026-12 前后）相对运行时的「今天」会随时间变化，所以只断言 `全`（`all`）范围包含全部已关闭项，不要对 `3天` 等窗口写死数量断言。
- `board.setUiState` 没有搜索词、已关闭范围字段；`closedRange` 在界面挂载时从插件设置 `showClosed` 或工作区会话恢复，切换它必然触发 `board.get`（`open` 除外）。不要试图用 `setUiState` 伪造搜索或范围切换。`showClosed` 设置不被 `launch` 修改也不被 `cleanup` 还原，个人值需手动恢复。
- 面板跟随工作区、编辑器绑定工作区的差异只在真实 Orca 焦点切换时体现；命令行直接 `board.get` 不等于面板行为。没有真实多工作区 GUI 驱动时，把该路径记为未验证。
- `board.setRepoOverride` 写插件设置，影响全局；结束时必须清空。固定仓库后抽屉历史会被清除。`launch`/`cleanup` 会覆盖全局 storage 与 `repoOverride` 到确定性基线，不快照运行前个人值。
