import { randomUUID } from 'node:crypto'
import { CREDIT_PACKS } from '@headbopcreator/billing'
import { expect, test } from '@playwright/test'
import templateConfig from '../../../template.config.ts'
import { INDEXNOW_KEY } from '../src/features/headbop/indexnow-key.ts'
import { fixtureDb, hydrated, loginOtp, message, register, simulateClientIp } from './fixtures.ts'
import { localePath, otherLocales } from './locales.ts'
import { routePricing, SUBSCRIPTION_CATALOG } from './pricing-catalog.ts'
import { stubTurnstile } from './turnstile.ts'

test('默认公开页面 head 不加载 PostHog 或 Cloudflare beacon，保留首屏主题脚本', async ({
  page,
}) => {
  const analyticsRequests: string[] = []
  page.on('request', (request) => {
    if (/posthog|cloudflareinsights/.test(request.url())) analyticsRequests.push(request.url())
  })
  // 带前缀的地址只取实际启用的语言（关多语言时其他前缀返回 404）
  const prefixed = otherLocales.slice(0, 1).map((locale) => localePath(locale, '/pricing'))
  // 关闭计费的项目没有定价页
  const pricing = templateConfig.billing.enabled ? ['/pricing', ...prefixed] : []
  for (const pathname of ['/', ...pricing, '/legal/privacy']) {
    const response = await page.goto(pathname)
    expect(response?.status()).toBe(200)
    await expect(page.locator('head script[src*="posthog"]')).toHaveCount(0)
    await expect(
      page.locator('head script[src*="beacon"], head script[data-cf-beacon]'),
    ).toHaveCount(0)
    expect(await page.locator('head').innerHTML()).not.toMatch(/posthog|beacon\.min\.js/i)
    expect(await page.locator('head').innerHTML()).toContain('prefers-color-scheme')
  }
  expect(analyticsRequests).toEqual([])
})

test('首触 Cookie 只写一次，注册后绑定到用户，账号归因可查', async ({ page, context }) => {
  const sql = fixtureDb()
  const email = `attribution-${randomUUID()}@example.com`
  try {
    await page.goto('/pricing?utm_source=chatgpt&utm_medium=geo&token=secret')
    // 首触 Cookie 由水合后的客户端写入（features/analytics/track.ts）
    await hydrated(page)
    await expect
      .poll(async () =>
        (await context.cookies()).some((cookie) => cookie.name === 'headbopcreator_ft'),
      )
      .toBe(true)
    const first = (await context.cookies()).find(
      (cookie) => cookie.name === 'headbopcreator_ft',
    )?.value
    expect(first).not.toContain('secret')
    await page.goto('/?utm_source=other')
    expect(
      (await context.cookies()).find((cookie) => cookie.name === 'headbopcreator_ft')?.value,
    ).toBe(first)
    await simulateClientIp(page)
    await stubTurnstile(page)
    // 归因在 dev 服务器处理注册请求时读首触 Cookie：关闭邮箱密码的站点（如本站 Google + 邮箱验证码）
    // 用真实的验证码登录建号；register() 的无表单夹具在测试进程里建号，不经服务器，读不到 Cookie
    if (!templateConfig.auth.emailPassword && templateConfig.auth.emailOtp)
      await loginOtp(page, email)
    else await register(page, email)
    const [row] = await sql`
      select a.source, a.medium, a.landing_path from user_attribution a
      join "user" u on u.id = a.user_id where u.email = ${email}`
    expect(row).toEqual({ source: 'chatgpt', medium: 'geo', landing_path: '/pricing' })
  } finally {
    await sql.end()
  }
})

test('未配置 Plausible 时公开页没有分析脚本，站点资源可用', async ({ page, request }) => {
  await page.goto('/')
  await expect(page.locator('script[data-domain]')).toHaveCount(0)
  await expect(page.locator('link[rel="icon"]')).toHaveCount(1)
  expect((await request.get('/favicon.ico')).status()).toBe(200)
  const llms = await request.get('/llms.txt')
  expect(llms.status()).toBe(200)
  // 本站的 llms.txt 由 scripts/generate-crawler-files.ts 按站点内容分组生成：站名标题、简介与各分组的页面链接
  const llmsText = await llms.text()
  expect(llmsText.startsWith(`# ${templateConfig.app.name}\n`)).toBe(true)
  expect(llmsText).toMatch(/^## \S/m)
  expect(llmsText).toContain(`](${templateConfig.app.url}/)`)
  expect((await request.get('/llms-full.txt')).status()).toBe(200)
  const keyFile = await request.get(`/${INDEXNOW_KEY}.txt`)
  expect(keyFile.status()).toBe(200)
  expect((await keyFile.text()) === INDEXNOW_KEY).toBe(true)
  expect((await request.get('/indexnow.txt')).status()).toBe(404)
  expect((await request.get('/unknown-indexnow-key.txt')).status()).toBe(404)
})

test('答案页结论置顶并输出 FAQ 结构化数据，进入站点地图', async ({ page, request }) => {
  // 指南页关闭时 /guides 路由 404，答案页不存在。
  test.skip(!templateConfig.features.guides, 'features.guides 已关闭')
  const response = await request.get('/guides/is-it-free')
  expect(response.status()).toBe(200)
  const html = await response.text()
  expect(html).toContain('FAQPage')
  await page.goto('/guides/is-it-free')
  const summary = page.getByTestId('answer-summary')
  await expect(summary).toBeVisible()
  const answerFirst = await page.evaluate(() => {
    const answer = document.querySelector('[data-testid="answer-summary"]')
    const faq = document.querySelector('article h2')
    return Boolean(
      answer && faq && answer.compareDocumentPosition(faq) & Node.DOCUMENT_POSITION_FOLLOWING,
    )
  })
  expect(answerFirst).toBe(true)
  expect(await (await request.get('/sitemap.xml')).text()).toContain('/guides/is-it-free</loc>')
})

test('定价页有站点导航，CTA 未登录经登录页；首页 CTA 到注册；404 有回导航', async ({ page }) => {
  // 固定的有订阅目录：购买入口必须出现，不取决于本地库里有什么
  await routePricing(page, () => SUBSCRIPTION_CATALOG)
  // 关闭计费的项目没有定价页，直接看首页
  await page.goto(templateConfig.billing.enabled ? '/pricing' : '/')
  await expect(page.locator('header nav')).toBeVisible()
  await expect(page.locator('footer')).toBeVisible()
  // 定价页的购买入口是 /buy?plan=<积分包>（features/headbop/buy.ts）；离线 suite 没有支付密钥不渲染购买链接，
  // 直接打开夹具目录里一档积分包的购买地址：未登录先到登录页，并带上回到这档积分包的回跳地址
  const buyPath = `/buy?plan=${CREDIT_PACKS[0]?.key}`
  await page.goto(buyPath)
  await expect(page).toHaveURL(/\/login\?/)
  expect(new URL(page.url()).searchParams.get('redirect')).toBe(buyPath)
  // 首页页头的登录入口通往登录页；开邮箱密码时登录页给出注册入口，关闭时（如本站 Google + 邮箱验证码，
  // 新邮箱登录即注册）没有注册入口
  await page.goto('/')
  const signIn = page
    .locator('header')
    .getByRole('link', { name: message('marketing_nav_sign_in'), exact: true })
  await expect(signIn).toHaveAttribute('href', /^\/login(?:\?|$)/)
  await signIn.click()
  await expect(page).toHaveURL(/\/login(?:\?|$)/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(message('auth_sign_in'))
  await expect(page.locator('main a[href="/register"]')).toHaveCount(
    templateConfig.auth.emailPassword ? 1 : 0,
  )
  const missing = await page.goto('/no-such-page')
  expect(missing?.status()).toBe(404)
  await expect(
    page.getByRole('link', { name: message('marketing_not_found_home') }),
  ).toHaveAttribute('href', '/')
})
