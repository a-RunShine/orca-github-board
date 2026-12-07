# 只显示 GitHub 原生记录的显式关系

2026-12-07：决定：看板只画 GitHub 原生记录、可被 API 直接读取的关系。**硬关系**（父子 issue、阻塞、PR 关闭 issue、PR 套 PR）用实线；**软关系**（重复、相关）用虚线。不解析正文里的 `Fixes #` 或提及，不按改动文件重叠或同一评审人推断关系。

理由：用户要的是「把关系显现出来」，不是「猜关系」。文本解析和文件重叠会带来误报和噪声，线一多就看不清。

## Considered Options

- 解析正文提及：覆盖更广，但会把「顺便提到」当成关系，噪声大。
- 文件重叠 / 同评审人：需要拉更多数据，且不是依赖或顺序关系。

## Consequences

- 真实仓库看起来可能比 GitHub 网页上的「mentioned this issue」稀疏；这是有意的。
- 依赖 closing references、sub-issues、issue dependencies、stack 等 GraphQL 字段。
