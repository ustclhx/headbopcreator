import { expect, type Page, test } from '@playwright/test'
import { BPM_MAX, BPM_PAGE_PATH } from '../src/features/headbop/content.ts'
import {
  CALC_DEFAULTS,
  loopMath,
  makerBpm,
  seconds3,
  toCalcQuery,
} from '../src/features/headbop/loop-calculator.ts'
import { hydrated } from './fixtures.ts'

// /bpm-to-loop-calculator：改 BPM、拍数、帧率后结果更新并写回查询串；分享链接还原；Open in maker 带 bpm 进工作台。
// 结果按计算器同一函数算出期望值，控件按 id、类型与按钮的 aria-label（由常量生成）取，不写死界面文字。
const bpmInput = 'section input[inputmode="decimal"]'
const beatsInput = 'section input[inputmode="numeric"]'
const results = '[aria-live="polite"]'
const openInMaker = 'section a[data-link-zone="action"]'

async function expectLoop(page: Page, bpm: number, beats: number, fps: 24 | 25 | 30 | 60) {
  const r = loopMath({ bpm, beats, fps })!
  await expect(page.locator(results)).toContainText(seconds3(r.loopSeconds))
  await expect(page.locator(results)).toContainText(`${r.frames} `)
  await expect.poll(() => new URL(page.url()).search).toBe(`?${toCalcQuery({ bpm, beats, fps })}`)
}

test('改 BPM、拍数、帧率时结果更新并写回地址，分享链接打开后还原', async ({ page }) => {
  await page.goto(BPM_PAGE_PATH)
  await hydrated(page)
  await expectLoop(page, CALC_DEFAULTS.bpm, CALC_DEFAULTS.beats, CALC_DEFAULTS.fps)

  await page.locator(bpmInput).fill('128')
  await expectLoop(page, 128, 8, 30)
  await page.locator('section button[aria-label="16 beats"]').click()
  await expect(page.locator(beatsInput)).toHaveValue('16')
  await expectLoop(page, 128, 16, 30)
  await page.locator('section button[aria-label="60 fps"]').click()
  await expectLoop(page, 128, 16, 60)
  await page.locator(beatsInput).fill('12')
  await expectLoop(page, 128, 12, 60)

  // 非法输入：输入框标红、按钮不可用、地址保留上一组合法值
  await page.locator(bpmInput).fill('500')
  await expect(page.locator(bpmInput)).toHaveAttribute('aria-invalid', 'true')
  await expect(page.locator(openInMaker)).toHaveCount(0)
  expect(new URL(page.url()).search).toBe(`?${toCalcQuery({ bpm: 128, beats: 12, fps: 60 })}`)

  const shared = `${BPM_PAGE_PATH}?${toCalcQuery({ bpm: 174, beats: 32, fps: 24 })}`
  await page.goto(shared)
  await hydrated(page)
  await expect(page.locator(bpmInput)).toHaveValue('174')
  await expect(page.locator(beatsInput)).toHaveValue('32')
  await expectLoop(page, 174, 32, 24)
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
  const r = loopMath(CALC_DEFAULTS)!
  await expect(page.locator(results)).toContainText(seconds3(r.loopSeconds))
  await expect(page.locator('h1')).toHaveCount(1)
  await context.close()

  const html = await (
    await request.get(`${BPM_PAGE_PATH}?bpm=128&beats=8&fps=30`, {
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; GPTBot/1.2; +https://openai.com/gptbot)' },
    })
  ).text()
  expect(html).toContain(seconds3(r.loopSeconds))
  const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1]
  expect(canonical && new URL(canonical).pathname).toBe(BPM_PAGE_PATH)
  expect(canonical && new URL(canonical).search).toBe('')
  const types = [
    ...html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g),
  ].map((m) => JSON.parse(m[1] ?? '')['@type'])
  for (const type of ['WebApplication', 'HowTo', 'FAQPage', 'BreadcrumbList'])
    expect(types, type).toContain(type)
})
