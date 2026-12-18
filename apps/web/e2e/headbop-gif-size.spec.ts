import { readFileSync } from 'node:fs'
import { type Browser, expect, type Page, test } from '@playwright/test'
import { hydrated } from './fixtures.ts'

// 首页工作台的首屏选中状态与 GIF 尺寸：
// - 裸首页（及只带 utm_* 来源参数）的预渲染 HTML 就带默认选中，从解析起到水合后不变，禁用脚本也读得到；
// - 从新页两个按钮带工作台参数进入时，受预设影响的控件在应用参数前不可见，第一次可见就是参数档，从没亮过另一档；
// - 在 Export 区点回 480、点到 128（真实控件），导出的 GIF 文件头宽高为 128 × 128。
// 尺寸按钮按位置取（与 settings.ts 的 GIF_SIZES 顺序一致：480、128），不靠写死的按钮文字。
const sizeButtons = 'fieldset[aria-labelledby="hb-gif-size"] button'
const startButtons = 'main a[data-link-zone="action"]'

type Log = { size: string[]; pressed: string[]; marked: boolean }

/**
 * 从页面开始解析就记录：可见时两个尺寸按钮的按下状态序列（如 "false,true"）、
 * 工作台里所有可见且按下的按钮名称集合，以及 <html> 是否出现过首帧标记。相邻重复只记一次。
 */
async function recordStates(page: Page) {
  await page.addInitScript((selector) => {
    const log = { size: [] as string[], pressed: [] as string[], marked: false }
    ;(window as unknown as { __studioLog: typeof log }).__studioLog = log
    const visible = (el: Element) => el.checkVisibility({ visibilityProperty: true })
    const read = () => {
      if (document.documentElement.hasAttribute('data-studio-preset-pending')) log.marked = true
      const buttons = [...document.querySelectorAll(selector)]
      if (buttons.length === 2 && buttons.every(visible)) {
        const state = buttons.map((b) => b.getAttribute('aria-pressed')).join(',')
        if (log.size.at(-1) !== state) log.size.push(state)
      }
      const fieldset = document.querySelector(selector)?.closest('fieldset')
      const studio = fieldset?.closest('section')?.parentElement?.parentElement
      // 工作台整段解析完（后面的兄弟节点已出现）才记录，免得记到解析到一半的局部状态
      if (!studio?.parentElement?.nextElementSibling) return
      const pressed = [...studio.querySelectorAll('button[aria-pressed="true"]')]
        .filter(visible)
        .map((b) => b.getAttribute('aria-label') ?? b.textContent?.trim())
        .join('|')
      if (log.pressed.at(-1) !== pressed) log.pressed.push(pressed)
    }
    new MutationObserver(read).observe(document, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['aria-pressed', 'class', 'data-studio-preset-pending'],
    })
  }, sizeButtons)
}

const studioLog = (page: Page) =>
  page.evaluate(() => (window as unknown as { __studioLog: Log }).__studioLog)

/** 禁用脚本时裸首页读到的按下按钮（名称集合，与 recordStates 的口径相同） */
async function pressedWithoutScript(browser: Browser, path: string) {
  const context = await browser.newContext({ javaScriptEnabled: false })
  const page = await context.newPage()
  await page.goto(path)
  const studio = page.locator('section:has(fieldset[aria-labelledby="hb-gif-size"]) >> xpath=../..')
  const pressed = await studio.locator('button[aria-pressed="true"]').evaluateAll((list) =>
    list
      .filter((b) => b.checkVisibility({ visibilityProperty: true }))
      .map((b) => b.getAttribute('aria-label') ?? b.textContent?.trim())
      .join('|'),
  )
  const size = await page
    .locator(sizeButtons)
    .evaluateAll((list) => list.map((b) => b.getAttribute('aria-pressed')).join(','))
  await context.close()
  return { pressed, size }
}

test('裸首页首帧即有默认选中，水合后不变；只带 utm 参数同裸首页；禁用脚本也读得到', async ({
  page,
  browser,
}) => {
  const noScript = await pressedWithoutScript(browser, '/')
  expect(noScript.size).toBe('true,false')
  // 每个受预设影响的控件组（速度预设、品类、角色、动作、背景、GIF 尺寸）各有一个默认选中
  expect(noScript.pressed.split('|').length).toBeGreaterThanOrEqual(6)

  await recordStates(page)
  for (const path of ['/', '/?utm_source=newsletter&utm_medium=email']) {
    await page.goto(path)
    await hydrated(page)
    const log = await studioLog(page)
    expect(log.marked).toBe(false)
    expect(log.size).toEqual(['true,false'])
    expect(log.pressed).toEqual([noScript.pressed])
  }
})

for (const [index, expected, wrong] of [
  [0, 'true,false', 'false,true'],
  [1, 'false,true', 'true,false'],
] as const) {
  test(`第 ${index + 1} 个按钮进工作台，尺寸第一次可见即对应档、从未亮过另一档`, async ({
    page,
  }) => {
    await recordStates(page)
    await page.goto('/headbop-gif-maker')
    await page.locator(startButtons).nth(index).click()
    await page.waitForURL((url) => url.pathname === '/')
    await hydrated(page)
    // 预渲染 HTML 是默认档；首帧标记让受预设影响的控件在应用参数前不可见，应用后同一次提交里移除
    await expect.poll(async () => (await studioLog(page)).size.at(-1)).toBe(expected)
    const log = await studioLog(page)
    expect(log.marked).toBe(true)
    expect(log.size).not.toContain(wrong)
    await expect(page.locator('html')).not.toHaveAttribute('data-studio-preset-pending')
    await expect(page.locator(sizeButtons).nth(index)).toBeVisible()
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

// Play/Stop 是动作按钮：只换名称、不暴露按下状态；Play 后换成动图（视频示例叠上视频层），Stop 回到静图，焦点留在原按钮
for (const path of ['/headbop-gif-maker', '/examples']) {
  test(`${path} 样例默认是静图，Play 播放，Stop 回到静图`, async ({ page }) => {
    await page.goto(path)
    await hydrated(page)
    const samples = page.locator('main :has(> img ~ button)')
    const count = await samples.count()
    expect(count).toBeGreaterThan(0)
    for (let i = 0; i < count; i++) {
      const sample = samples.nth(i)
      const [image, toggle, video] = [
        sample.locator('> img'),
        sample.locator('> button'),
        sample.locator('> video'),
      ]
      const still = (await image.getAttribute('src')) ?? ''
      const playName = (await toggle.getAttribute('aria-label')) ?? ''
      await expect(toggle).not.toHaveAttribute('aria-pressed')
      await toggle.press('Enter')
      await expect(toggle).not.toHaveAttribute('aria-label', playName)
      await expect(toggle).not.toHaveAttribute('aria-pressed')
      await expect(toggle).toBeFocused()
      await expect
        .poll(async () => (await image.getAttribute('src')) !== still || (await video.count()) > 0)
        .toBe(true)
      await toggle.press('Space')
      await expect(toggle).toHaveAttribute('aria-label', playName)
      await expect(image).toHaveAttribute('src', still)
      await expect(video).toHaveCount(0)
      await expect(toggle).toBeFocused()
    }
  })
}
