# 实现约定

## 票里的具体验收例子先变成 fixture

票里出现具体编号、波次或顺序（例如“#1 epic 六波，第 1 波是 #2”）时，先把例子写成复现它的测试或 fixture，再实现。单测全过不代表票的验收过了。

- 模型/worker 行为：在 `board.get` 测试缝里使用和票一致的编号与关系。
- 无法用历史数据复现（相关 issue 已关闭等）：在 PR 里写明原因，并用当前数据的等价检查替代（例如现在 open 的依赖图）。
- UI 票：除了测试，给出可复现的截图或几何证据，不要只凭“代码看起来对”。截图流程、宿主限流和状态重挂的坑见 `docs/shots/README.md` 和 `scripts/shots.sh`。

## 完成前

- `orca plugin test .`、`orca plugin validate .`、`orca plugin check .` 全过（提交前钩子也会跑）。
- 票的每条验收标准逐条对照，不把“有测试”当成“验收过”。
