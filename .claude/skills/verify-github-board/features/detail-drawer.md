# 详情抽屉与评论/评审

详情抽屉在插件内展示 GitHub Issue/PR 的正文、标签、负责人、讨论与 PR 评审，PR 还展示改动文件 Diff 与已有行内评审评论，顶部固定显示所属父级、关联 PR 和可展开的局部关系图；抽屉内可发表普通评论与提交 PR 轻量评审。

## Sub-features

- `drawer-issue-open`：点击 GitHub Issue 行或尾部关联 Issue 芯片打开 Issue 详情抽屉，按需拉取正文/评论并按会话缓存。
- `drawer-pr-open`：点击 GitHub PR 行或关联 PR 芯片打开 PR 详情抽屉，正文、讨论、评审、改动文件与行内评审评论分标签/双栏展示。
- `drawer-graph`：顶部局部关系图展示上游/当前/下游与所属父级/关联 PR，可收起/展开、逐层展开，抽屉内点节点在抽屉里跳转并维护返回/前进历史。
- `drawer-files`：PR 改动文件显示状态、增删行数、按需展开 Diff，支持加载更多页；行内评审评论按文件分组并能跳到 GitHub。
- `drawer-comment`：抽屉内填写评论并发送；成功清空输入并刷新时间线，失败保留草稿并在表单内显示错误文案与 `在 GitHub 打开` 入口（发送按钮恢复可点，没有单独的「重试」按钮）。
- `drawer-review`：PR 抽屉内选择 Approve / Request Changes / Comment 与总评提交评审；作者本人或已合并/关闭的 PR 只允许 Comment；成功后同步看板 PR 评审徽标。

## How to get to it (user POV)

- 在 GitHub 数据源的 Issue 或 PR 视图中，点击任意行、行尾关联芯片或 `关联 PR`/`关联 issue` 芯片打开抽屉。
- Issue/PR 行在本地 `.scratch/` 模式下不打开抽屉，而是打开本地 Markdown 文件。
- 抽屉顶部按钮：`← 返回上一条`、`前进 →`、`刷新`、`在 GitHub 打开`、`×`（或按 `Esc`）关闭。
- 窄栏显示 `正文` / `讨论`（PR 还有 `改动文件`）标签页；宽页双栏工作台直接展示正文与讨论/评审。
- 抽屉内底部 `发表评论` 文本框 + `发送评论`；PR 侧有 `评审结论` 单选与 `评审总评` + `提交评审`。

## Driving it with board-harness

Preconditions:

- 已完成 `launch` 且 `$H doctor` 输出 `doctor: healthy`。
- 操作真实详情/写操作需要**关闭示例数据**、配置有效 GitHub token（插件设置 `githubToken`、secrets 或允许读取 `gh auth token`），并指向真实存在的仓库/issue/PR。示例仓库 `example-org/waypoint` 在 GitHub 上不存在，示例数据不能打开真实详情。
- `H=.claude/skills/verify-github-board/scripts/board-harness.sh`。只读示例固定用本仓库 `a-RunShine/orca-github-board` 的 issue `51` 与 PR `57`；写操作只允许在**专用 disposable 测试仓库**上用导出变量 `TEST_OWNER`、`TEST_NAME`、`TEST_NUMBER` 指定目标，绝不能指向本仓库真实 issue/PR。`$H set-worker` 会硬校验这三个变量与请求 JSON 里的 `owner`/`name`/`number` 完全一致，拒绝空值、不匹配、维护仓库 `a-RunShine/orca-github-board` 和当前工作区仓库，并在发请求前打印目标、记入 `mutation-target.log`；校验失败时不会发出请求。

- **只读 Issue 详情。** 运行 `$H set-worker board.setDemo '{"on":false}'`，再运行 `$H set-worker board.getIssueDetail '{"owner":"a-RunShine","name":"orca-github-board","number":51}'`。可观察结果：`.orca/verify/<run-id>/board.getIssueDetail.json` 里 `.result.result.ok == true`，`detail.kind == "issue"`，正文/评论/标签字段有值。
- **只读 PR 详情与改动文件。** 运行 `$H set-worker board.setDemo '{"on":false}'`，再运行 `$H set-worker board.getPrDetail '{"owner":"a-RunShine","name":"orca-github-board","number":57}'`；检查 `.orca/verify/<run-id>/board.getPrDetail.json` 里 `detail.files`、`detail.inlineComments`、`detail.timeline`。需要翻页时运行 `$H set-worker board.getPrFiles '{"owner":"a-RunShine","name":"orca-github-board","number":57,"page":2}'`。
- **界面证据（需要真实点击）。** CLI 不能点击 HTML 面板（`orca plugin shot --act` 拒绝 HTML 面板）。用 Orca GUI（`orca computer` 或用户手动）在面板/编辑器点击目标行**打开抽屉后**，再运行 `$H shoot drawer-issue 1200 --no-remount` 或 `$H shoot drawer-pr 1200 --no-remount` 截图；`--no-remount` 不重挂页面，因此不会把只存在内存里的打开抽屉状态清掉（不要在点击前或点击后运行默认会重挂的 `shoot`）。也可用 `orca computer` 直接截 GUI。截图中 `aside.ghb-drawer[role="dialog"]` 出现，`aria-label` 为 `Issue #N 标题 详情` / `PR #N 标题 详情`，标签/关系图/评论框可见。未做真实点击时把 UI 路径报告为未验证，只保留 worker 只读结果。
- **提交评论（写操作，仅 disposable 测试仓库）。** 先准备专用测试仓库并 `export TEST_OWNER=... TEST_NAME=... TEST_NUMBER=...`，运行 `$H set-worker board.addComment "{\"owner\":\"$TEST_OWNER\",\"name\":\"$TEST_NAME\",\"kind\":\"issue\",\"number\":$TEST_NUMBER,\"body\":\"verification comment\"}"`。命令会先打印并记录校验后的目标；若变量缺失/不匹配或指向本仓库会直接拒绝。可观察结果：回复 `ok == true` 且 `comment.url` 非空；再运行 `$H set-worker board.getIssueDetail "{\"owner\":\"$TEST_OWNER\",\"name\":\"$TEST_NAME\",\"number\":$TEST_NUMBER,\"refresh\":true}"` 确认评论出现在时间线，并打开 GitHub 核对，不能只看返回成功。
- **提交 PR 评审（写操作，仅 disposable 测试 PR）。** 运行 `$H set-worker board.submitPrReview "{\"owner\":\"$TEST_OWNER\",\"name\":\"$TEST_NAME\",\"number\":$TEST_NUMBER,\"event\":\"COMMENT\",\"body\":\"verification review\"}"`。可观察结果：回复 `ok == true`、`review.state == "COMMENTED"`；重新读取 `board.getPrDetail` 确认评审出现在 timeline/reviews，并截图看板 PR 行徽标变化（若评审为 APPROVE/REQUEST_CHANGES）。

## Gotchas

- 示例数据模式只替换看板列表模型，不提供详情接口数据；`board.getIssueDetail` / `board.getPrDetail` 仍会请求真实 GitHub，缺 token 时返回 `no_token` 错误，不能把示例截图当详情验证。
- 写操作会真实修改 GitHub：只在专用测试仓库/issue/PR 上执行；不要对本仓库真实 issue 发测试评论或评审。没有测试目标时报告写路径未验证。`TEST_OWNER` / `TEST_NAME` / `TEST_NUMBER` 缺失、拼错或与 JSON 不一致时 helper 会在发请求前报错退出。
- `board.addComment` 的 `kind` 只影响本地详情缓存失效（`issue`/`pr`），不会改变评论落点；评论总是发到 `number` 对应的 issue/PR。
- 提交 `REQUEST_CHANGES` 或 `COMMENT` 必须带非空 `body`；`APPROVE` 可空。作者本人或已合并/关闭 PR 的 Approve/Request Changes 在界面禁用，但 worker 不替代 GitHub 服务端校验，最终以 GitHub 返回为准。
- 详情按会话缓存；界面「刷新」或 worker `refresh:true` 才会重新拉取。`board.getPrFiles` 单独分页，第 1 页在 `getPrDetail` 的 `files` 里。
- 在 Orca 1.4.310 上编辑器页 `orca plugin shot --editor` 单独调用可能卡在加载页；`$H shoot ... --editor` 已预热 worker 并重试。主入口编辑器证据若重试后仍失败，要如实列为已知覆盖缺口；辅助面板的 `shoot` 用于点击态时记得加 `--no-remount`。
- 抽屉打开状态不写入 `board.setUiState`，没有 CLI 状态入口能伪造打开抽屉；必须真实点击或通过 GUI 驱动。失败错误框 `role=alert` 只有错误文案和 `在 GitHub 打开` 按钮，没有独立「重试」按钮。
