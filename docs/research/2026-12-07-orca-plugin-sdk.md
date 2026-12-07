# Orca 插件 SDK 能力调研（2026-12-07）

调研对象：本机 Orca 1.4.292（`/Applications/Orca.app`）。除标注「推断」外，结论都在本机 SDK 文件、CLI 输出或已安装插件中核对过。

## 结论

这个插件可做，不需要改 Orca 本体。

推荐组合：

1. `trusted-worker`：后台 Node 进程，负责用 token 调 GitHub API。
2. `ui: "html"` 的右侧栏面板：负责日常浏览和关系列表。
3. 可选 `customEditors`：编辑器标签页，负责全宽看板或关系图。

普通 `components` 面板画不了关系线，最多用 `Tree` / `Table` 表达「谁依赖谁」。

## 能加什么（`contributes.*`）

- `panels`：右侧栏面板，最多 64 个。`entry` 配 `ui: "html"` 或 `"components"`。
- `customEditors`：按扩展名接管编辑器标签页，最多 16 个；占满编辑区，不是整个窗口。
- `newFiles`：标签栏「+」菜单或命令面板里创建空文件，随后用匹配的编辑器打开。
- `commands` / `keybindings`：命令面板 / 快捷键。带 `action` 的只跑内置动作；不带 `action` 必须配 `main`。
- `statusBarItems`：状态栏条目；有 `main` 时 worker 常驻，适合后台轮询。
- `settings`：Settings 里的插件配置项，最多 64 个。
- 外观类：`themes`、`terminalThemes`、`iconThemes`、`fonts`、`syntaxes`、`languagePacks`。
- 其他：`vmRecipes`、`mcpServers`、`events`、`hooks`。
- 保留、必须为空数组：`agentHarnesses`、`skills`、`taskSources`、`connections`、`sidebarCards`。

没有「插件全页视图」这个贡献点。全宽展示只能走自定义编辑器标签页。

## 执行模式

- `data`：主题、语法、翻译等内容，不跑代码，不需要批准。
- `declarative`：内置动作命令、快捷键、状态栏、环境配方，不启 worker。
- `sandboxed-ui`：面板和自定义编辑器，跑在沙箱 frame 里，只有浏览器环境，没有 Node。
- `trusted-worker`：增加 `main` Node 后台进程，可接事件、钩子、需要代码的命令和面板。

后台 worker 是 `child_process.fork` 出来的独立 Node 进程，Node API、`child_process`、网络都可用。frame 里只能调 `window.orca`，不能 require Node。

## 渲染与网络

- `components` 面板只能返回固定组件树，不能碰 DOM（`orca.d.ts:170-172`）。
- `ui: "html"` 面板和自定义编辑器可以写任意 HTML/CSS/JS、SVG、Canvas。第三方库要打包进插件目录或内联，不能用 CDN。
- **frame 不能联网**：作者指南写明「No network: requests outside the plugin's files fail」；CSP 是 `connect-src 'none'` / `'self'`，主进程还把插件 frame 的 session 代理到一个关闭的本地端口。`fetch('https://api.github.com/...')` 会失败。
- **worker 可以联网**：社区插件 `faisalmuhammad/orca-news-feeds` 的 worker 直接 `fetch` RSS/Reddit/HN。
- 没有 `network` / `http` 这个 capability。联网不是按能力授权，而是「批准 trusted-worker 会跑代码」这一层。
- 远程图片（头像）不能用，CSP 只允许 `self` / `data:`；需要 worker 转成 data URL。

## 权限、密钥、设置、存储

- `capabilities` 15 个值：`workspace:read`、`workspace:write`、`agent:read`、`agent:launch`、`terminal:send`、`terminal:read`、`notifications:show`、`storage:own`、`secrets:own`、`settings:own`、`appearance:write`、`workspace:create`、`automation:read`、`automation:write`、`history:read`。最多 32 项。
- 安装时 `orca plugin inspect` 列出会拿到什么；加载代码或能力时返回 `approval_required`，用户确认后重跑 `--approve <fingerprint>`。
- GitHub token 放 `secrets`（`secrets:own`，macOS 走 os-keyring）。`settings` 没有密码类型，不要放 token。
- `storage` 按 key 存 JSON，worker 与面板共用。

## 开发流程

```sh
orca plugin create ./board --template panel --json
orca plugin types .
orca plugin dev watch . --check --shot .orca/shots --json
orca plugin test . --json
orca plugin check . --json
orca plugin validate . --json
orca plugin inspect . --json
orca plugin install . --approve <fingerprint>
orca plugin open <plugin-key> --panel board
orca plugin logs <plugin-key>
```

TypeScript/TSX/JSX 直接加载，Orca 负责转译，不做类型检查。第三方包用 esbuild 打包，`--external:orca --external:'orca/*'`。

## 先例

- `stablyai.orca-docx`：`sandboxed-ui` 自定义编辑器，单 HTML 内联 JSZip，离线。
- Excalidraw、Spreadsheet、SQLite Browser、Image Markup：自带 bundle 的编辑器。
- `faisalmuhammad/orca-news-feeds`：worker 联网 + HTML 面板。
- `faisalmuhammad/orca-graphiql`：worker + secrets + 自定义编辑器 + 面板。
- `faisalmuhammad/orca-json-visualizer`：自定义编辑器里的交互关系图。
- `Roflochinsky/beads-orca`：trusted-worker + HTML 面板的任务看板，带依赖关系、设置和状态栏。
- 没有找到 GitHub 数据的看板插件。

## 硬限制

- frame 不能直接联网；所有请求放 worker。
- 不能加载远程图片 / CDN / iframe。
- `components` 面板不能画 SVG / Canvas。
- 没有插件全页视图；最宽是编辑器标签页。
- 没有宿主提供的 GitHub OAuth，token 要用户自己填。
- worker 权限很大，批准时要明确告知它能读本机文件和联网。

## 证据

- `/Applications/Orca.app/Contents/Resources/plugins/declarative/orca.d.ts:110-111,170-172`
- `/Applications/Orca.app/Contents/Resources/plugins/types/orca-frame.d.ts:89-96`
- `/Applications/Orca.app/Contents/Resources/plugins/types/orca-worker.d.ts:104-116`
- `/Applications/Orca.app/Contents/Resources/plugins/types/orca-host.d.ts:145-150,163-168`
- `/Applications/Orca.app/Contents/Resources/app.asar.unpacked/out/cli/skills/bundled-skill-guides.js:3382-3384,3399,3457,3890,3905,3913,3935,4026,4050,4067,4088`
- `/Applications/Orca.app/Contents/Resources/app.asar.unpacked/out/cli/plugins/authoring/plugin-frame-templates.js:17-54`
- `/Applications/Orca.app/Contents/Resources/app.asar.unpacked/out/cli/plugins/authoring/plugin-editor-template.js:69-83`
- `/Applications/Orca.app/Contents/Resources/app.asar.unpacked/out/main/plugin-host-entry.js:1`
