# I wanna see the issues!

一个 Orca 插件：把 GitHub issue 与 PR 之间的关系显式画出来，而不是平铺成互不相干的卡片。

当前版本与发布状态见 `docs/wiki/index.md` 的「当前状态」；设计材料在 `docs/research/` 和 `docs/adr/`，原型在 `prototype/`。

## 给 agent 的约定

- 仓库是公开的。不要提交任何私有仓库的数据、token、个人账号信息。
- 原型和演示数据一律用合成数据，并在界面上明确标注「示例数据」。
- 与用户沟通用平实的中文，少用缩写和术语；技术细节按需展开。

## Agent skills

### Issue tracker

Issues and specs live in this repo's GitHub Issues (`a-RunShine/orca-github-board`), driven by the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

The five canonical triage labels keep their default names. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` at the repo root and ADRs in `docs/adr/`. See `docs/agents/domain.md`.

### Implementation and review

- Turning a ticket's examples into fixtures: `docs/agents/implementation.md`.
- Review checklist: `docs/agents/review.md`.
- Version bump, screenshots, install: `docs/agents/release.md`.
- Commit checks (one-time setup): `README.md` 的「开发与验证」.
