# 原型任务 spec

## 目标

为 Orca 的 GitHub 关系看板做一个可点击、可切换的 UI 原型，帮助用户决定「关系怎么呈现」和「入口放在哪」。

## 必读，按顺序

1. `docs/prototype-brief.md` —— 完整需求、已定决定、约束、交付物。
2. `/Users/sunshine/.claude/skills/prototype/SKILL.md` 和同目录的 `UI.md` —— 原型方法：三个结构不同的变体、底部切换条、`?variant=`。
3. `docs/research/2026-12-07-orca-plugin-sdk.md` —— Orca 插件能力边界，原型不要越过。
4. `docs/research/2026-12-07-github-relations.md` —— 关系种类，示例数据要覆盖。

参考截图（只读，不要复制进仓库）：`/private/tmp/claude-501/-Users-sunshine-orca-workspaces-orca-github-----/232622d4-4f38-4daa-b349-3b95f1d6e904/images/2.png`。它显示用户想点击的两个入口：标签栏的「+」和右上角的视图/面板图标。

## 工作目录

`/Users/sunshine/orca/workspaces/orca-github看板/起源`

## 产出

- `prototype/index.html`
- `prototype/README.md`
- `prototype/shots/`（如果环境里有可用的浏览器；v0.2.5 起移出主分支，需要时见 git 历史）

## 规则

- 只写 `prototype/` 目录；不要改其他文件，不要 `git add` / `commit` / `push`。
- 只用合成数据；不要读取或引用用户的任何私有仓库、账号或 token 数据。
- 单文件、双击可开、无构建、无外网依赖。
- 三个变体必须结构不同，不是换颜色。

## 完成后报告

- 文件路径和打开方式。
- 三个变体各自的取舍，以及你推荐哪一个、为什么。
- 截图路径。
- 用户在拍板前还应该注意的一个风险。
