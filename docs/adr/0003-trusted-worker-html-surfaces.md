# 用 trusted-worker 取数，用 HTML 面板/编辑器渲染

2026-12-07：决定：插件用 `trusted-worker`（后台 Node 进程）调 GitHub API；界面用 `ui: "html"` 的右侧栏面板和自定义编辑器渲染。普通 `components` 面板只用于不需要画关系线的辅助界面。

理由：Orca 插件 frame 不能直接联网（CSP `connect-src 'none'`，且 session 被代理到关闭的本地端口），所有网络请求必须在 worker。普通 `components` 面板不能碰 DOM，也不能画 SVG/Canvas，无法呈现关系线。

## Considered Options

- `components` 面板 + 宿主 HTTP：SDK 没有通用 HTTP host 方法，且面板不能画线。
- frame 直接 `fetch` GitHub：被 CSP 和代理拦截。
- 独立本地服务：多一个进程和端口，安装和权限更复杂。

## Consequences

- 安装时需要用户批准「插件可以跑代码、可以联网」。
- 头像等远程图片需要 worker 转 data URL。
- 接口和数据契约要同时供面板、编辑器、worker 使用。
