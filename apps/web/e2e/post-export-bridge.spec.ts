import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, type Page, test } from '@playwright/test'

/**
 * 免费导出成功后的转化提示卡：导出前不出现、导出（文件已下载）后出现在导出区，
 * 不挡导出按钮与分享区；未登录点登录动作发起 Google 登录请求；分享动作聚焦已有的分享按钮；
 * 移动端无横向溢出。截图写进 EVIDENCE_DIR（未设置时用已忽略的 test-results/evidence）。
 */
// 开发服务器上首次编码 GIF 较慢
test.setTimeout(150_000)

const SHOTS = resolve(process.env.EVIDENCE_DIR ?? 'test-results/evidence', 'post-export-bridge')

/** 水合完成前点击会被吞掉：点到导出开始（出现进度文字）为止，再等文件下载 */
async function exportGif(page: Page) {
  const download = page.waitForEvent('download', { timeout: 90_000 })
  await expect(async () => {
    await page.getByTestId('studio-export-gif').click({ timeout: 2000 })
    await expect(page.locator('p[aria-live="polite"]').first()).not.toHaveText('', {
      timeout: 1500,
    })
  }).toPass({ timeout: 30_000 })
  await download
}

for (const scheme of ['light', 'dark'] as const) {
  for (const [name, size] of [
    ['desktop', { width: 1280, height: 900 }],
    ['mobile', { width: 390, height: 844 }],
  ] as const) {
    test(`导出 GIF 后出现提示卡（${name} ${scheme}）`, async ({ page }) => {
      mkdirSync(SHOTS, { recursive: true })
      await page.setViewportSize(size)
      await page.emulateMedia({ colorScheme: scheme })
      const problems: string[] = []
      page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`))
      page.on('console', (m) => m.type() === 'error' && problems.push(`console: ${m.text()}`))
      const early: string[] = []
      page.on('request', (r) => {
        if (/create\.functions|getHeadbopCreate/.test(r.url()) || r.url().includes('/_serverFn/'))
          early.push(r.url())
      })

      await page.goto('/')
      await page.waitForFunction(() => '__TSR_ROUTER__' in window, undefined, { timeout: 60_000 })
      const card = page.getByTestId('post-export-card')
      await expect(page.getByTestId('studio-export-gif')).toBeVisible()
      await expect(card).toHaveCount(0)

      await exportGif(page)
      await expect(card).toBeVisible()
      await card.scrollIntoViewIfNeeded()
      await expect(page.getByTestId('studio-export-gif')).toBeEnabled()
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      )
      expect(overflow).toBeLessThanOrEqual(0)
      await page.screenshot({ path: resolve(SHOTS, `${name}-${scheme}.png`) })

      // 未登录：出现登录动作；点击发起 Google 登录请求（本地不真登录）
      const signIn = page.getByTestId('post-export-sign-in')
      await expect(signIn).toBeVisible({ timeout: 30_000 })
      const signInRequest = page.waitForRequest('**/api/auth/sign-in/social')
      await signIn.click()
      await signInRequest

      expect(problems.filter((p) => !/sign-in|net::|Failed to load resource/.test(p))).toEqual([])
      void early
    })
  }
}

test('分享动作聚焦已有的分享按钮，关闭后不再出现', async ({ page }) => {
  await page.goto('/')
  await page.waitForFunction(() => '__TSR_ROUTER__' in window, undefined, { timeout: 60_000 })
  await exportGif(page)
  await page.getByTestId('post-export-share').click()
  await expect(page.getByTestId('share-x').first()).toBeFocused({ timeout: 30_000 })
  await page.getByTestId('post-export-dismiss').click()
  await expect(page.getByTestId('post-export-card')).toHaveCount(0)
  const again = page.waitForEvent('download', { timeout: 90_000 })
  await page.getByTestId('studio-export-png').click()
  await again
  await expect(page.getByTestId('post-export-card')).toHaveCount(0)
})
