# 仓库设置

2026-12-07：仓库为公开仓库 `a-RunShine/orca-github-board`。

2026-12-07：issue 与 spec 记在这个仓库的 GitHub Issues，用 `gh` 操作。配置见 [`docs/agents/issue-tracker.md`](../../agents/issue-tracker.md)。

2026-12-07：triage 使用五个默认标签：`needs-triage`、`needs-info`、`ready-for-agent`、`ready-for-human`、`wontfix`。配置见 [`docs/agents/triage-labels.md`](../../agents/triage-labels.md)。

2026-12-07：领域文档用单上下文布局：根目录 `GLOSSARY.md` + `docs/adr/`。配置见 [`docs/agents/domain.md`](../../agents/domain.md)。

2026-12-07：仓库根目录的 agent 说明文件是 `AGENTS.md`。

2026-12-07：本 wiki 的位置是 `docs/wiki/`，和 `docs/agents/` 并列。用户已确认。

2026-12-12：编排代码评审约定：通过 Orca orchestration 派发评审 worker 时，要求其把完整评审报告写入指定 scratch 文件路径再发 `worker_done`，避免长报告被 `worker-read` 截断导致多轮追问；同时在 `.githooks/pre-commit` 中机械拦截 `innerHTML`/`outerHTML`/`insertAdjacentHTML` 并在本机具备 `tsc` 时运行未使用局部变量检查。
