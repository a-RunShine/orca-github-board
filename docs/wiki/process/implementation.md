# v0.1.0 实现与验收

2026-12-07：v0.1.0 的 11 张 tickets（#2–#12）全部实现并合入 `integration/github-board-v1`。本文按 spec [#1](https://github.com/a-RunShine/orca-github-board/issues/1) 的用户故事分段记录验收结果，不逐条复制 82 条。

## 提交范围与检查

- T1–T10：`d555508`（插件骨架）到 `e0bd5ff`（窄栏、深色与截图验收），含 GraphQL `Actor.name` 修复 `29abf59`。
- T11：本提交（安装、真实仓库冒烟、文档与验收记录）。
- `orca plugin test .`：123 个测试、11 个测试文件全过。
- `orca plugin validate .`：通过。
- `orca plugin check .`：通过（`board` 编辑器，11 个文件可加载）。

## 安装与两个入口

- 本机 `orca plugin dev load` 需要一次批准；输出列出面板、命令「打开 GitHub 关系看板」和 `.ghboard` 自定义编辑器。
- 右侧栏入口：`orca plugin open local.github-board --panel board` 打开面板，`--json` 截图报告 `settled: true`、`errors: []`。面板和编辑器显示同一套界面。
- 编辑器入口：`.orca/board.ghboard` 能作为自定义编辑器打开，截图同样 `settled: true`、`errors: []`。指针文件由命令 handler 写入，内容是固定标记，不含业务数据；handler 创建 `.orca/` 和复用已有文件的路径由 `tests/t2.test.ts`、`tests/skeleton.test.ts` 覆盖。
- 命令面板本身没有从 CLI 触发的入口，本机也没有用合成输入成功驱动 GUI 命令面板；「命令存在」由 manifest/`validate` 和命令 handler 的测试确认，实机点击命令面板未验证。

## 真实仓库

用 `a-RunShine/orca-github-board`（公开仓库）：

- Issue 树：12 个 issue，#1 是父 issue，其余 11 个是子 issue；父子与阻塞箭头正确；每行尾部有 PR #13 chip；#2–#11 推导为「进行中」，#12 为「待办」。
- PR 视图：#13 可见，分组为「关联 issue #1」，行尾列出关闭的 #1–#10；PR 聚焦显示 #13 为焦点，没有上游/下游。
- Issue 聚焦：#7 的上游是父 issue #1 和阻塞它的 #6，下游是被它阻塞的 #8/#11，尾部是关闭它的 PR #13，与小地图一致。
- 另用工作区仓库 `a-RunShine/SWUN-ACI` 打开过一次面板：8 个 issue，说明看板按当前工作区仓库取数，而不是写死仓库。
- 缓存与刷新：连续两次 `board.get` 的 `fetchedAt` 相同（命中缓存）；`refresh: true` 后 `fetchedAt` 更新。
- 错误状态：无 token 状态可以渲染（token 输入、读取 gh 的同意按钮、重试）；不存在的仓库返回「找不到这个仓库」并给出仓库选择器、手动输入和重试。
- 过期（stale）状态没有在真实环境复现：需要一次“有缓存但刷新失败”的请求，当前环境没有稳定的断网/限流手段；该分支由 `tests/t8`/`tests/t9` 覆盖，截图用示例数据的 `stale` 变体。

## 用户故事分段验收

### 入口与仓库（1–10，部分验证）

已验证：自动绑定当前工作区的 GitHub 仓库；仓库覆盖设置优先；命令/编辑器标签页与右侧栏两个入口；`.orca/board.ghboard` 指针文件自动创建且不进 git；顶部显示仓库名和最后刷新时间。

未完全验证：工作区没有 remote / 不是 GitHub remote 时的选择器只在测试里覆盖；多个 Orca 工作区之间切换时，看板在下次刷新或重新打开时才跟随新工作区，不会即时切换（定时刷新为 5 分钟）。

### Issue 视图（11–27，基本验证）

已验证：open issue 默认显示；按 epic/父 issue 分组，未归入 epic 的单列一组；父子缩进、阻塞箭头、重复/相关虚线；默认隐藏已关闭并有开关；行尾 PR chip 与跨仓库 chip；状态、负责人、标签、子 issue 进度；聚焦布局入口。

跨视图跳转（PR chip → PR 视图并聚焦、issue chip → Issue 视图并聚焦）的状态变换由 `tests/view-state.test.ts` 和 `tests/review-fixes.test.ts` 覆盖；这只测纯状态函数，界面里 chip 到 `jump()` 的接线没有 DOM 单测，实机也没有用鼠标点过 chip。点击卡片打开 GitHub 的代码路径用 `orca.shell.openExternal`，实机点击未验证。

### PR 视图（28–43，基本验证）

已验证：open PR 默认显示；默认聚焦布局；按栈 / 关联 issue / 独立 PR 分组；行尾 issue chip；同 issue 软关系；栈实线；PR 状态与评审状态；显示已关闭开关；分支 PR → 最近更新 open PR 的回退顺序（测试覆盖，真实仓库的当前分支没有对应 PR，实际回退到 #13）。

真实仓库只有一个 PR，PR 栈和同 issue 多 PR 的实机展示只用示例数据验证。

### 聚焦布局（44–51，基本验证）

已验证：Issue 聚焦的上游/下游/尾部三组；PR 聚焦的 base/stacked/同 issue 三组；点节点换焦点、面包屑回退、底部小地图；从树点进聚焦时聚焦选中项；直接打开时回退到最近更新的 open 项（测试覆盖）。

### 状态与关系规则（52–57，已验证）

issue 状态按“已关闭 / 待办 / 进行中 / 待评审”推导，PR 用 GitHub 状态；只展示 GitHub 原生关系；不解析正文 `Fixes #`、不按文件或评审人推断；跨仓库只出 chip，不拉取。真实仓库的 12 个 issue 和 PR #13 与 GitHub 页面一致。

### 数据与刷新（58–66，部分验证）

已验证：打开时自动刷新；手动刷新；切换视图/布局不重新请求；缓存 TTL 与「刷新失败保留旧数据并标记已过期」由 `board.get` 测试覆盖；错误码到文案的映射有测试。

未验证：5 分钟定时刷新没有等待一个完整周期；限流的重试时间只在测试里覆盖；200 issue + 50 PR 的性能没有实测（当前最大真实数据是 12 个 issue）。

### 认证与错误（67–74，部分验证）

已验证：本机 gh token 路径可用（coordinator 在界面同意后，worker 执行 `gh auth token` 并成功取数）；无 token 和仓库不存在的错误界面；token 优先级（设置 > secrets > gh）由 `tests/t3` 覆盖；所有 GitHub 请求都在 worker 发出，frame 不联网。

未验证：粘贴 token 并保存的按钮没有在实机提交过；secrets 的实际落盘没有检查（只按代码路径确认写入 `orca.secrets`）；限流和网络错误的真实界面没有复现。

### 只读与跳转（75–77，按代码确认）

没有调用 GitHub 写接口；卡片和 chip 使用 `orca.shell.openExternal`；跨视图跳转在插件内部完成。外部链接的 Orca 确认弹窗没有触发过。

### 容器与适配（78–82，基本验证）

面板和编辑器是同一套界面；380px 面板隐藏标签、负责人、进度和行内聚焦按钮，保留编号、标题、状态、关系；宽页显示完整依赖树。浅色截图已验收；深色没有截到图：Orca 窗口可见时 `orca plugin shot --theme dark` 返回 `themeApplied: false`，样式里有 `html.dark` 变量但没有伪造深色图。视图/布局切换始终在顶部。

## T11 修掉的问题

- **跨仓库 chip 被右边缘裁切**：根因是 `.ghb-body` 使用默认 `content-box`，自身 padding 让内容比列宽多 20px，行尾被裁。改成全局 `box-sizing: border-box`；行尾 chip 允许换行，过长的跨仓库 chip 用省略号收缩。宽栏和 380px 窄栏都重新截图确认完整显示。
- **ResizeObserver 警告**：所有观察器的回调本来就已延迟到 `requestAnimationFrame`；T11 把宽度观察从“被自己改布局的节点”改为观察不会变形的 `document.body`，并在挂载前跳过 0 宽度测量；PR 树的观察器也接入 `AbortSignal`，重绘时断开。本次会话重新加载、切视图/布局和多次截图后，`orca plugin logs` 没有新的 `ResizeObserver loop` 行（旧的一条早于 T10 的延迟修复）。

## v0.1.0 code review 修复

- **GraphQL 拆成四组独立查询**：issue 核心、issue 关系、PR 核心、PR 栈。关系组或栈组失败时记日志并把对应关系留空，核心数据照常返回；核心组失败才让整轮刷新返回错误。删掉查了不用的 `issueType`、`stateReason`、`stack.size`/`stack.baseRefName`，`Person.name` 不再从查询取。
- **新增刷新命令**：`githubBoard.refresh`（「刷新关系看板」）由 worker 注册，向已打开的面板发 `board.refresh` 事件；面板收到后用 `refresh: true` 重新取数。
- **面板跟随数据变化**：订阅 `storage.onDidChange` 与 `settings.onDidChange`。demo 开关变化重新取数；token、gh 授权、仓库覆盖变化重新取数；刷新间隔变化重建定时器；面板关闭（`pagehide`）时释放全部订阅和定时器。
- **限流等待时间**：GraphQL 的 `RATE_LIMITED` 错误也会从响应的 `x-ratelimit-reset` 计算 `retryAfterMs`，界面已有的等待提示可以显示。
- **刷新间隔设置生效**：静默刷新读 `refreshIntervalMinutes`，最小 1 分钟；worker 的缓存 TTL 原本就按同一设置计算。
- **隐藏计数与空状态**：查询补不带 state 过滤的 `totalCount`，隐藏数 = 总数 − open 数；`empty` 仍按 open 数判断，open 为 0 时空状态会说明可能有已关闭项。
- **PR 聚焦尾部 issue chip**：接到与 Issue 尾部 PR chip 相同的跨视图跳转，不再直接打开浏览器。
- **Issue 聚焦点击语义**：节点卡片点击把焦点移到该节点（spec 用户故事 46），焦点卡片另给「在 GitHub 打开」按钮；依赖树仍是点行打开 GitHub、聚焦按钮换焦点。
- **窄栏 PR 树**：行内保留「栈 n/m」「同 issue n/m」文字提示，配合左边框和缩进，380px 下关系不会被完全藏掉，也不横向溢出。
- **重复实现收敛**：抽出 `src/ui/dom.ts`（元素构建、SVG 路径、取整）和 `src/ui/labels.ts`（issue/PR/评审状态中文标签、限流等待文案、空状态文案），6 个 UI 文件改用共享实现；统一同仓库判断与栈分组，`repoOverride` 只在一处读取；`prs.ts`/`pr-focus.ts` 改用 `board.ts` 的 `BoardSurface` 类型。
- **未做**：`pr-focus` 的状态更新仍是原地修改对象，没有像 `issue-focus` 那样返回新对象。焦点状态由 `renderPrView` 持有、再由 `board.ts` 重新读取，改成纯函数需要同时打通两层回调，改动面比这次审查修复大，先保持现状。

## 已知限制

产品限制见 README「当前限制」：单仓库、只读、不展开跨仓库、不支持 Projects v2、无筛选/搜索、无写操作、无 GitHub Enterprise、界面只有中文。

验收限制（上面各段已注明）：深色截图、实机鼠标点击 chip/卡片、5 分钟定时刷新、限流/网络错误、200+ 数据性能、命令面板实机触发。这些都有测试或代码依据，但没有在本次真实环境里逐项操作。
