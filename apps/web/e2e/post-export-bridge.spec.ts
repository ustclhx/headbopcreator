import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, type Page, type Request, test } from '@playwright/test'

/**
 * 免费导出成功后的转化提示卡：导出前不出现、首屏没有 AI 身份查询；导出（文件真正下载成功）后查身份并出现在导出区，
 * 访客给 Google 登录、已登录给 AI 工作室入口；导出失败不出现；390 宽无横向溢出。
 * 截图写进 EVIDENCE_DIR（未设置时用已忽略的 test-results/evidence）。
 */
const SHOTS = resolve(process.env.EVIDENCE_DIR ?? 'test-results/evidence', 'post-export-bridge/r2')

// 开发服务器上首次编码 GIF 较慢
test.setTimeout(150_000)

/** 服务端函数的地址最后一段是 base64url 的 JSON，里面带函数名 */
function isIdentityUrl(url: URL) {
  const { pathname } = url
  if (!pathname.startsWith('/_serverFn/')) return false
  try {
    return Buffer.from(pathname.split('/').pop() ?? '', 'base64url')
      .toString()
      .includes('getHeadbopIdentity')
  } catch {
    return false
  }
}
const isIdentityRequest = (request: Request) => isIdentityUrl(new URL(request.url()))

/** 记录 AI 身份查询次数与页面错误；本地没有数据库，已登录态由路由替身返回 */
async function watch(page: Page, signedIn = false) {
  const state = { identity: 0, pageErrors: [] as string[], consoleErrors: [] as string[] }
  page.on('request', (r) => {
    if (isIdentityRequest(r)) state.identity += 1
  })
  page.on('pageerror', (e) => state.pageErrors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && state.consoleErrors.push(m.text()))
  if (signedIn)
    await page.route(isIdentityUrl, (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'x-tss-serialized': 'true' },
        // 服务端函数成功应答的序列化形式（seroval）：{ signedIn: true }
        body: JSON.stringify({ t: 10, i: 0, p: { k: ['signedIn'], v: [{ t: 2, s: 2 }] }, o: 0 }),
      }),
    )
  return state
}

async function openStudio(page: Page) {
  await page.goto('/')
  await page.waitForFunction(() => '__TSR_ROUTER__' in window, undefined, { timeout: 60_000 })
}

/** 水合完成前点击会被吞掉：点到导出开始（出现进度文字）为止，再确认下载成功 */
async function exportGif(page: Page) {
  const download = page.waitForEvent('download', { timeout: 90_000 })
  await expect(async () => {
    await page.getByTestId('studio-export-gif').click({ timeout: 2000 })
    await expect(page.locator('p[aria-live="polite"]').first()).not.toHaveText('', {
      timeout: 1500,
    })
  }).toPass({ timeout: 30_000 })
  expect(await (await download).failure()).toBeNull()
}

for (const signedIn of [false, true]) {
  for (const scheme of ['light', 'dark'] as const) {
    for (const [name, size] of [
      ['desktop', { width: 1280, height: 900 }],
      ['mobile', { width: 390, height: 844 }],
    ] as const) {
      // 已登录态只拍桌面与手机各一张（浅色）
      if (signedIn && scheme === 'dark') continue
      test(`导出 GIF 后出现提示卡（${signedIn ? '已登录' : '访客'} ${name} ${scheme}）`, async ({
        page,
      }) => {
        mkdirSync(SHOTS, { recursive: true })
        await page.setViewportSize(size)
        await page.emulateMedia({ colorScheme: scheme })
        const state = await watch(page, signedIn)
        await openStudio(page)
        const card = page.getByTestId('post-export-card')
        await expect(page.getByTestId('studio-export-gif')).toBeVisible()
        await expect(card).toHaveCount(0)
        // 首屏操作前没有 AI 身份查询（分享区自己的状态查询不算）
        expect(state.identity).toBe(0)

        await exportGif(page)
        await expect(card).toBeVisible({ timeout: 30_000 })
        expect(state.identity).toBeGreaterThan(0)
        await expect(page.getByTestId('studio-export-gif')).toBeEnabled()
        await expect(
          page.getByTestId(signedIn ? 'post-export-ai' : 'post-export-sign-in'),
        ).toBeVisible()
        await card.scrollIntoViewIfNeeded()
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        )
        expect(overflow).toBeLessThanOrEqual(0)
        await page.screenshot({
          path: resolve(SHOTS, `${signedIn ? 'signed-in' : 'guest'}-${name}-${scheme}.png`),
        })

        if (!signedIn) {
          // 访客点登录动作发起 Google 登录请求（本地不真登录）
          const signInRequest = page.waitForRequest('**/api/auth/sign-in/social')
          await page.getByTestId('post-export-sign-in').click()
          await signInRequest
        }
        expect(state.pageErrors).toEqual([])
      })
    }
  }
}

test('导出失败不出现；成功后可关闭，关闭后再导出不再出现', async ({ page }) => {
  const state = await watch(page)
  // 第一次 PNG 编码失败（toBlob 交回空），之后恢复正常
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.toBlob
    let failNext = true
    HTMLCanvasElement.prototype.toBlob = function (cb, ...rest) {
      if (failNext) {
        failNext = false
        cb(null)
        return
      }
      return original.call(this, cb, ...rest)
    }
  })
  await openStudio(page)
  const card = page.getByTestId('post-export-card')
  const png = page.getByTestId('studio-export-png')
  await expect(async () => {
    await png.click({ timeout: 2000 })
    await expect(page.locator('p[aria-live="polite"]').first()).not.toHaveText('', {
      timeout: 1500,
    })
  }).toPass({ timeout: 30_000 })
  await expect(page.locator('p[aria-live="polite"]').first()).toContainText('Couldn’t export PNG')
  await expect(card).toHaveCount(0)
  expect(state.identity).toBe(0)

  const saved = page.waitForEvent('download', { timeout: 60_000 })
  await png.click()
  expect(await (await saved).failure()).toBeNull()
  await expect(card).toBeVisible({ timeout: 30_000 })
  await page.getByTestId('post-export-dismiss').click()
  await expect(card).toHaveCount(0)
  const again = page.waitForEvent('download', { timeout: 60_000 })
  await png.click()
  expect(await (await again).failure()).toBeNull()
  await expect(card).toHaveCount(0)
  expect(state.pageErrors).toEqual([])
})
