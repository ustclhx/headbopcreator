# AI 助手引荐访客的选填问题（本地样张）

每块画板：同名 `.html`（离线可开，共用同目录 `styles.css`、无脚本）+ 1× 视口 `.png`，由本地开发服务器上的实页截取。
卡片与导出后提示卡 `PostExportCard` 同款（`rounded-xl border bg-background p-3`），只用现有组件（Button、Textarea）与 token。
位置：首页导出区分享按钮之后；`/create` 结果区分享按钮之后（同一组件，不另画）。

| 画板 | 宽 | 主题 | 状态 |
|---|---|---|---|
| Desktop-Light / Desktop-Dark | 1440 | 浅 / 深 | 正常态（鼠标） |
| Mobile-Light / Mobile-Dark | 390 | 浅 / 深 | 正常态（触屏） |
| Mobile-Error-Light / Mobile-Error-Dark | 390 | 浅 / 深 | 提交失败：文字保留，可再试 |

不适用：加载态、空态（不取数据，不符合条件时整块不出现）。提交成功后换成一句感谢，5 秒后收起。
