# UI 形态（未决）

2026-12-07：以下三件事还没有定，等 UI 原型出来再拍板：

1. 关系怎么呈现：
   - A 状态泳道看板 + 局部连线
   - B 以某个 issue 为中心的聚焦关系视图
   - C 依赖树 / 路线图
2. 入口容器：编辑器标签页（宽）还是右侧栏面板（窄）。
3. issue 和 PR 是混在一个视图里，还是分成两个视图。

2026-12-07：已派一个 Orca worker 做可点击原型，三个变体 + 宽窄开关 + 混/分开关，只用合成数据。任务说明见 [`docs/prototype-spec.md`](../../prototype-spec.md) 和 [`docs/prototype-brief.md`](../../prototype-brief.md)。

2026-12-07：用户明确表示要看原型才能定夺。在原型回来并选定之前，不要进入实现。

2026-12-07：原型完成，位于 `prototype/index.html`（单文件、双击可开），截图在 `prototype/shots/`，取舍记录在 `prototype/README.md`。三个变体 A/B/C，另有两个开关：容器（编辑器标签页 / 右侧栏）和类型（Issue+PR / 只看 Issue / 只看 PR）。

2026-12-07：原型暴露了一个耦合：**入口和呈现方式绑在一起**。右上角的面板图标只有「右侧栏面板」这种贡献点才吃得到；而右侧栏约 380px 宽，A 看板在窄栏里会退化成横向滚动。反过来，选 A + 编辑器标签页，就得多一个文件（`newFiles` 新建文件 → 自定义编辑器打开），因为插件没有「全页视图」贡献点。

2026-12-07：原型的倾向是 A（状态泳道看板）+ Issue/PR 混在一个视图；B 适合追单个问题，C 适合排期。最终决定仍未拍板。

2026-12-07：用户看完原型后否决 A，保留 C（依赖树）和 B（聚焦视图）。同时要求 **Issue 和 PR 分开**：Issue 视图主要显示 issue 与 issue 的关系，行尾挂关联 PR；PR 视图主要显示 PR 与 PR 的关系，行尾挂关联 issue。这条取代上一条里「A + 混合视图」的倾向。

2026-12-07：仍待定：两个布局如何落到两个视图（各用一个，还是两个视图都能切）、入口容器、尾部关联的判定范围、PR 与 PR 关系的范围、默认视图、刷新方式。（已被下条取代）

2026-12-07：上述待定项的回答：

- 两个布局都保留在两个视图里：Issue 和 PR 都能切「依赖树 / 聚焦视图」。
- **尾部关联**只认官方关闭引用（closing references）；正文提及不算。
- PR 与 PR 的关系做两种：PR 栈（**硬关系**，实线）和同一个 issue 的多个 PR（**软关系**，虚线或分组）；文件重叠、同评审人不做。
- Issue 视图显示所有 open issue，按 epic / 父 issue 分组，没父的放「未归入 epic」；**已关闭**的默认隐藏，给「显示已关闭」开关。
- 默认打开 Issue 视图。
- 刷新：打开时 + 手动按钮 + 界面可见时每 5 分钟静默刷新；不做实时推送。

2026-12-07：仍未定：

- 入口：右侧栏面板，还是编辑器标签页。用户担心指针文件麻烦，正在核对最低摩擦的打开方式。
- PR 视图的依赖树按什么分组（栈 / 关联 issue）。
- PR 聚焦视图第一次打开时聚焦哪个 PR。
- 每个视图的默认布局（倾向 Issue = 依赖树，PR = 聚焦视图）。

2026-12-07：入口的技术结论（SDK 复核）：

- 命令（`commands` + `main`）可以在 worker 里用 `editor.open` 打开插件自己的 customEditor；需要 `workspace:write`。路径要在工作区内，`.orca/` 可以用（推断）。
- 指针文件不需要用户手动建：命令第一次运行时自动写 `.orca/board.ghboard`，之后直接打开。把 `.orca/` 加进 `.gitignore` 就不会出现在 git status。
- `newFiles`（标签栏「+」）不提示文件名，会在仓库根创建 `untitled.ghboard` / `untitled-2.ghboard`，2 次点击；不能指定隐藏路径。
- 右侧栏面板没有程序化打开的方法；只能用户点面板图标，或 CLI `orca plugin open`。
- 同一个 HTML entry 可以同时做 panel 和 customEditor。

2026-12-07：据此的建议：两个入口都做——编辑器标签页为主（命令/快捷键，1 个动作，自动创建隐藏指针文件），右侧栏为辅（点图标，随时可见）。如果用户坚持「+」入口，可再加 `newFiles`，但会在仓库根留下 `untitled.ghboard`。用户尚未就此拍板。

2026-12-07：上述仍未定项的回答：

- 入口：两个都做，编辑器标签页为主，右侧栏为辅。见 [ADR-0004](../../adr/0004-two-entries-editor-primary.md)。
- PR 视图的依赖树：按 PR 栈分组；不在栈里的按关联 issue 分组；没有 issue 的放「独立 PR」。
- 聚焦视图第一次看谁：PR 先看当前分支的 PR，没有就最近更新的 open PR，再没有就空状态；Issue 优先刚选中的，否则最近更新的 open issue。
- 默认布局：首次 Issue = 依赖树、PR = 聚焦视图；之后记住每个视图上次的选择。

2026-12-07：仍未定：

- 状态徽章的来源：GitHub 的 `Issue.status`（公共预览）/ Projects v2 的 Status / 自己从 open-closed 和关联 PR 推导 / 只显示 open-closed。
- token 获取方式：自动读本机 `gh auth token` / 手动粘贴。
- 跨仓库关联是否显示（例如另一个仓库的 PR 关闭了本仓库的 issue）。

相关：[项目一句话](../project/brief.md)、[仓库绑定](../decisions/repo-binding.md)、[Orca 插件能力](../subsystems/orca-plugin-sdk.md)、[词汇表](../../../GLOSSARY.md)、[ADR-0001](../../adr/0001-split-issue-and-pr-views.md)。
