# headbopcreator 初始化清单

## 基础设施与账号

### 自动解析

- KV：按绑定名查找或创建，例如 `CACHE` 对应 `headbopcreator-cache-staging`
- R2：查找或创建 `FILES` 绑定的私有桶，例如 `headbopcreator-files-staging`
- Queues：按配置名称查找或创建邮件、事件与死信队列
- R2_ACCOUNT_ID 与 AI_GATEWAY_ACCOUNT_ID 为空时由 CLOUDFLARE_ACCOUNT_ID 补齐

在项目根目录运行只读计划：

    pnpm deploy:resources --env staging

在当前进程环境提供 CLOUDFLARE_API_TOKEN 与 CLOUDFLARE_ACCOUNT_ID。plan 列出资源来源和缺项，资源齐全时生成部署配置。保留 wrangler.jsonc 中的占位 ID，staging 发布流水线会创建缺失的 KV、R2 桶和队列。

生成器为本项目的限流绑定分配 424800–424899 号段。同一 Cloudflare 账号部署多个项目时，核对号段是否重叠。

### 需要提供

- [ ] Postgres（app / migrator / readonly 账号；Neon TLS 直连或自建库的 Tunnel / Workers VPC）
- [ ] 数据库：迁移后运行 pnpm billing:seed；首次 free.models=[]，模型授权在后台套餐页面配置，重跑保留已有 models
- [ ] Workers：headbopcreator-web、headbopcreator-jobs（staging 使用 -staging 后缀，production 使用 -production 后缀）
- [ ] Hyperdrive：提供数据库 app 账号连接串，为 HYPERDRIVE（关缓存）和 HYPERDRIVE_CACHED（开缓存）准备计划列出的配置
- [x] 邮件：线上走 cloudflare 通道（headbopcreator.com 已开通 Email Sending，不需要密钥，newsletter 不能走）；本地 EMAIL_TRANSPORT=log 不需要凭据
- [x] Turnstile：生产组件 headbopcreator-production 已建，web production 已填 TURNSTILE_SITE_KEY 并设 TURNSTILE_SECRET_KEY；本地与 staging 用官方测试 key
- [ ] 域名 / DNS 与 Cloudflare 部署账号。核对 APP_URL、routes 和 CI 的 CLOUDFLARE_API_TOKEN / CLOUDFLARE_ACCOUNT_ID
- [ ] Sentry：为 web / jobs 配置 DSN；CI 上传 source map 并使用部署提交 SHA 作为 release
- [ ] 为 Plausible 配置自建实例 （未填写：在 web / jobs 的 wrangler vars 或 selfhost .env 配置 PLAUSIBLE_HOST 后才启用），生产 site 为 headbopcreator，staging 为 headbopcreator-staging。首次部署后接入，手工步骤见 [Plausible 新站开通](docs/analytics.md#新站开通)
- [ ] Plausible 开关：长期词站把 template.config.ts 的 features.analytics 改为 false（或生成时 --analytics off）；发布门禁 scripts/deploy/check-site-isolation.mjs 会校验脚本 site 与本环境一致
- [ ] GEO 链接统一带 utm_source=chatgpt 等 UTM：AI 助手流量常无 referrer，不能只靠来源页判断
- [ ] google OAuth 应用：登记新域名的回调 URL
- [ ] stripe 账号与 Webhook（先测试 / 沙箱）
- [ ] Workflow：headbopcreator-ai-media（定义在 jobs，web 的 script_name 指向 jobs）
- [ ] R2：配置 FILES 桶 CORS 与仅授权该桶的 S3 令牌；R2_FILES_BUCKET 必须与绑定桶名一致
- [ ] fal.ai 账号与回调地址
- [ ] 法律页（apps/web/content/legal/）使用默认内容，发布前请按本站实际情况核对正文与更新日期（必要时请法律专业人士审阅），并确保 app.supportEmail 为可收信的真实地址（会直接显示在法律页中）。

## Worker Secrets

- BETTER_AUTH_SECRET
- BOOTSTRAP_ADMIN_EMAILS（可选，仅 web：逗号分隔邮箱名单；已验证且未封禁才提升，空值禁用）
- RESEND_API_KEY（仅 jobs，只在 EMAIL_TRANSPORT=resend 时需要；本站用 cloudflare 通道，不需要）
- TURNSTILE_SECRET_KEY（仅 web）
- SENTRY_DSN
- GOOGLE_CLIENT_ID
- GOOGLE_CLIENT_SECRET
- STRIPE_SECRET_KEY
- STRIPE_WEBHOOK_SECRET
- R2_ACCESS_KEY_ID
- R2_SECRET_ACCESS_KEY
- FAL_KEY（media 插件）
- MEDIA_WEBHOOK_SECRET（media 插件）

## 非敏感 Worker Vars

- APP_URL
- EMAIL_TRANSPORT
- EMAIL_FROM
- EMAIL_REPLY_TO
- TURNSTILE_SITE_KEY（仅 web）
- SENTRY_ENVIRONMENT
- PAYMENT_MODE
- APP_VERSION
- R2_ACCOUNT_ID
- R2_FILES_BUCKET

## GitHub staging environment Secrets（不写入 Worker）

- CLOUDFLARE_API_TOKEN
- CLOUDFLARE_ACCOUNT_ID
- STAGING_MIGRATION_DATABASE_URL
- SENTRY_AUTH_TOKEN
- SENTRY_ORG
- SENTRY_PROJECT

部署资源与令牌权限见 docs/create-project.md 的 Cloudflare 部署章节。
将 .github/workflows/deploy-staging.yml 的 STAGING_URL 占位值改为实际可访问的 staging URL，并核对该环境的 APP_URL。
上线前定好生产主域：核对 apps/web/wrangler.jsonc 生产段 vars.APP_URL 是 https://<生产主域>（生成时按 --domain 写入，主域不同就改）；把生产段 routes 的 configure-production-domain.invalid 改为生产主域并保留 custom_domain: true（需要 www 跳转时可再加对应的裸域或 www 一条）；把 .github/workflows/deploy-production.yml 的 PRODUCTION_URL 改为同一个 https://<生产主域>。两处地址都逐字写成 https://<小写主机名>，不带末尾斜杠、端口、路径、问号、井号或末尾点。生产发布第一步会检查，不合格会在迁移前失败并给出应写成的样子。
SENTRY_DSN 分别写入 web 与 jobs secrets；SENTRY_ENVIRONMENT 设为 staging、production 或临时验收专用 smoke。
APP_VERSION 使用同一个完整提交 SHA，CI 已负责注入。预发可以先不接 Sentry：GitHub staging environment 的 SENTRY_AUTH_TOKEN、SENTRY_ORG、SENTRY_PROJECT 三项都不配时部署跳过 source map 上传并告警；接入时三项一并配置（只配一部分会报错）。生产 live 阶段仍按发布门禁要求配齐；手动部署按 docs/runbooks/sentry.md 操作。
复制 apps/web/.dev.vars.example 为 apps/web/.dev.vars 后填写，本地密钥不提交；线上 secrets 需分别写入 Worker。
自检只运行单元测试，集成测试需独立数据库与迁移配置；上线前另做 staging 验收。

## 首次运行

1. 迁移后运行 pnpm billing:seed，首次 free 的 models=[]。
2. 为 web 配置可选 Worker secret BOOTSTRAP_ADMIN_EMAILS（本地填 apps/web/.dev.vars，逗号分隔、忽略大小写与两侧空白），名单内账号必须先验证邮箱且未封禁。
3. 用名单账号登录；Google OAuth 返回已验证邮箱可直接提升，邮箱密码账号在账号设置验证后提升，已有账号重新登录也会检查。
4. 在 /admin/models 创建模型，再到 /admin/billing/plans 为有效套餐（新用户通常为 free）多选模型 key 或 * 并保存；仅建模型或发积分仍不足以授权。
5. models 在下一次请求生效；历史 key 会警告并保留，其他权益及价格不改。重跑 seed 保留已有 models，其他示例配置仍按 seed 更新。

移除名单不会自动撤销既有管理员；需要撤权时先移除名单，再由运维显式修改数据库中的平台角色（当前后台不提供角色修改入口），否则下次登录会再次提升。
线上通过 wrangler secret put BOOTSTRAP_ADMIN_EMAILS --env staging 在 web Worker 配置；本地 .dev.vars 不上传。部署流水线不写入或替换此 secret；不要在模板、PR 或日志中保存真实邮箱。

## 页面与语言

- 营销页面已启用，/ 为营销首页。
- 仅编译所选默认语言 en；页面路径无语言前缀，其他语言前缀返回 404；不显示语言控件，忽略账号语言、cookie 与 Accept-Language。

## 插件配置

### media

- [ ] 配置绑定 `web` 的 `AI_MEDIA_WORKFLOW`（workflow）
- [ ] 配置绑定 `jobs` 的 `AI_MEDIA_WORKFLOW`（workflow）
- [ ] 配置上方密钥清单中标注 media 插件的密钥

## 首次部署后的增长接入

在本机项目根目录先运行 `pnpm growth:provision` 查看计划。核对目标和动作后，运行 `pnpm growth:provision --apply`。只部署了 staging 时，请在两条命令中选择 `--env staging`，自托管还需把 `--app-url` 改为对应地址。下列项目专用条目以 `headbopcreator` 为例，运行前核对命令显示的项目名。项目名以显式设置或 git origin 的仓库名优先。

- 准备 Plausible 实例的 SSH 访问，把属主邮箱放入 `growth-plausible-owner-email`。
- 将可建站的 pvuv 全站点令牌放入 `pvuv-provision-token`。
- 将 Google 桌面 OAuth 客户端 JSON 放入 `growth-google-oauth-client`，运行 `pnpm growth:provision login google` 生成 `growth-google-refresh-token`。External 应用须发布为 In production，否则刷新令牌 7 天后过期。
- 将 Cloudflare 通用 API 令牌放入 `cloudflare-api-token`，目标 zone 需要 Zone Read 与 DNS Edit。
- 将 Bing Webmaster API key 放入 `bing-webmaster-api-key`。

完成后审阅并提交 `docs/growth-sources.md`。凭据的环境变量覆盖与官方出处见 [接入手册](docs/runbooks/growth-provision.md#钥匙串与环境变量)。

自动接入不可用时，可按以下步骤手工处理。

- 在 Google Search Console 为本站注册域名添加网域资源，按提示添加 DNS TXT 验证所有权，再在「站点地图」提交 `https://headbopcreator.com/sitemap.xml`。 [手工验证](https://support.google.com/webmasters/answer/9008080?hl=en) · [站点地图](https://support.google.com/webmasters/answer/7451001?hl=en)（2026-12-02 核对）
- 在 Bing Webmaster 从 GSC 导入已验证站点，或手工添加 `https://headbopcreator.com` 并按提示验证。在 Sitemaps 确认已导入或提交 `https://headbopcreator.com/sitemap.xml`。 [添加与验证](https://www.bing.com/webmasters/help/add-and-verify-site-12184f8b)（2026-12-02 核对）
- 统计服务的后台操作见 [手工兜底](docs/runbooks/growth-provision.md#步骤与手工兜底)。

IndexNow 可选。本站由 `crawlerFiles()` 生成公开密钥文件。正式发布流程自动从目标版本的 `content.ts` 读取同一公开值，测试阶段跳过提交。用增长命令补交时，将该值提供给本机进程。 [IndexNow 文档](https://www.indexnow.org/documentation)（2026-12-02 核对）
