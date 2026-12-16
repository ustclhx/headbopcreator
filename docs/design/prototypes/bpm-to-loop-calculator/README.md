# /bpm-to-loop-calculator 设计样张（本地样张，设计师 2026-12-16 确认）

每块画板：同名 `.html`（离线可开，共用同目录 `styles.css`、无脚本）+ 1× 整页 `.png`。由本地开发服务器上的实页截取，用 `@headbopcreator/ui` 现有组件（Input、Label、Button、工作台同款选项按钮）与现有 token，无新增 token 或组件。
页面套用站内长文页 `SitePageView` 版式（面包屑 + H1 + 导语），正文上方插入计算器卡片（与工作台分组卡同样的 `rounded-2xl border-2 bg-card`）。

| 画板 | 宽 | 主题 | 状态 |
|---|---|---|---|
| Desktop-Light / Desktop-Dark | 1440 | 浅 / 深 | 正常态，默认值 120 BPM · 8 拍 · 30 fps（与预渲染直出一致） |
| Tablet-Light | 768 | 浅 | 正常态（鼠标），结果卡已在 640 变两列，与桌面同版式 |
| Mobile-Light / Mobile-Dark | 390 | 浅 / 深 | 正常态，分享链接 ?bpm=128&beats=8&fps=30（有取整漂移） |
| Mobile-Clamped-Light | 390 | 浅 | 补充态：260 BPM 超出工作台 70–190，按钮写「Open in maker at 190 BPM」并提示可用半速 130 BPM |
| Mobile-Error-Light | 390 | 浅 | 错误态：BPM 清空 |
| Mobile-Error-Dark | 390 | 深 | 错误态：BPM 500（超出 40–300），结果区换成提示，按钮禁用；超过两位小数（如 261.8182）同一位置换成「Enter a tempo with up to two decimal places.」，其余相同 |

不适用：加载态、空态——本页不取数据，计算在浏览器里即时完成；输入清空即错误态。
390 宽画板按触屏取图（粗指针，输入框与拍数预设高 44，五个预设整组另起一行）；768 与 1440 按鼠标取图（同高 36）。
全部画板 390 / 768 / 1440 宽零横向溢出、零控制台错误。

## 第 2 轮（设计师意见）改动
- Beats 预设改为常规尺寸按钮，与输入框同高（鼠标 36、触屏 44）；窄屏五个预设整组另起一行。
- 间距按 §3.4：字段之间 16（gap-4），标签到控件、控件到说明 6（gap-1.5），按钮之间 8。
- 补 768 浅色正常态。结果顺序改为 Loop length、Rounded 在前；输入框边框改用 muted-foreground（与背景对比 ≥ 3:1）；导语删去 at the same BPM，步骤 5 说明超出范围时按最接近的速度打开。
- 第 3 轮：390 宽 5 块改为触屏模拟下把视口拉到内容高度、回到页顶截普通视口（不用 fullPage），成图实测 Beats 输入框与拍数按钮均为 44px。
