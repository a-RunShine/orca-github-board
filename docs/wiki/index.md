# I wanna see the issues! — Wiki

本 wiki 记录这个项目的决定、调研和未决问题。所有结论都带日期；代码相关结论带提交号。来源（issue、调研、对话）只引用，不复制。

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

## 未决

暂无。v0.1.0 已实现并完成自用验收；深色截图、实机点击和限流等未覆盖项记录在[实现与验收](process/implementation.md)。
