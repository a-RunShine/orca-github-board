# I wanna see the issues! — Wiki

本 wiki 记录这个项目的决定、调研和未决问题。所有结论都带日期；代码相关结论带提交号。来源（issue、调研、对话）只引用，不复制。

## 当前状态

2026-12-08：v0.2.5 准备发布。显示名改为 `I wanna see the issues! (unofficial)`，补了非官方声明；安装包从 8.1 MB 压到约 1.3 MB。社区目录里 v0.2.4 处于 `under-review`（名字、体积），合并并打 `v0.2.5` tag 后会自动重查。背景见 [issue #29](https://github.com/a-RunShine/orca-github-board/issues/29)。

## 项目与决定

- [项目一句话与当前阶段](project/brief.md) — 要做什么、现在到哪一步
- [关系范围](decisions/relationship-scope.md) — 第一版只画哪些关系
- [仓库绑定](decisions/repo-binding.md) — 看板如何决定看哪个仓库
- [只读第一版](decisions/read-only-v1.md) — 为什么先不做写操作
- [UI 形态](decisions/ui-shape.md) — C+B、Issue/PR 分开、双布局、双入口、状态推导

## 子系统与调研

- [Orca 插件能力](subsystems/orca-plugin-sdk.md) — 能做/不能做什么，推荐架构
- [GitHub 关系数据](subsystems/github-relations.md) — 哪些关系有官方字段、取数成本

## 流程

- [仓库设置](process/repo-setup.md) — issue tracker、标签、领域文档
- [v0.1.0 spec 与 tickets](process/spec-v1.md) — spec #1、11 张子 issue 与阻塞边
- [v0.1.0 实现与验收](process/implementation.md) — 提交范围、两个入口、真实仓库冒烟、用户故事逐段结论
- [发版节奏](process/release-cadence.md) — 什么时候发版、怎么定版本号

## 未决

暂无。v0.1.0 已实现并完成自用验收；深色截图、实机点击和限流等未覆盖项记录在[实现与验收](process/implementation.md)。
