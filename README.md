# I wanna see the issues!

一个非官方的 Orca 插件，与 GitHub 无隶属或背书关系。它把 GitHub issue、PR 或本地 `.scratch/` 议题之间的关系显式画出来，而不是平铺成互不相干的卡片。看板默认跟随当前工作区，支持在插件内打开**详情抽屉**查看正文、Diff、**局部关系图**并发表评论与 PR 轻量评审。

## 两个入口

- **编辑器标签页（主入口）**：命令面板执行「打开 issue 看板」，插件会在当前工作区下创建 `.orca/board.ghboard`（指针文件，只是让 Orca 用本插件打开），并打开一个全宽标签页。之后可以直接打开这个文件。
- **右侧栏面板（辅助）**：在 Orca 右侧栏的插件面板里点「I wanna see the issues!」图标。窄栏下会隐藏负责人等次要信息；编号、标题、状态、关系和标签都保留，标签排在标题下一行。

两个入口是同一套界面，只是宽度不同。

## 安装

在本机开发：

```sh
orca plugin dev load /path/to/orca-github-board
# 第一次会要求批准，按输出里的提示加 --approve <fingerprint>
```

从 GitHub 安装（仓库根目录就是插件根目录）：

```sh
orca plugin install a-RunShine/orca-github-board
```

安装或加载时 Orca 会列出插件要的权限：在独立 Node 进程里跑代码、读工作区、写 `.orca/` 下的指针文件、用自己的 storage / secrets / settings。看板不申请写 GitHub 的能力。

## GitHub token

按下面的优先级取 token：

1. 插件设置里的专用 token（`githubToken`，适合最小权限）。
2. Orca 加密 secrets 里保存的 token（在错误界面的输入框粘贴后保存）。
3. 本机 `gh auth token`，但需要先在界面里点「读取本机 gh 的 token」同意一次。

都不行时看板显示「还没有 GitHub token」，可以粘贴 token、允许读取 gh，或重试。token 只进 secrets，不写日志、不进 storage、不进指针文件。需要的 scope：私有仓库 `repo`；读组织级 issue 类型 `read:org`；不需要 `read:project`。

## 详情抽屉、筛选与工作区隔离

- **详情抽屉**：在 GitHub 数据源下点击 Issue/PR 行或尾部关联芯片，在插件内滑出详情抽屉（宽屏双栏工作台、窄侧栏单栏/标签页），支持按需拉取正文、讨论、PR 改动文件 Diff 与已有行内评审评论，顶部固定展示所属父级、关联 PR 与可逐层展开的**局部关系图**；「在 GitHub 打开」保留为次要入口。本地 `.scratch/` 模式下点击本地议题仍直接打开 `.md` 文件。
- **有限写操作**：抽屉内支持发表普通评论与提交 PR 轻量评审（`Approve` / `Request Changes` / `Comment` + 总评），提交后即时同步看板 PR 评审徽标；不修改标签、负责人、里程碑或关闭/合并状态。
- **看板浏览与筛选**：**执行顺序**按波次阶梯缩进，**依赖树**与**执行顺序**均支持分组折叠；顶部提供编号/标题本地快搜与四档已关闭范围（`仅开放` / `近 7 天已关闭` / `近 30 天已关闭` / `全部已关闭`）；右侧栏面板按工作区独立暂存与还原抽屉、筛选与折叠状态。

## 示例数据模式

截图和演示用固定的合成数据（仓库 `example-org/waypoint`），不联网、不需要 token。开发时用：

```sh
orca plugin dev request . board.setDemo --data '{"on":true}'
```

面板右上角出现「示例数据」徽章。`board.setDemo {"on":true,"variant":"empty"}` 和 `{"variant":"stale"}` 分别给空仓库和过期状态。截图清单见 [`docs/shots/README.md`](docs/shots/README.md)。

## 当前限制

- 只服务一个仓库，不跨仓库聚合；跨仓库关联只显示 `owner/repo#N` 外链，不拉取、不画线。
- 写操作仅限抽屉内发表普通评论与 PR 轻量评审（不含新建/回复行内评审评论，不改标签、负责人、标题或关闭/合并状态）。
- 不支持 Projects v2、自定义字段、GitHub 公共预览的 `Issue.status`。
- 不做按标签 / 负责人 / 里程碑筛选，也没有 Webhook 或低于 5 分钟的轮询。
- 不解析正文里的 `Fixes #`，不按改动文件或评审人推断关系。
- 不用头像和远程图片；界面只有中文。
- 不支持 GitHub Enterprise Server、GitLab 等；不做移动端。

## 开发与验证

```sh
orca plugin test .       # worker 行为测试（board.get 测试缝）
orca plugin validate .   # manifest / 文件校验
orca plugin check .      # 加载每个入口并静态检查
orca plugin dev reload . # 改代码后重载
```

提交前自动跑上面三条检查（一次配置）：

```sh
git config core.hooksPath .githooks
```

钩子在 `.githooks/pre-commit`；确实无关的失败可以用 `git commit --no-verify` 跳过。

重拍截图：

```sh
scripts/shots.sh          # 全部
scripts/shots.sh rail     # 只拍名字含 rail 的图
```

截图流程和已知坑见 [`docs/shots/README.md`](docs/shots/README.md)。

更多设计背景在 [`docs/wiki/`](docs/wiki/index.md)，调研在 [`docs/research/`](docs/research/)，原型在 [`prototype/`](prototype/)。
