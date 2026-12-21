import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { devices, expect, type Locator, type Page, test } from '@playwright/test'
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

/**
 * 让编码停在导出中：GIF 编码每几帧用 setTimeout(0) 让出一次，测试期间把这类回调攒住，
 * 动画与渲染照常，按钮的转圈能截到；release 后补发继续编码。
 */
async function installHold(page: Page) {
  await page.addInitScript(() => {
    const queued: (() => void)[] = []
    const original = window.setTimeout
    const w = window as unknown as { __hold: boolean; __release: () => void }
    w.__hold = false
    w.__release = () => {
      w.__hold = false
      for (const run of queued.splice(0)) original(run, 0)
    }
    window.setTimeout = ((fn: TimerHandler, ms?: number, ...args: unknown[]) => {
      if (w.__hold && !ms && typeof fn === 'function') {
        queued.push(() => fn(...args))
        return 0
      }
      return original(fn, ms, ...args)
    }) as typeof window.setTimeout
  })
}
const hold = (page: Page, on: boolean) =>
  page.evaluate((v) => {
    const w = window as unknown as { __hold: boolean; __release: () => void }
    if (v) w.__hold = true
    else w.__release()
  }, on)

/** 水合完成前点击会被吞掉：点到按钮进入导出中为止 */
async function clickExport(page: Page, target: string | Locator) {
  const button = typeof target === 'string' ? page.getByTestId(target) : target
  await expect(async () => {
    await button.click({ timeout: 2000 })
    await expect(page.locator('p[aria-live="polite"]').first()).not.toHaveText('', {
      timeout: 1500,
    })
  }).toPass({ timeout: 30_000 })
}

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`桌面 1280（${scheme}）`, () => {
    test.use({ viewport: { width: 1280, height: 900 }, colorScheme: scheme })

    test('顶部 Download GIF：完成后下载并出现已下载通知，状态行参数成组不断开', async ({
      page,
    }) => {
      await openStudio(page)
      const download = page.waitForEvent('download', { timeout: 90_000 })
      await clickExport(page, 'studio-export-gif-top')
      expect(await (await download).failure()).toBeNull()
      await expect(toastTitle(page, 'headbop_export_downloaded')).toBeVisible({ timeout: 30_000 })
      await expect(statusLine(page)).toContainText(gifText('headbop_export_downloaded'))
      await shot(page, `desktop-${scheme}-downloaded.png`)
    })

    test('通知层分包加载失败：退回直接下载并照常提示，不报错', async ({ page }) => {
      const errors: string[] = []
      page.on('pageerror', (e) => errors.push(e.message))
      await page.route(/ExportFeedback\.tsx/, (route) => route.abort())
      await openStudio(page)
      const download = page.waitForEvent('download', { timeout: 90_000 })
      await clickExport(page, 'studio-export-gif')
      expect(await (await download).failure()).toBeNull()
      await expect(statusLine(page)).toContainText(gifText('headbop_export_downloaded'))
      // 文件交付后才统计并出现导出后提示卡
      await expect(card(page)).toBeVisible({ timeout: 30_000 })
      expect(errors).toEqual([])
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

  test.describe(`iPhone 13 应用内浏览器视频预览（${scheme}）`, () => {
    test.use({
      viewport: IPHONE.viewport,
      deviceScaleFactor: IPHONE.deviceScaleFactor,
      isMobile: true,
      hasTouch: true,
      userAgent: INSTAGRAM_UA,
      colorScheme: scheme,
    })

    test('视频导出后弹出预览，提示用 Safari 打开，有完成按钮', async ({ page }) => {
      await page.addInitScript(() => {
        Object.defineProperty(Navigator.prototype, 'share', { value: undefined })
        Object.defineProperty(Navigator.prototype, 'canShare', { value: undefined })
      })
      await openStudio(page)
      await clickExport(page, page.getByRole('button', { name: 'Download WebM' }))
      const preview = page.getByTestId('studio-export-preview')
      await expect(preview.locator('video')).toBeVisible({ timeout: 90_000 })
      await expect(page.getByText(message('headbop_export_preview_video_hint'))).toBeVisible()
      await expect(
        page.getByRole('button', { name: message('headbop_export_preview_done') }).last(),
      ).toBeVisible()
      await shot(page, `iphone-inapp-${scheme}-video-preview.png`)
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
      // 保存与关闭两个触区都不小于 44×44，且互不重叠。按钮在触屏上靠 ::after 把点击区域扩到 44
      //（packages/ui 的 touchHitClass），这里按实际生效的扩展区计算
      expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true)
      const hitArea = (name: string) =>
        page.getByRole('button', { name, exact: true }).evaluate((el) => {
          const r = el.getBoundingClientRect()
          const after = getComputedStyle(el, '::after')
          const w = Math.max(r.width, Number.parseFloat(after.minWidth) || 0)
          const h = Math.max(r.height, Number.parseFloat(after.minHeight) || 0)
          const cx = r.x + r.width / 2
          const cy = r.y + r.height / 2
          return { x: cx - w / 2, y: cy - h / 2, width: w, height: h }
        })
      const save = await hitArea(message('headbop_export_save'))
      const close = await hitArea(message('headbop_export_toast_close'))
      for (const box of [save, close]) {
        expect(box.width).toBeGreaterThanOrEqual(44)
        expect(box.height).toBeGreaterThanOrEqual(44)
      }
      expect(
        save.x + save.width <= close.x + 0.5 ||
          close.x + close.width <= save.x + 0.5 ||
          save.y + save.height <= close.y + 0.5 ||
          close.y + close.height <= save.y + 0.5,
      ).toBe(true)
      mkdirSync(SHOTS, { recursive: true })
      await page.evaluate(
        ({ save, close }) => {
          for (const b of [save, close]) {
            const d = document.createElement('div')
            d.setAttribute('data-hit-outline', '')
            Object.assign(d.style, {
              position: 'fixed',
              left: `${b.x}px`,
              top: `${b.y}px`,
              width: `${b.width}px`,
              height: `${b.height}px`,
              outline: '2px dashed red',
              zIndex: '2147483647',
              pointerEvents: 'none',
            })
            document.body.appendChild(d)
          }
        },
        { save, close },
      )
      await shot(page, `iphone-share-${scheme}-ready-hit-areas.png`)
      await page.evaluate(() => {
        for (const d of document.querySelectorAll('[data-hit-outline]')) d.remove()
      })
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
      // 改了设置后，还能分享旧文件的保存通知随之关闭
      await page.getByTestId('studio-export-gif').click()
      await expect(toastTitle(page, 'headbop_export_ready')).toBeVisible()
      await page.getByRole('button', { name: '16 beats' }).click()
      await expect(toastTitle(page, 'headbop_export_ready')).toHaveCount(0)
    })
  })
}

const EXPORTING = [
  ['desktop', { viewport: { width: 1280, height: 900 } }],
  [
    'iphone',
    {
      viewport: IPHONE.viewport,
      deviceScaleFactor: IPHONE.deviceScaleFactor,
      isMobile: true,
      hasTouch: true,
      userAgent: IPHONE.userAgent,
    },
  ],
] as const

for (const [device, options] of EXPORTING) {
  for (const scheme of ['light', 'dark'] as const) {
    test.describe(`导出中截图 ${device}（${scheme}）`, () => {
      test.use({ ...options, colorScheme: scheme })

      test('顶部与导出区的 Download GIF 在编码结束前显示转圈；第二次导出进行中不显示上次结果', async ({
        page,
      }) => {
        await installHold(page)
        await page.addInitScript(() => {
          // 手机上不走分享，避免截图时弹出分享
          Object.defineProperty(Navigator.prototype, 'canShare', { value: undefined })
        })
        await openStudio(page)
        for (const [where, testId] of [
          ['top', 'studio-export-gif-top'],
          ['area', 'studio-export-gif'],
        ] as const) {
          await hold(page, true)
          const button = page.getByTestId(testId)
          await clickExport(page, testId)
          await expect(button).toHaveAttribute('aria-busy', 'true')
          // 第二次导出进行中：不显示上一次的结果卡与完成通知，免得以为这次已经开始下载
          if (where === 'area') {
            await expect(card(page)).toBeHidden()
            await expect(toastTitle(page, 'headbop_export_downloaded')).toHaveCount(0)
          }
          await button.scrollIntoViewIfNeeded()
          await shot(page, `${device}-${scheme}-exporting-${where}.png`)
          await hold(page, false)
          await expect(button).not.toHaveAttribute('aria-busy', 'true', { timeout: 60_000 })
          // 本次交付后再显示对应结果
          await expect(statusLine(page)).toContainText(gifText('headbop_export_downloaded'))
          await expect(card(page)).toBeVisible({ timeout: 30_000 })
          // 换个参数，下一次重新导出而不是交回刚才的文件
          await page.getByRole('button', { name: '16 beats' }).click()
        }
      })
    })
  }
}

test.describe('iPhone 13 失败与作废', () => {
  test.use({
    viewport: IPHONE.viewport,
    deviceScaleFactor: IPHONE.deviceScaleFactor,
    isMobile: true,
    hasTouch: true,
    userAgent: IPHONE.userAgent,
  })

  test('分享路线上编码途中改了尺寸：不弹保存旧文件的通知、不分享旧文件，提示重新导出', async ({
    page,
  }) => {
    await installHold(page)
    await page.addInitScript(() => {
      const calls: string[] = []
      Object.assign(window, { __shareCalls: calls })
      Object.defineProperty(Navigator.prototype, 'canShare', { value: () => true })
      Object.defineProperty(Navigator.prototype, 'share', {
        value: (data: ShareData) => {
          calls.push(data.files?.[0]?.name ?? '')
          return Promise.reject(new DOMException('expired', 'NotAllowedError'))
        },
      })
    })
    await openStudio(page)
    await hold(page, true)
    await clickExport(page, 'studio-export-gif')
    await page.getByRole('button', { name: '128 px' }).click()
    await hold(page, false)
    const stale = message('headbop_export_stale')
    await expect(page.locator('[data-variant="error"]')).toContainText(stale, { timeout: 60_000 })
    await expect(page.locator('[data-variant="error"]')).toBeInViewport()
    await expect(statusLine(page)).toContainText(stale)
    await expect(toastTitle(page, 'headbop_export_ready')).toHaveCount(0)
    expect(
      await page.evaluate(() => (window as { __shareCalls?: string[] }).__shareCalls?.length),
    ).toBe(0)
    await expect(card(page)).toHaveCount(0)
    await shot(page, 'iphone-light-stale-settings.png')
  })

  test('顶部 Download GIF 时编码器加载失败：失败提示弹在屏幕上，按钮恢复', async ({ page }) => {
    await page.route(/\/headbop\/gif\.ts/, (route) => route.abort())
    await openStudio(page)
    await clickExport(page, 'studio-export-gif-top')
    const failure = page.locator('[data-variant="error"]')
    await expect(failure).toBeVisible({ timeout: 30_000 })
    await expect(failure).toBeInViewport()
    expect(await failure.textContent()).toContain((await statusLine(page).textContent()) ?? '')
    await expect(page.getByTestId('studio-export-gif-top')).toBeEnabled()
    await shot(page, 'iphone-light-export-failed.png')
    await expect(failure).toBeVisible()
  })

  test('编码器和通知层都加载失败：把状态行滚到眼前', async ({ page }) => {
    await page.route(/\/headbop\/(gif|ExportFeedback)\.tsx?/, (route) => route.abort())
    await openStudio(page)
    await page.evaluate(() => window.scrollTo(0, 0))
    await expect(statusLine(page)).not.toBeInViewport()
    await clickExport(page, 'studio-export-gif-top')
    await expect(statusLine(page)).toBeInViewport({ timeout: 30_000 })
    await expect(page.getByTestId('studio-export-gif-top')).toBeEnabled()
  })
})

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
