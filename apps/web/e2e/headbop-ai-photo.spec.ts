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

// 从 /photo-headbop-maker 点真实主按钮进首页：直接停在「Your photo」，不弹文件选择框，
// 参数写回地址栏后不带 mode，并且不会被切回内置角色。选一张照片、再选一个内置节拍后复制分享链接，
// 链接只带工作台设置（settings.ts 的 toQuery），不带 mode、照片与声音。
const SHARE_KEYS = new Set([
  'c',
  's',
  'bpm',
  'amp',
  'bg',
  'bc',
  'r',
  'top',
  'bot',
  'fx',
  'gif',
  'ref',
])

test('从照片页主按钮进入照片模式，分享链接不带 mode、照片与声音', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  let chooserOpened = false
  page.on('filechooser', () => {
    chooserOpened = true
  })
  await page.goto('/photo-headbop-maker')
  // 页面上第一个主操作按钮（不靠写死的按钮文字定位）
  await page.locator('main a[data-link-zone="action"]').first().click()

  const photoTab = page.locator('#hb-mode-tab-1')
  await expect(photoTab).toHaveAttribute('aria-selected', 'true', { timeout: 20_000 })
  await expect(page).toHaveURL(/[?&]c=/)
  expect(new URL(page.url()).searchParams.has('mode')).toBe(false)
  await page.waitForTimeout(500)
  await expect(photoTab).toHaveAttribute('aria-selected', 'true')
  expect(chooserOpened).toBe(false)

  await page
    .locator('input[type="file"][accept="image/*"]')
    .setInputFiles('public/examples/ai-avatar-result-shiba.webp')
  // 复制前先选中一个内置节拍：选了声音也不能写进分享链接
  const beat = page.getByRole('button', { name: /, \d+ BPM$/ }).first()
  await beat.scrollIntoViewIfNeeded()
  await beat.click()
  await expect(beat).toHaveAttribute('aria-pressed', 'true')
  await page.getByTestId('share-copy').first().click()
  const copied = await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toMatch(/^https?:\/\//)
    .then(() => page.evaluate(() => navigator.clipboard.readText()))
  const params = new URL(copied).searchParams
  expect(params.has('c')).toBe(true)
  for (const [key, value] of params) {
    expect(SHARE_KEYS.has(key), key).toBe(true)
    expect(value).not.toMatch(/^(blob|data):/)
  }
})
