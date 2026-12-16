import { readFileSync } from 'node:fs'
import { expect, type Page, test } from '@playwright/test'
import { hydrated } from './fixtures.ts'

// GIF 尺寸：从 /headbop-gif-maker 的两个按钮进工作台，水合完成时选中的就是按钮对应的尺寸，
// 而且从预渲染 HTML 起从没亮过另一档（预渲染页不知道地址参数，读到参数前不显示选中）；
// 再在 Export 区点回 480、点到 128（真实控件），导出的 GIF 文件头宽高为 128 × 128。
// 尺寸按钮按位置取（与 settings.ts 的 GIF_SIZES 顺序一致：480、128），不靠写死的按钮文字。
const sizeButtons = 'fieldset[aria-labelledby="hb-gif-size"] button'
const startButtons = 'main a[data-link-zone="action"]'

/** 从页面开始解析就记录两个尺寸按钮的按下状态序列（如 "false,true"），去掉相邻重复 */
async function recordSizeStates(page: Page) {
  await page.addInitScript((selector) => {
    const log: string[] = []
    ;(window as unknown as { __gifSizeStates: string[] }).__gifSizeStates = log
    const read = () => {
      const buttons = document.querySelectorAll(selector)
      if (buttons.length === 0) return
      const state = [...buttons].map((b) => b.getAttribute('aria-pressed')).join(',')
      if (log.at(-1) !== state) log.push(state)
    }
    new MutationObserver(read).observe(document, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['aria-pressed'],
    })
  }, sizeButtons)
}

const sizeStates = (page: Page) =>
  page.evaluate(() => (window as unknown as { __gifSizeStates: string[] }).__gifSizeStates)

for (const [index, expected, wrong] of [
  [0, 'true,false', 'false,true'],
  [1, 'false,true', 'true,false'],
] as const) {
  test(`第 ${index + 1} 个按钮进工作台，水合时尺寸已是对应档、从未亮过另一档`, async ({ page }) => {
    await recordSizeStates(page)
    await page.goto('/headbop-gif-maker')
    await page.locator(startButtons).nth(index).click()
    await page.waitForURL((url) => url.pathname === '/')
    await hydrated(page)
    // 水合后立即可读：读参数与显示选中在同一次渲染里完成，不靠长等待
    await expect
      .poll(async () => (await sizeStates(page)).at(-1), { timeout: 1_000 })
      .toBe(expected)
    expect(await sizeStates(page)).not.toContain(wrong)
  })
}

test('选 128 导出 GIF，文件头宽高为 128', async ({ page }) => {
  await page.goto('/headbop-gif-maker')
  await page.locator(startButtons).nth(1).click()
  await expect(page).toHaveURL(/[?&]gif=128/)
  await hydrated(page)
  const [big, small] = [page.locator(sizeButtons).nth(0), page.locator(sizeButtons).nth(1)]
  await expect(small).toHaveAttribute('aria-pressed', 'true', { timeout: 1_000 })

  await big.click()
  await expect(big).toHaveAttribute('aria-pressed', 'true')
  await expect(page).not.toHaveURL(/[?&]gif=/)
  await small.click()
  await expect(small).toHaveAttribute('aria-pressed', 'true')

  const download = page.waitForEvent('download', { timeout: 90_000 })
  await page.getByTestId('studio-export-gif').click()
  const file = await download
  const bytes = readFileSync(await file.path())
  expect(bytes.subarray(0, 6).toString('latin1')).toBe('GIF89a')
  expect([bytes.readUInt16LE(6), bytes.readUInt16LE(8)]).toEqual([128, 128])
})

test('样例默认是静图，Play 换成 GIF，Stop 回到静图', async ({ page }) => {
  await page.goto('/headbop-gif-maker')
  await hydrated(page)
  const samples = page.locator('main figure:has(img + button)')
  await expect(samples).toHaveCount(2)
  for (const figure of await samples.all()) {
    const image = figure.locator('img')
    const toggle = figure.getByRole('button')
    await expect(image).toHaveAttribute('src', /\.webp$/)
    await expect(toggle).toHaveAttribute('aria-pressed', 'false')
    await toggle.press('Enter')
    await expect(image).toHaveAttribute('src', /\.gif$/)
    await expect(toggle).toHaveAttribute('aria-pressed', 'true')
    await toggle.press('Space')
    await expect(image).toHaveAttribute('src', /\.webp$/)
  }
})
