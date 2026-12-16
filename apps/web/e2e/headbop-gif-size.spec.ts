import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'

// GIF 尺寸：从 /headbop-gif-maker 点「128 px 表情」按钮进工作台，尺寸停在 128；
// 再在 Export 区点回 480、点到 128（真实控件），导出的 GIF 文件头宽高为 128 × 128。
// 尺寸按钮按位置取（与 settings.ts 的 GIF_SIZES 顺序一致：480、128），不靠写死的按钮文字。
const sizeButtons = 'fieldset[aria-labelledby="hb-gif-size"] button'

test('选 128 导出 GIF，文件头宽高为 128', async ({ page }) => {
  await page.goto('/headbop-gif-maker')
  await page.locator('main a[data-link-zone="action"]').nth(1).click()
  await expect(page).toHaveURL(/[?&]gif=128/)
  const [big, small] = [page.locator(sizeButtons).nth(0), page.locator(sizeButtons).nth(1)]
  await expect(small).toHaveAttribute('aria-pressed', 'true', { timeout: 20_000 })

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
