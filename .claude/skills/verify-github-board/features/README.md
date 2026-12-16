# 「I wanna see the issues!」验证功能地图

这是本仓库用户可见行为的持续验证索引。驱动前先读本页和对应功能文件；每个功能文件给出到达路径、终端可执行的驱动命令和可观察的最终状态。

## 基线前置条件

- 在仓库根目录执行，Orca 桌面应用正在运行；`orca --version` 可用。
- 安装 `jq` 与 `python3`（含 Pillow）；界面主入口是右侧栏面板 `board`（与编辑器标签页同一套界面），答案用面板截图记录证据。
- 先运行 `.claude/skills/verify-github-board/scripts/board-harness.sh launch`，再运行同脚本 `doctor`，必须得到 `doctor: healthy`。
- 示例数据模式默认在 `launch` 中开启（合成仓库 `example-org/waypoint`，不联网、不需 token）；验证真实 GitHub 读取/写操作的旅程另行满足 token 与网络前置条件，不能用示例数据代替。
- 一次只驱动一个验证实例：插件 storage 按插件 key 全局共享，同一 Orca 主机不要并行跑两个 `board-harness.sh` 验证。
- 界面状态在页面挂载时读取一次。写状态后用 `board-harness.sh shoot <name> [width]`，它会自动重挂面板并重试截图；不要直接 `orca plugin shot` 后把加载页或旧画面当结果。

## 驱动约定

- 把 `H=.claude/skills/verify-github-board/scripts/board-harness.sh` 当作字面命令前缀。
- 用 `$H set-worker board.setUiState '<json>'` 写视图状态，用 `$H set-worker board.setDemo '<json>'` 切示例数据，用 `$H set-worker board.get '{}'` 留模型快照；每次调用都把 worker 回复存进当前证据目录。
- 用 `$H shoot <name> [width]` 截取 Orca 真实绘制的面板；1200 宽是宽页基准（面板实际上限 1191px），500/380 宽验证窄栏。
- `orca plugin shot --act` 不接受 HTML 面板，命令行无法真实点击/输入/悬停；只能用状态入口覆盖的视图用 `set-worker` + `shoot`。依赖真实指针/键盘的功能（详情抽屉打开、搜索输入、已关闭范围按钮、分组折叠、本地行点击）没有 GUI 驱动时必须在报告里标为未验证并附原因，不能伪装成已点击。

## 证明与跳过报告

- 每个证据记录功能 ID 与入口；截图看动作前/后的可见状态，JSON 看同一份数据模型或 worker 回复。
- 真实写操作（评论、PR 评审）要重新读取详情或 GitHub 确认副作用；示例数据不能证明真实 GitHub 写成功。
- 不可达路径报告尝试过的命令和未满足的前置条件，不要用另一个入口的结果冒充。
- 清理后证据必须仍留在 `.orca/verify/<run-id>/`；清理步骤见技能正文。

## 功能

- [Issue 关系视图](./issue-views.md)：依赖树、聚焦、执行顺序、关系线、依赖轨道、钉住与分组折叠。
- [PR 关系视图](./pr-views.md)：PR 依赖树/聚焦、栈与同 issue 分组、状态与评审徽标、关闭 issue 芯片。
- [详情抽屉](./detail-drawer.md)：Issue/PR 正文与讨论、PR 改动文件 Diff 与行内评审、局部关系图、评论与 PR 评审写操作。
- [本地 `.scratch/` 数据源](./local-scratch.md)：扫描本地议题、功能目录分组与筛选、阻塞关系、打开本地文档。
- [示例数据模式](./demo-data.md)：默认/空/过期示例数据、示例徽章、不联网渲染。
- [搜索、关闭范围与工作区会话](./search-and-filters.md)：顶部快搜、五档已关闭范围、功能目录筛选、仓库覆盖与按工作区恢复状态。
