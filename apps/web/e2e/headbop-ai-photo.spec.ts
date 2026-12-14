import { expect, test } from '@playwright/test'

// AI 生成页「Animate in 2D studio」把头像地址放进 sessionStorage 再回首页。
// 首页把参数写回地址栏后，路由会回报这次地址变化；它不能把刚载入的照片切回内置角色。
// 键名与 apps/web/src/features/headbop/ai/models.ts 的 AI_PHOTO_KEY 一致；这里用站内图标代替 AI 头像。
const AI_PHOTO_KEY = 'headbop:ai-photo'

test('AI 头像载入首页后保持照片模式', async ({ page }) => {
  await page.goto('/')
  await page.evaluate((key) => sessionStorage.setItem(key, '/favicon.ico'), AI_PHOTO_KEY)
  // 与生成页一样整页跳到不带参数的首页
  await page.goto('/')

  const photoTab = page.locator('#hb-mode-tab-1')
  // 开发服务器首次水合较慢
  await expect(photoTab).toHaveAttribute('aria-selected', 'true', { timeout: 20_000 })
  // 等参数写回地址栏（路由随之回报地址变化），再确认仍停在照片模式
  await expect(page).toHaveURL(/[?&]c=/)
  await page.waitForTimeout(500)
  await expect(photoTab).toHaveAttribute('aria-selected', 'true')
  await expect(page.locator('#hb-mode-tab-0')).toHaveAttribute('aria-selected', 'false')
  expect(await page.evaluate((key) => sessionStorage.getItem(key), AI_PHOTO_KEY)).toBeNull()
})
