# 发版节奏

2026-12-08：定下发版触发条件，操作细节写在 [发布与安装](../../agents/release.md) 的「什么时候发版」。

- 目录用户能感知到的变化就发版，修复也算；内部重构、文档、元数据这类看不见的改动跟下一个有感版本走，不单独占 tag。
- 影响已有用户的修复单独发 patch，不为了凑批次压着。
- 版本号：小改动只升最后一位（patch），新功能升 minor；需要用户重新批准权限、或旧配置/状态不兼容时在 PR 里标破坏性。0.x 阶段不急着冲 1.0。
- 门槛：`test` / `validate` / `check` 与体积 CI 通过；界面变了才重拍截图；不写 release notes，PR 正文就是记录。

依据：目录安装拿到的是目录提供的 release（tag），只合 main 不打 tag，修复到不了目录用户手里；`orca plugin install --help` 与 `orca plugin update --help` 对两种安装来源的说明。
