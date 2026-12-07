# 关系范围

2026-12-07：第一版只画 GitHub 原生记录的关系：

- 父子 issue（sub-issues）
- 阻塞 / 被阻塞（issue dependencies）
- PR 关闭的 issue（closing references）
- PR 套 PR（stacked PRs）
- 重复 / 相关（duplicate / relates-to），用虚线，和硬关系区分

2026-12-07：不画同标签、同里程碑、同负责人这类间接关系。理由：数据虽然有，但线一多就看不清，反而破坏「把关系显现出来」的目的。

2026-12-07：不解析正文里的 `Fixes #`，也不按改动文件重叠推断关系。前者有官方字段；后者是猜的，容易错。

数据来源与可用性见 [GitHub 关系数据](../subsystems/github-relations.md)。
