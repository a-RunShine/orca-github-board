# 发布与安装

适用于带版本号（`vX.Y.Z`）的 spec 收尾。只在 spec 的所有票合并后执行。

## 合并前

1. 把 `orca-plugin.json` 的 `version` 改成 spec 的版本；顺手搜一遍 README 和 docs 里过期的当前版本。
2. 重拍受影响的截图：`sh scripts/shots.sh`（可加名字过滤，例如 `sh scripts/shots.sh rail`）；脚本产出 WebP，更新 `docs/shots/README.md` 的表格和复现说明。主分支保持 tracked 总量 ≤ 2 MB，`docs/shots` 不放 PNG（pre-commit 会拦）。
3. 跑 `orca plugin test .`、`orca plugin validate .`、`orca plugin check .`。
4. 决策有变时更新 `docs/adr/` 和 `GLOSSARY.md`。
5. PR 标题用 `vX.Y.Z：…`；正文里每个关闭项单独一行 `Closes #N`，spec 和票都要列。

## 合并后

1. 主工作区更新：`git fetch origin && git merge --ff-only origin/main`。
2. 安装或更新到已合并的 main：
   - 首次安装：`orca plugin install a-RunShine/orca-github-board@main`
   - 之后更新：`orca plugin update a-runshine.github-board`
   安装到具体 commit 的插件不会跟随新版本；用 `@main` 安装。
3. 卸掉开发插件（`orca plugin dev unload <目录>`），让已安装版本生效。
4. 删除本次的 worker 工作区和已合并的分支。

## 验证

`orca plugin list` 显示的版本应与 spec 一致；打开看板确认能取到当前仓库的数据。

## 目录上架状态

社区目录由 `stablyai/orca-community-plugins` 生成，索引依据是 GitHub topic `orca-plugin` 加 `vX.Y.Z` tag。只改 main 不会触发重查，必须发新 tag。

查状态：`https://raw.githubusercontent.com/stablyai/orca-community-plugins/main/status.json`，按 `a-runshine/orca-github-board` 找：

- `state: listed`：已上架。
- `state: rejected`，且 `reasons[].category` 是 `under-review`：等人工复核，不是违规拒绝；`detail` 写明卡在哪（例如 `name, size`）。按 detail 改完发新 tag，索引器会自动重查。
- 其它 `rejected`：按 `reasons` 修，再发新 tag。

目录的体积检查看 tagged 树的总大小。本地 pre-commit 和 `.github/workflows/package-budget.yml` 守着 2 MB 预算与「`docs/shots` 不出 PNG」。
