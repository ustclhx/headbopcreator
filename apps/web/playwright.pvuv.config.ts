import { defineConfig } from '@playwright/test'
import base from './playwright.config.ts'

// pvuv 敏感地址的 e2e（add-growth-autoprovision 决策 7）：开发服务器启用 PVUV_SITE，
// 拦截 f.js 与上报地址，不向真实服务上报。只在本地运行：f.js 在测试时从 www.pvuv.ai 只读下载。
if (process.env.STAGING_URL || process.env.PRODUCTION_URL)
  throw new Error('pvuv e2e only supports the local dev server')

const server = Array.isArray(base.webServer) ? base.webServer[0] : base.webServer

export default defineConfig({
  ...base,
  testIgnore: [],
  testMatch: 'pvuv.spec.ts',
  globalSetup: './e2e/pvuv-catalog-setup.ts',
  // 离页时 sendBeacon 的请求 Playwright 可能拦不到：把上报域名指到本机不监听的端口，任何情况下都到不了真实服务
  use: {
    ...base.use,
    launchOptions: { args: ['--host-resolver-rules=MAP in.pvuv.ai 127.0.0.1:9'] },
  },
  webServer: {
    ...server,
    command: server?.command ?? 'pnpm dev',
    env: {
      ...server?.env,
      PVUV_SITE: 'site_e2e',
      // 假的支付密钥：只让定价页显示可买，用例在浏览器里拦下 /buy，不会请求支付方
      STRIPE_SECRET_KEY: 'sk_test_fixture',
      STRIPE_WEBHOOK_SECRET: 'whsec_fixture',
    },
  },
})
