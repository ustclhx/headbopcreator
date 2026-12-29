# 项目设计稿索引

已确认的设计稿副本与索引（流程见 `ui-design` 技能与 `docs/design-system.md` §8.2）。
关卡检查：页面在下表中有一行，且「副本文件」（相对本目录）存在。确认者见 §8.2：视觉方向、首页与核心流程的整体改版由使用者本人在会话中确认，写「使用者：原话」；其余由设计师按设计规范确认，写「设计师：依据」；项目没有设计师时全部由使用者确认。

| 页面 / 路由 | 画布链接 | 确认日期 | 确认者与依据 | 副本文件 | 所属 change |
|---|---|---|---|---|---|
| `/examples` | 无画布：看图验收（沿用 `/presets` 的 `SitePageView` 版式，PR #21 第 2 轮实页截图） | 2026-12-15 | 设计师（设计师 bot）：第 2 轮看图通过，确认此次看图即本页设计确认；依据：套用已上线 `/presets` 版式，只用现有 token 与组件，非视觉方向、首页或核心流程改版；第 1 轮退回（Keep reading 深色对比度、Play／Stop 位置与触屏点按区、卡片底部对齐、MP4 重做提示）已改 | `examples/examples-page-1280-light.png`、`examples/examples-card-1280-light.png` | 无（小任务，PR #21） |
| `/ai-headbop-video` | 无画布：看图验收（沿用站内长文页 `SitePageView` 版式，PR #24 实页截图） | 2026-12-15 | 设计师：看图通过并确认此次看图即本页设计确认；依据：沿用站内长文页版式，只用现有 token 与组件（含 `@headbopcreator/ui` 的 `Breadcrumb`），非视觉方向、首页或核心流程改版 | `ai-headbop-video/ai-headbop-video-page-1280-light.png` | 无（事项 322-B，PR #24） |
| `/photo-headbop-maker` | 无画布：看图验收（沿用站内长文页 `SitePageView` 版式，PR #27 实页截图） | 2026-12-16 | 设计师：看图通过并确认此次看图即本页设计确认（三张配图与版式）；依据：沿用站内长文页版式，只用现有 token 与组件，非视觉方向、首页或核心流程改版 | `photo-headbop-maker/photo-headbop-maker-1280-light.png`、`photo-headbop-maker/photo-headbop-maker-390-dark.png`、`photo-headbop-maker/hero-closeup-1280-light.png`、`photo-headbop-maker/circle-sticker-body-closeup.png`、`photo-headbop-maker/oval-green-closeup.png` | 无（事项 P1-2，PR #27） |
| `/bpm-to-loop-calculator` | 本地样张 | 2026-12-16 | 设计师：第 2 轮确认版式可实现（桌面结果双列、手机单列，超范围提示态与错误态通过），第 1 轮必改三处（拍数预设与输入框同高、字段间距按 §3.4、补 768 画板）已改，第 3 轮按触屏重拍 390 宽 5 块；依据：套用站内长文页 `SitePageView` 版式，只用现有 token 与组件，非视觉方向、首页或核心流程改版 | `bpm-to-loop-calculator/Desktop-Light.html`、`bpm-to-loop-calculator/Desktop-Dark.html`、`bpm-to-loop-calculator/Tablet-Light.html`、`bpm-to-loop-calculator/Mobile-Light.html`、`bpm-to-loop-calculator/Mobile-Dark.html`、`bpm-to-loop-calculator/Mobile-Clamped-Light.html`、`bpm-to-loop-calculator/Mobile-Error-Light.html`、`bpm-to-loop-calculator/Mobile-Error-Dark.html`（各附同名 PNG） | 无（事项 P1-2） |
| `/` 导出结果区、`/create` 结果区：AI 助手引荐访客的选填问题 | 本地样张 | 2026-12-29 | 设计师（设计师 bot，经协调者转达）：确认可定稿，无需改样式；依据：与已上线的导出后提示卡同款，只用现有 token 与组件，已有结果区内新增单个区块，非视觉方向、首页或核心流程整体改版 | `ai-question/Desktop-Light.html`、`ai-question/Desktop-Dark.html`、`ai-question/Mobile-Light.html`、`ai-question/Mobile-Dark.html`、`ai-question/Mobile-Error-Light.html`、`ai-question/Mobile-Error-Dark.html`（各附同名 PNG） | 无（事项 468-B） |
