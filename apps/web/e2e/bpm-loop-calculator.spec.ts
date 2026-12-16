import { expect, type Page, test } from '@playwright/test'
import { BPM_PAGE } from '../src/features/headbop/bpm-page.ts'
import { BPM_MAX, BPM_PAGE_PATH } from '../src/features/headbop/content.ts'
import { CALC_DEFAULTS, makerBpm, toCalcQuery } from '../src/features/headbop/loop-calculator.ts'
import { hydrated } from './fixtures.ts'

// /bpm-to-loop-calculator：改 BPM、拍数、帧率后结果更新并写回查询串；分享链接还原；Open in maker 带 bpm 进工作台。
// 期望值是手算后写死的（不调用计算器函数生成），断言定位到对应结果项（data-stat）的数值。
// 控件按类型与按钮的 aria-label 取，不写死界面文字。
const bpmInput = 'section input[inputmode="decimal"]'
const beatsInput = 'section input[inputmode="numeric"]'
const openInMaker = 'section a[data-link-zone="action"]'
const disabledMaker = 'section button[disabled]'
const statValue = (page: Page, stat: string) => page.locator(`[data-stat="${stat}"] dd`).first()

async function expectLoop(
  page: Page,
  query: { bpm: number; beats: number; fps: 24 | 25 | 30 | 60 },
  loop: string,
  frames: string,
) {
  await expect(statValue(page, 'loop')).toHaveText(loop)
  await expect(statValue(page, 'frames')).toHaveText(frames)
  await expect.poll(() => new URL(page.url()).search).toBe(`?${toCalcQuery(query)}`)
}

test('改 BPM、拍数、帧率时结果更新并写回地址，分享链接打开后还原', async ({ page }) => {
  await page.goto(BPM_PAGE_PATH)
  await hydrated(page)
  await expectLoop(page, CALC_DEFAULTS, '4.000 s', '120 frames')

  await page.locator(bpmInput).fill('128')
  await expectLoop(page, { bpm: 128, beats: 8, fps: 30 }, '3.750 s', '113 frames')
  // 128 BPM 的工作台 GIF：4 拍、47 帧 × 40 ms
  await expect(statValue(page, 'gif')).toHaveText('47 frames × 40 ms')
  await page.locator('section button[aria-label="16 beats"]').click()
  await expect(page.locator(beatsInput)).toHaveValue('16')
  await expectLoop(page, { bpm: 128, beats: 16, fps: 30 }, '7.500 s', '225 frames')
  await page.locator('section button[aria-label="60 fps"]').click()
  await expectLoop(page, { bpm: 128, beats: 16, fps: 60 }, '7.500 s', '450 frames')
  await page.locator(beatsInput).fill('12')
  await expectLoop(page, { bpm: 128, beats: 12, fps: 60 }, '5.625 s', '338 frames')

  // 数学上正好半帧（127.5）：进位到 128
  await page.locator(bpmInput).fill('200')
  await page.locator(beatsInput).fill('17')
  await page.locator('section button[aria-label="25 fps"]').click()
  await expectLoop(page, { bpm: 200, beats: 17, fps: 25 }, '5.100 s', '128 frames')

  // 1440 ÷ 261.82 = 5.49996… 帧：差一点到半帧，取 5
  await page.locator(bpmInput).fill('261.82')
  await page.locator(beatsInput).fill('1')
  await page.locator('section button[aria-label="24 fps"]').click()
  await expectLoop(page, { bpm: 261.82, beats: 1, fps: 24 }, '0.229 s', '5 frames')

  const shared = `${BPM_PAGE_PATH}?${toCalcQuery({ bpm: 174, beats: 32, fps: 24 })}`
  await page.goto(shared)
  await hydrated(page)
  await expect(page.locator(bpmInput)).toHaveValue('174')
  await expect(page.locator(beatsInput)).toHaveValue('32')
  await expectLoop(page, { bpm: 174, beats: 32, fps: 24 }, '11.034 s', '265 frames')
})

// BPM 超出范围、BPM 超过两位小数、拍数不是整数
for (const [field, value] of [
  ['bpm', '500'],
  ['bpm', '261.8182'],
  ['beats', '2.5'],
] as const) {
  test(`${field === 'bpm' ? 'BPM' : '拍数'}为 ${value} 时整组禁用 Open in maker，点击不跳转，地址保留上一组合法值`, async ({
    page,
  }) => {
    await page.goto(`${BPM_PAGE_PATH}?bpm=128&beats=12&fps=60`)
    await hydrated(page)
    await expect(statValue(page, 'frames')).toHaveText('338 frames')
    const input = field === 'bpm' ? bpmInput : beatsInput
    await page.locator(input).fill(value)
    await expect(page.locator(input)).toHaveAttribute('aria-invalid', 'true')
    await expect(page.locator(openInMaker)).toHaveCount(0)
    await expect(page.locator(disabledMaker)).toBeDisabled()
    await page.locator(disabledMaker).click({ force: true })
    expect(new URL(page.url()).pathname).toBe(BPM_PAGE_PATH)
    expect(new URL(page.url()).search).toBe(`?${toCalcQuery({ bpm: 128, beats: 12, fps: 60 })}`)
  })
}

test('改参数时只改计算器的三个键，utm_* 等来源参数保留', async ({ page }) => {
  await page.goto(`${BPM_PAGE_PATH}?utm_source=newsletter&bpm=128`)
  await hydrated(page)
  await page.locator('section button[aria-label="16 beats"]').click()
  await expect
    .poll(() => new URL(page.url()).search)
    .toBe('?utm_source=newsletter&bpm=128&beats=16&fps=30')
})

for (const bpm of [128, 260]) {
  test(`Open in maker 带 bpm 进工作台，Tempo 为 ${makerBpm(bpm)}`, async ({ page }) => {
    await page.goto(`${BPM_PAGE_PATH}?bpm=${bpm}`)
    await hydrated(page)
    await expect(page.locator(bpmInput)).toHaveValue(String(bpm))
    await page.locator(openInMaker).click()
    await page.waitForURL((url) => url.pathname === '/')
    expect(new URL(page.url()).searchParams.get('bpm')).toBe(String(makerBpm(bpm)))
    await hydrated(page)
    // 工作台 Tempo 滑杆（范围 BPM_MIN–BPM_MAX）
    const tempo = page.locator(`input[type="range"][max="${BPM_MAX}"]`)
    await expect(tempo).toHaveValue(String(makerBpm(bpm)))
  })
}

test('禁用脚本与 GPTBot：预渲染 HTML 直出默认结果、正文与 JSON-LD，canonical 不带参数', async ({
  browser,
  request,
}) => {
  const context = await browser.newContext({ javaScriptEnabled: false })
  const page = await context.newPage()
  await page.goto(`${BPM_PAGE_PATH}?bpm=128`)
  // 无脚本时不读地址参数，按默认 120 BPM、8 拍、30 fps 直出
  await expect(statValue(page, 'loop')).toHaveText('4.000 s')
  await expect(statValue(page, 'frames')).toHaveText('120 frames')
  await expect(page.locator('h1')).toHaveCount(1)
  await context.close()

  const response = await request.get(`${BPM_PAGE_PATH}?bpm=128&beats=8&fps=30`, {
    headers: { 'user-agent': 'Mozilla/5.0 (compatible; GPTBot/1.2; +https://openai.com/gptbot)' },
  })
  expect(response.status()).toBe(200)
  const html = await response.text()
  expect(html).toContain('4.000 s')
  // 正文公式与代表段落
  const formulas = BPM_PAGE.sections.find((section) => section.list?.length)?.list ?? []
  expect(formulas.length).toBeGreaterThan(0)
  for (const formula of formulas) expect(html).toContain(formula)
  expect(html).toContain(BPM_PAGE.sections[1]?.paragraphs?.[0] ?? '<missing>')
  const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1]
  expect(canonical && new URL(canonical).pathname).toBe(BPM_PAGE_PATH)
  expect(canonical && new URL(canonical).search).toBe('')
  const types = [
    ...html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g),
  ].map((m) => JSON.parse(m[1] ?? '')['@type'])
  for (const type of ['WebApplication', 'HowTo', 'FAQPage', 'BreadcrumbList'])
    expect(types, type).toContain(type)
})
