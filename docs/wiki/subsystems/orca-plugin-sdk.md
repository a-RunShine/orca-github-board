# Orca 插件能力

2026-12-07：在本机 Orca 1.4.292 上核对。完整证据见 [`docs/research/2026-12-07-orca-plugin-sdk.md`](../../research/2026-12-07-orca-plugin-sdk.md)。

## 推荐架构

2026-12-07：`trusted-worker` 后台 Node 进程取数据 + `ui: "html"` 的右侧栏面板画界面；需要全宽看板或关系图时，再加一个 `customEditors` 编辑器标签页。

## 能做

- 右侧栏面板（`panels`），最多 64 个。
- 编辑器标签页（`customEditors`），最多 16 个；这是最宽的展示面。
- HTML/CSS/JS、SVG、Canvas；第三方库要打包进插件目录。
- worker 用 Node API、`child_process`、网络请求。
- token 存 `secrets`（macOS 走 os-keyring）。
- 设置存 `settings`，数据存 `storage`。
- 命令、快捷键、状态栏条目、事件、钩子。

## 不能做

- 插件 frame 不能直接联网；`fetch('https://api.github.com/...')` 会失败。所有请求必须放 worker。
- 不能加载远程图片、CDN、iframe；表情/头像要 worker 转 data URL。
- 普通 `components` 面板不能碰 DOM，也不能画 SVG/Canvas，只能使用固定组件树。
- 没有「插件全页视图」；最宽是编辑器标签页。
- 没有宿主提供的 GitHub OAuth，token 要用户自己填。

## 开发流程

2026-12-07：`orca plugin create / types / dev watch / test / check / validate / inspect / install / open / logs`。TypeScript/TSX/JSX 由 Orca 转译，不做类型检查。

## 先例

2026-12-07：社区已有插件分别验证了「关系图」（`orca-json-visualizer`）、「worker 联网 + 面板」（`orca-news-feeds`）、「依赖关系看板」（`beads-orca`）；没有找到 GitHub 数据的看板插件。
