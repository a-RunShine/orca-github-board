# 示例数据模式

示例数据是产品内置的固定合成仓库 `example-org/waypoint`，用于截图、演示和离线验证：不联网、不需要 token，完整走真实的关系构图与界面渲染逻辑，并有默认、空仓库、过期三种变体。

## Sub-features

- `demo-default`：默认示例数据含 13 个开放 issue、6 个开放 PR、2 个 epic 分组、一个孤儿分组、阻塞/重复/相关关系与跨仓库引用。
- `demo-empty`：`variant=empty` 显示空仓库引导状态，无 issue/PR。
- `demo-stale`：`variant=stale` 保留示例数据并显示琥珀色「已过期」横幅、失败原因与「重试」按钮。
- `demo-badge`：示例数据模式下顶栏显示 `示例数据` 徽章并隐藏 GitHub/本地数据源切换。
- `demo-isolation`：示例数据不请求 GitHub、不消耗 token、不改动真实仓库数据。

## How to get to it (user POV)

- 在仓库根目录把插件作为开发插件加载后，执行 `orca plugin dev request . board.setDemo --data '{"on":true}'`（面板右上角出现 `示例数据`）。
- 切变体：`board.setDemo {"on":true,"variant":"empty"}` 或 `{"on":true,"variant":"stale"}`；`{"on":true}` 不带 variant 回到默认数据；`{"on":false}` 关闭示例数据。
- 界面挂载后才会读取示例数据标记；从命令行切换后要重载/重挂面板（或等 `storage.onDidChange` 触发刷新）。

## Driving it with board-harness

Preconditions:

- 已完成 `launch` 且 `$H doctor` 输出 `doctor: healthy`。
- 命令从仓库根目录执行，`H=.claude/skills/verify-github-board/scripts/board-harness.sh`。

- **默认示例数据。** 运行 `$H set-worker board.setDemo '{"on":true}'`，再运行 `$H shoot demo-default 1200`（主入口证据可加 `--editor`）。截图顶栏出现 `示例数据` 徽章和 `example-org/waypoint`，数据源分段隐藏；正文显示 13 个开放 issue、6 个开放 PR、1 个已隐藏（`开放 issue 13 · 开放 PR 6 · 已隐藏 1`），以及三个 issue 分组。
- **核对默认模型。** 运行 `$H set-worker board.get '{}'`，再运行 `jq -e '.result.result.model | (.demo == true) and (.repo.owner == "example-org") and (.repo.name == "waypoint") and (.issues | length == 13) and (.prs | length == 6) and (.issueGroups | length == 3) and (.edges | length == 20)' "$($H evidence-dir)/board.get.json"`。退出码 0。
- **空仓库变体。** 运行 `$H set-worker board.setDemo '{"on":true,"variant":"empty"}'`，再运行 `$H shoot demo-empty 1200`。截图仍带 `示例数据` 徽章，正文是空仓库引导（`.ghb-issue-empty` 文案），无 issue 行。运行 `$H set-worker board.get '{}'` 后检查 `jq -e '.result.result.model | (.demo == true) and (.empty == true) and (.issues | length == 0) and (.prs | length == 0)' "$($H evidence-dir)/board.get.json"`。
- **过期变体。** 运行 `$H set-worker board.setDemo '{"on":true,"variant":"stale"}'`，再运行 `$H shoot demo-stale 1200`。截图保留 issue/PR 数据，顶部出现 `role=status` 的 `已过期` 横幅、失败原因文字、`重试` 按钮和「最后刷新于 …」。运行 `$H set-worker board.get '{}'` 后检查 `jq -e '.result.result.model | (.demo == true) and (.stale == true) and (.lastError.code == "network") and (.issues | length == 13)' "$($H evidence-dir)/board.get.json"`。
- **切回默认并关闭。** 运行 `$H set-worker board.setDemo '{"on":true}'` 回到默认（variant 被清除）；验证结束由 `$H cleanup` 关闭示例数据。

## Gotchas

- 示例数据标记 `demo` 和 `demo.variant` 存在插件 storage 里，按插件 key 全局共享；并行验证会互相覆盖。结束时必须 `cleanup` 或 `board.setDemo {"on":false}`；`launch`/`cleanup` 只恢复基线不还原运行前个人值。
- `board.setDemo {"on":true}` 不带 `variant` 会删除上次变体；如果上次停在 `empty`，不要用旧页面截图，`$H shoot` 会重挂读取新状态（`--no-remount` 只用于真实 GUI 点击后的当前页面状态，不用于这里）。
- 示例数据只覆盖看板列表模型；打开详情抽屉会调用真实 GitHub 详情接口，缺 token 会显示错误，不能拿来证明真实 GitHub 读取或写操作。
- 示例数据模式的「空仓库」没有错误卡片；错误状态不是示例变体，而是关闭示例后用不存在的仓库覆盖触发（需要 token 或会显示 `no_token`，取决于当前认证状态），不要用 `variant=empty` 冒充错误态。
- worker 回复外层是 `{ok, result:{pluginKey, name, result}}`，断言模型字段用 `.result.result.model`；`$H set-worker` 保存的 JSON 保留完整外层。
