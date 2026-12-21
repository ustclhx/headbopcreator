import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { devices, expect, type Page, test } from '@playwright/test'
import { fillMessage, hydrated, message, simulateClientIp } from './fixtures.ts'
import { stubTurnstile } from './turnstile.ts'

/**
 * 导出反馈：桌面照常下载并弹出已下载通知；手机能分享时走分享面板，手势失效时通知里的保存按钮再开一次；
 * iOS 应用内浏览器不能分享时弹出预览，不静默下载；同一帧里连点只导出一次。
 * 截图写进 EVIDENCE_DIR（未设置时用已忽略的 test-results/evidence）。
 */
const SHOTS = resolve(process.env.EVIDENCE_DIR ?? 'test-results/evidence', 'export-feedback')

// 开发服务器上首次编码 GIF 较慢
test.setTimeout(150_000)

const IPHONE = devices['iPhone 13']
const INSTAGRAM_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0.0.0.0'

const statusLine = (page: Page) => page.locator('p[aria-live="polite"]').first()
const card = (page: Page) => page.getByTestId('post-export-card')
const gifText = (key: string) => fillMessage(message(key), { format: 'GIF' })

const toastTitle = (page: Page, key: string) =>
  page.getByText(fillMessage(message(key), { format: 'GIF' }), { exact: true })

async function shot(page: Page, name: string) {
  mkdirSync(SHOTS, { recursive: true })
  // 等通知条与弹窗的入场动画结束
  await page.waitForTimeout(600)
  await page.screenshot({ path: resolve(SHOTS, name) })
}

async function openStudio(page: Page) {
  await simulateClientIp(page)
  await stubTurnstile(page)
  await page.goto('/')
  await hydrated(page)
  await expect(page.getByTestId('share-x').first()).toBeEnabled({ timeout: 60_000 })
}

/** 水合完成前点击会被吞掉：点到按钮进入导出中为止 */
async function clickExport(page: Page, testId: string) {
  await expect(async () => {
    await page.getByTestId(testId).click({ timeout: 2000 })
    await expect(page.locator('p[aria-live="polite"]').first()).not.toHaveText('', {
      timeout: 1500,
    })
  }).toPass({ timeout: 30_000 })
}

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`桌面 1280（${scheme}）`, () => {
    test.use({ viewport: { width: 1280, height: 900 }, colorScheme: scheme })

    test('顶部 Download GIF：导出中有加载状态，完成后下载并出现已下载通知', async ({ page }) => {
      await openStudio(page)
      // 冻结计时器让编码停在导出中，便于截图
      await page.clock.install()
      const download = page.waitForEvent('download', { timeout: 90_000 })
      await page.getByTestId('studio-export-gif-top').click()
      await expect(page.getByTestId('studio-export-gif-top')).toHaveAttribute('aria-busy', 'true')
      await shot(page, `desktop-${scheme}-exporting.png`)
      await page.clock.resume()
      expect(await (await download).failure()).toBeNull()
      await expect(toastTitle(page, 'headbop_export_downloaded')).toBeVisible({ timeout: 30_000 })
      await shot(page, `desktop-${scheme}-downloaded.png`)
    })
  })

  test.describe(`iPhone 13 应用内浏览器、不能分享（${scheme}）`, () => {
    test.use({
      viewport: IPHONE.viewport,
      deviceScaleFactor: IPHONE.deviceScaleFactor,
      isMobile: true,
      hasTouch: true,
      userAgent: INSTAGRAM_UA,
      colorScheme: scheme,
    })

    test('导出后弹出预览与长按保存说明，不静默下载；再点同一格式直接重开预览', async ({ page }) => {
      await page.addInitScript(() => {
        Object.defineProperty(Navigator.prototype, 'share', { value: undefined })
        Object.defineProperty(Navigator.prototype, 'canShare', { value: undefined })
      })
      let downloads = 0
      page.on('download', () => {
        downloads += 1
      })
      await openStudio(page)
      await clickExport(page, 'studio-export-gif')
      const preview = page.getByTestId('studio-export-preview')
      await expect(preview).toBeVisible({ timeout: 60_000 })
      await expect(page.getByText(message('headbop_export_preview_image_hint'))).toBeVisible()
      await shot(page, `iphone-inapp-${scheme}-preview.png`)
      // 状态行与提示卡按预览路线说，不说已下载
      await expect(statusLine(page)).toContainText(gifText('headbop_export_status_preview'))
      await page
        .getByRole('button', { name: message('headbop_export_preview_done') })
        .last()
        .click()
      await expect(preview).toHaveCount(0)
      await expect(card(page)).toContainText(message('headbop_export_bridge_title_preview'), {
        timeout: 30_000,
      })
      await card(page).scrollIntoViewIfNeeded()
      await shot(page, `iphone-inapp-${scheme}-done.png`)
      const status = await page.locator('p[aria-live="polite"]').first().textContent()
      await page.getByTestId('studio-export-gif-top').click()
      await expect(preview).toBeVisible()
      // 没有重新导出：导出区状态不变，也没有回到导出中
      await expect(page.locator('p[aria-live="polite"]').first()).toHaveText(status ?? '')
      expect(downloads).toBe(0)
    })
  })

  test.describe(`iPhone 13 Safari、不能分享（${scheme}）`, () => {
    test.use({
      viewport: IPHONE.viewport,
      deviceScaleFactor: IPHONE.deviceScaleFactor,
      isMobile: true,
      hasTouch: true,
      userAgent: IPHONE.userAgent,
      colorScheme: scheme,
    })

    test('照常下载并在屏幕上提示已下载', async ({ page }) => {
      await page.addInitScript(() => {
        Object.defineProperty(Navigator.prototype, 'share', { value: undefined })
        Object.defineProperty(Navigator.prototype, 'canShare', { value: undefined })
      })
      await openStudio(page)
      const download = page.waitForEvent('download', { timeout: 90_000 })
      await clickExport(page, 'studio-export-gif-top')
      expect(await (await download).failure()).toBeNull()
      await expect(toastTitle(page, 'headbop_export_downloaded')).toBeVisible({ timeout: 30_000 })
      await shot(page, `iphone-safari-noshare-${scheme}-downloaded.png`)
    })
  })

  test.describe(`iPhone 13 能分享文件（${scheme}）`, () => {
    test.use({
      viewport: IPHONE.viewport,
      deviceScaleFactor: IPHONE.deviceScaleFactor,
      isMobile: true,
      hasTouch: true,
      userAgent: IPHONE.userAgent,
      colorScheme: scheme,
    })

    test('手势失效时通知里给保存按钮，点保存再开分享面板', async ({ page }) => {
      await page.addInitScript(() => {
        const calls: string[] = []
        Object.assign(window, { __shareCalls: calls })
        Object.defineProperty(Navigator.prototype, 'canShare', { value: () => true })
        Object.defineProperty(Navigator.prototype, 'share', {
          value: (data: ShareData) => {
            calls.push(data.files?.[0]?.name ?? '')
            // 第一次模拟编码后手势已失效，之后正常打开
            return calls.length === 1
              ? Promise.reject(new DOMException('expired', 'NotAllowedError'))
              : Promise.resolve()
          },
        })
      })
      let downloads = 0
      page.on('download', () => {
        downloads += 1
      })
      await openStudio(page)
      await clickExport(page, 'studio-export-gif')
      await expect(toastTitle(page, 'headbop_export_ready')).toBeVisible({ timeout: 60_000 })
      await expect(statusLine(page)).toContainText(gifText('headbop_export_ready'))
      await expect(card(page)).toContainText(message('headbop_export_bridge_title_ready'), {
        timeout: 30_000,
      })
      await shot(page, `iphone-share-${scheme}-ready.png`)
      await page.getByRole('button', { name: message('headbop_export_save'), exact: true }).click()
      await expect
        .poll(() => page.evaluate(() => (window as { __shareCalls?: string[] }).__shareCalls))
        .toHaveLength(2)
      // 分享面板打开过之后改说已打开分享
      await expect(statusLine(page)).toContainText(gifText('headbop_export_status_shared'))
      await expect(card(page)).toContainText(message('headbop_export_bridge_title_shared'))
      await expect(card(page)).not.toContainText(message('headbop_export_bridge_title'))
      // 关掉通知条再拍，露出状态行与提示卡
      await page.getByRole('button', { name: message('headbop_export_toast_close') }).click()
      await card(page).scrollIntoViewIfNeeded()
      await shot(page, `iphone-share-${scheme}-done.png`)
      const names = await page.evaluate(
        () => (window as { __shareCalls?: string[] }).__shareCalls ?? [],
      )
      expect(names[0]).toMatch(/\.gif$/)
      expect(names[1]).toBe(names[0])
      expect(downloads).toBe(0)
    })
  })
}

test('同一帧里连点两次只导出一次', async ({ page }) => {
  await openStudio(page)
  let downloads = 0
  page.on('download', () => {
    downloads += 1
  })
  const first = page.waitForEvent('download', { timeout: 90_000 })
  await expect(async () => {
    await page.evaluate(() => {
      const button = document.querySelector<HTMLButtonElement>('[data-testid="studio-export-gif"]')
      button?.click()
      button?.click()
    })
    await expect(page.locator('p[aria-live="polite"]').first()).not.toHaveText('', {
      timeout: 1500,
    })
  }).toPass({ timeout: 30_000 })
  await first
  await page.waitForTimeout(1500)
  expect(downloads).toBe(1)
})
