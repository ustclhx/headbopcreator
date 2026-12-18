import { randomUUID } from 'node:crypto'
import { expect, type Page, test } from '@playwright/test'
import templateConfig from '../../../template.config.ts'
import {
  APP_URL,
  login,
  message,
  register,
  signOutFromAccountMenu,
  simulateClientIp,
} from './fixtures.ts'
import { chooseOption } from './select.ts'
import { stubTurnstile } from './turnstile.ts'

/**
 * 账单页余额：按文案键拼出「标签 + 数字」，与元素全文精确比较（「100,000」不能满足「100」），不依赖余额数字所在的标签结构。
 * 衍生项目改了余额文案只要沿用 billing_page_available 就不用改；换成别的文案键时改这里。
 */
function availableCredits(page: Page, count: number) {
  return page.getByText(`${message('billing_page_available')} ${count}`, { exact: true })
}

test('register, sign out/in, and buy a credit pack through the local provider', async ({
  page,
  context,
  baseURL,
}) => {
  const externalRequests: string[] = []
  // 后注册的 route 先执行：stubTurnstile 处理测试脚本，其余外部请求立即阻止。
  await context.route('**/*', async (route) => {
    const url = new URL(route.request().url())
    if (url.origin === new URL(baseURL ?? '').origin) return route.continue()
    externalRequests.push(url.origin)
    await route.abort()
  })
  await stubTurnstile(page)
  await simulateClientIp(page)
  const email = `ci-smoke-${randomUUID()}@example.com`
  await register(page, email)
  await expect(page.getByTestId('current-user')).toContainText(email)
  await expect(page.getByText(message('app_personal_workspace'), { exact: true })).toBeVisible()
  const workspaceURL = page.url()

  // 经个人菜单真实点击退出（当前 ui.appLayout 的布局），再访问应用区回到登录页
  await signOutFromAccountMenu(page, 'Workspace Owner')
  await page.goto(workspaceURL)
  await expect(page).toHaveURL(/\/login/)
  await login(page, email)
  await expect(page).toHaveURL(APP_URL)
  await expect(page.getByTestId('current-user')).toContainText(email)

  await page.getByRole('link', { name: 'Billing', exact: true }).click()
  await expect(availableCredits(page, 0)).toBeVisible()
  await chooseOption(page.getByRole('combobox', { name: 'Payment method', exact: true }), {
    value: 'stripe',
  })
  // 积分包从「购买积分包」分区直接结账（add-ui-design-system 8.7）
  await page.getByRole('button', { name: 'Buy CI smoke credits', exact: true }).click()
  await expect(page).toHaveURL(/\/billing-return\?/)
  const providerRef = new URL(page.url()).searchParams.get('providerRef')
  expect(providerRef?.startsWith('smoke:')).toBe(true)
  await page.getByRole('link', { name: 'Return to billing' }).click()
  // 回跳不能发积分，必须经过真实 Webhook 管线确认付款。
  await expect(availableCredits(page, 0)).toBeVisible()
  for (let delivery = 0; delivery < 2; delivery++) {
    const response = await context.request.post('/api/billing/webhooks/stripe', {
      headers: { 'x-smoke-payment': 'local-fixture' },
      data: { providerRef },
    })
    expect(response.ok()).toBe(true)
  }
  await page.reload()
  await expect(availableCredits(page, 100)).toBeVisible()
  await expect(page.getByRole('table').getByRole('row')).toHaveCount(2)
  expect(externalRequests).toEqual([])
})

// 触屏触控目标（add-ui-touch-targets 3.6）：粗指针下登录表单的输入框与提交按钮为 44，鼠标设备仍为 36。
// 完整的触屏截图与其余高度断言在 touch-targets.spec.ts（按需运行）。
test('login controls are 44px on touch screens and stay 36px with a mouse', async ({
  browser,
  baseURL,
}) => {
  test.skip(
    !templateConfig.auth.emailPassword,
    '关闭邮箱密码登录时登录页没有密码表单；其余控件的触控尺寸由按需的 touch-targets 截图覆盖',
  )
  for (const [touch, height] of [
    [true, 44],
    [false, 36],
  ] as const) {
    const context = await browser.newContext({
      ...(baseURL ? { baseURL } : {}),
      viewport: { width: 390, height: 844 },
      hasTouch: touch,
      isMobile: touch,
    })
    try {
      const page = await context.newPage()
      await stubTurnstile(page)
      await page.goto('/login')
      const form = page.getByRole('form', { name: 'Sign in with password' })
      await expect(form).toBeVisible()
      expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(touch)
      const heights = await form
        .locator('input:visible, button[type="submit"]')
        .evaluateAll((elements) => elements.map((element) => (element as HTMLElement).offsetHeight))
      expect(heights.length, '邮箱、密码与提交按钮').toBeGreaterThanOrEqual(3)
      for (const h of heights) expect(h).toBe(height)
    } finally {
      await context.close()
    }
  }
})

test('component preview is not served when UI_PREVIEW is off (production parity)', async ({
  request,
}) => {
  // playwright.smoke.config.ts 以 UI_PREVIEW=false 启动，与 production 不设该变量等价
  for (const path of ['/dev/ui', '/zh/dev/ui']) {
    const response = await request.get(path)
    expect(response.status(), path).toBe(404)
  }
})

// 技术 SEO：断言真实 HTTP 响应（响应头与 SSR 输出的 HTML），HeadContent 或路由 head 接线被删时失败
test('private pages are noindex and guide pages ship JSON-LD in the served HTML', async ({
  request,
}) => {
  const created = await request.get('/create', { maxRedirects: 0 })
  expect(created.status()).toBe(307)
  expect(created.headers()['x-robots-tag']).toBe('noindex, nofollow')
  for (const path of ['/login', '/Login', '/%6Cogin']) {
    const response = await request.get(path)
    expect(response.status(), path).toBe(200)
    expect(response.headers()['x-robots-tag'], path).toBe('noindex, nofollow')
    expect(await response.text(), path).toMatch(/<meta name="robots" content="noindex, nofollow"/)
  }
  const jsonLd = async (path: string) => {
    const response = await request.get(path)
    expect(response.status(), path).toBe(200)
    expect(response.headers()['x-robots-tag'], path).toBeUndefined()
    const html = await response.text()
    return [
      ...html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g),
    ].map((match) => JSON.parse(match[1] ?? ''))
  }
  const presets = await jsonLd('/presets')
  const collection = presets.find((item) => item['@type'] === 'CollectionPage')
  expect(collection.mainEntity['@type']).toBe('ItemList')
  expect(collection.mainEntity.itemListElement.length).toBeGreaterThan(0)
  // /examples：每个示例带 ImageObject / VideoObject，下载文件是同名目录下的真实静态文件，不被当页面渲染
  const examples = await jsonLd('/examples')
  const gallery = examples.find((item) => item['@type'] === 'CollectionPage')
  const media = gallery.mainEntity.itemListElement.map(
    (entry: { item: { contentUrl: string; encodingFormat: string; '@type': string } }) =>
      entry.item,
  )
  expect(media.some((item: { '@type': string }) => item['@type'] === 'VideoObject')).toBe(true)
  for (const item of media) {
    const file = await request.get(new URL(item.contentUrl).pathname)
    expect(file.status(), item.contentUrl).toBe(200)
    expect(file.headers()['content-type'], item.contentUrl).toContain(item.encodingFormat)
  }
  // /ai-headbop-video：预渲染 HTML 直出 WebApplication、FAQPage 与面包屑
  const aiVideo = await jsonLd('/ai-headbop-video')
  for (const type of ['WebApplication', 'FAQPage', 'BreadcrumbList'])
    expect(
      aiVideo.some((item) => item['@type'] === type),
      type,
    ).toBe(true)
  // /photo-headbop-maker：预渲染 HTML 直出 WebApplication、HowTo、FAQPage 与面包屑
  const photoMaker = await jsonLd('/photo-headbop-maker')
  for (const type of ['WebApplication', 'HowTo', 'FAQPage', 'BreadcrumbList'])
    expect(
      photoMaker.some((item) => item['@type'] === type),
      type,
    ).toBe(true)
  // /headbop-gif-maker：预渲染 HTML 直出 WebApplication、HowTo、FAQPage 与面包屑
  const gifMaker = await jsonLd('/headbop-gif-maker')
  for (const type of ['WebApplication', 'HowTo', 'FAQPage', 'BreadcrumbList'])
    expect(
      gifMaker.some((item) => item['@type'] === type),
      type,
    ).toBe(true)
  // /bpm-to-loop-calculator：预渲染 HTML 直出 WebApplication、HowTo、FAQPage 与面包屑
  const bpmCalculator = await jsonLd('/bpm-to-loop-calculator')
  for (const type of ['WebApplication', 'HowTo', 'FAQPage', 'BreadcrumbList'])
    expect(
      bpmCalculator.some((item) => item['@type'] === type),
      type,
    ).toBe(true)
  // 首页带预设参数或照片入口参数时 canonical 仍是不带参数的首页
  for (const path of [
    '/?c=shiba&s=classic&bpm=120&bg=radial',
    '/?mode=photo',
    '/?bg=transparent&gif=128',
  ]) {
    const html = await (await request.get(path)).text()
    const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1]
    expect(canonical && new URL(canonical).pathname, path).toBe('/')
    expect(canonical && new URL(canonical).search, path).toBe('')
  }
  for (const path of ['/vector-headbop-guide', '/gif-export-tips']) {
    const data = await jsonLd(path)
    const article = data.find((item) => item['@type'] === 'Article')
    expect(article.headline, path).toMatch(/ \| Headbop Creator$/)
    expect(article.image, path).toMatch(/\/examples\/[a-z-]+\.webp$/)
    expect(
      data.some((item) => item['@type'] === 'BreadcrumbList'),
      path,
    ).toBe(true)
  }
})
