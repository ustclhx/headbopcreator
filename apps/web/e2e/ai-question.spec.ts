import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { grant } from '@headbopcreator/credits'
import { expect, type Page, test } from '@playwright/test'
import { actionDb, actor } from './billing-actions-helper.ts'
import {
  fillMessage,
  fixtureDb,
  hydrated,
  message,
  refuseDatabaseConnections,
  register,
  simulateClientIp,
} from './fixtures.ts'
import { stubTurnstile } from './turnstile.ts'

/**
 * AI 助手引荐访客的选填问题：做出结果后才出现，提交写一行匿名记录，提交或关闭后不再出现；其他来源看不到。
 * 截图写进 EVIDENCE_DIR（未设置时用已忽略的 test-results/evidence）。
 */
const SHOTS = resolve(process.env.EVIDENCE_DIR ?? 'test-results/evidence', 'ai-question')

// 开发服务器上首次编码 GIF 较慢
test.setTimeout(150_000)

const card = (page: Page) => page.getByTestId('ai-question')
const input = (page: Page) => card(page).getByRole('textbox')
const title = (assistant: string) => fillMessage(message('ai_question_title'), { assistant })

test.beforeEach(async ({ page }) => {
  await simulateClientIp(page)
  await stubTurnstile(page)
  // 不产生任何线上统计
  await page.route(/pvuv\.ai/, (route) => route.abort())
})

async function shot(page: Page, name: string) {
  mkdirSync(SHOTS, { recursive: true })
  await card(page).evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await page.screenshot({ path: resolve(SHOTS, name) })
}

/** 同一状态的浅色与深色各一张 */
async function shotBoth(page: Page, name: string) {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme })
    await expect(page.locator('html')).toHaveClass(colorScheme === 'dark' ? /dark/ : /^(?!.*dark)/)
    // 等颜色过渡结束
    await page.waitForTimeout(400)
    await shot(page, `${name}-${colorScheme}.png`)
  }
  await page.emulateMedia({ colorScheme: 'light' })
}

async function exportGif(page: Page) {
  const download = page.waitForEvent('download', { timeout: 90_000 })
  await expect(async () => {
    await page.getByTestId('studio-export-gif').click({ timeout: 2000 })
    await expect(page.locator('p[aria-live="polite"]').first()).not.toHaveText('', {
      timeout: 1500,
    })
  }).toPass({ timeout: 30_000 })
  expect(await (await download).failure()).toBeNull()
  // 导出后提示卡与问题卡同一时机挂载：它出现说明已交付
  await expect(page.getByTestId('post-export-card')).toBeVisible({ timeout: 30_000 })
}

test('从 chatgpt.com 来：导出后出现，提交写一行匿名记录，刷新再导出不再出现', async ({ page }) => {
  const sql = fixtureDb()
  const prompt = `free headbop gif maker ${randomUUID().slice(0, 8)}`
  try {
    // 首页是落地页，但首次来源要跨页面保留：从 /presets 进站再去首页
    await page.goto('/presets?token=hidden', { referer: 'https://chatgpt.com/' })
    await hydrated(page)
    await page.goto('/')
    await hydrated(page)
    await expect(card(page)).toHaveCount(0)
    await exportGif(page)
    await expect(card(page)).toContainText(title('ChatGPT'))
    // 不抢焦点、不挡下载按钮
    await expect(input(page)).not.toBeFocused()
    await expect(page.getByTestId('studio-export-gif')).toBeEnabled()
    await expect(page.getByTestId('ai-question-submit')).toBeDisabled()
    await shot(page, 'desktop-light.png')

    await input(page).fill(`  ${prompt}  `)
    await page.getByTestId('ai-question-submit').click()
    await expect(page.getByText(message('ai_question_thanks'))).toBeVisible({ timeout: 30_000 })
    const rows = await sql`select * from ai_referral_prompt where prompt = ${prompt}`
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ source: 'chatgpt', prompt, landing_path: '/presets' })
    expect(Object.keys(rows[0] ?? {}).sort()).toEqual([
      'created_at',
      'id',
      'landing_path',
      'prompt',
      'source',
    ])
    await expect(page.getByText(message('ai_question_thanks'))).toHaveCount(0, { timeout: 10_000 })

    await page.reload()
    await hydrated(page)
    await exportGif(page)
    await page.waitForLoadState('networkidle')
    await expect(card(page)).toHaveCount(0)
    await page.screenshot({ path: resolve(SHOTS, 'submitted-then-reloaded.png') })
  } finally {
    await sql`delete from ai_referral_prompt where prompt = ${prompt}`
    await sql.end()
  }
})

test('utm_source=perplexity：手机宽度不溢出；提交失败保留文字可再试，关闭后不再出现', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/?utm_source=Perplexity')
  await hydrated(page)
  await exportGif(page)
  await expect(card(page)).toContainText(title('Perplexity'))
  await shotBoth(page, 'perplexity-mobile')
  await page.route('**/_serverFn/**', (route) =>
    route.request().method() === 'POST' ? route.abort() : route.fallback(),
  )
  await input(page).fill('my question')
  await page.getByTestId('ai-question-submit').click()
  await expect(card(page).getByRole('alert')).toHaveText(message('ai_question_error'))
  await expect(input(page)).toHaveValue('my question')
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    ),
  ).toBeLessThanOrEqual(0)
  await shot(page, 'mobile-light-error.png')

  await page.getByTestId('ai-question-close').click()
  await expect(card(page)).toHaveCount(0)
  await page.reload()
  await hydrated(page)
  await exportGif(page)
  await page.waitForLoadState('networkidle')
  await expect(card(page)).toHaveCount(0)
  await page.screenshot({ path: resolve(SHOTS, 'closed-then-reloaded.png') })
})

test('数据库不可用回 500、超限回 429，回包只有固定错误码，不含提问原文与 SQL', async ({ page }) => {
  const sql = fixtureDb()
  const prompt = `private question ${randomUUID().slice(0, 8)}`
  try {
    await page.goto('/', { referer: 'https://chatgpt.com/' })
    await hydrated(page)
    await exportGif(page)
    await input(page).fill(prompt)
    const send = async () => {
      const reply = page.waitForResponse(
        (r) => r.request().method() === 'POST' && (r.request().postData() ?? '').includes(prompt),
      )
      await page.getByTestId('ai-question-submit').click()
      return reply
    }
    const restore = await refuseDatabaseConnections()
    let failed: Awaited<ReturnType<typeof send>>
    let body: string
    try {
      failed = await send()
      body = await failed.text()
    } finally {
      await restore()
    }
    expect(failed.status()).toBe(500)
    expect(body).toContain('AI_QUESTION_UNAVAILABLE')
    expect(body).not.toMatch(/private question|insert into|failed query|ai_referral_prompt/i)
    await expect(card(page).getByRole('alert')).toHaveText(message('ai_question_error'))

    // 重放同一请求直到触发每分钟 10 次的限流
    const request = failed.request()
    let limited: { status: number; body: string } | undefined
    for (let i = 0; i < 30 && !limited; i += 1) {
      const response = await page.request.post(request.url(), {
        headers: await request.allHeaders(),
        data: request.postData() ?? '',
      })
      if (response.status() === 429) limited = { status: 429, body: await response.text() }
    }
    expect(limited?.body).toContain('RATE_LIMITED')
    expect(limited?.body).not.toContain(prompt)
  } finally {
    await sql`delete from ai_referral_prompt where prompt = ${prompt}`
    await sql.end()
  }
})

test('卡片晚加载出来：下载、分享按钮不移位，焦点不变', async ({ page }) => {
  let release = () => {}
  const held = new Promise<void>((done) => {
    release = done
  })
  await page.route(/AiQuestionCard\.tsx/, async (route) => {
    await held
    await route.fallback()
  })
  await page.goto('/', { referer: 'https://www.perplexity.ai/' })
  await hydrated(page)
  await exportGif(page)
  const share = page.getByTestId('share-x').first()
  await expect(share).toBeEnabled({ timeout: 30_000 })
  await share.focus()
  const layout = () =>
    page.evaluate(() =>
      ['studio-export-gif', 'post-export-card', 'share-x'].map((id) => {
        const box = document.querySelector(`[data-testid="${id}"]`)?.getBoundingClientRect()
        return box && [box.x, box.y, box.width, box.height]
      }),
    )
  // 等通知条与提示卡的入场动画结束
  await page.waitForTimeout(600)
  await expect(card(page)).toHaveCount(0)
  const before = await layout()
  release()
  await expect(card(page)).toBeVisible({ timeout: 30_000 })
  expect(await layout()).toEqual(before)
  await expect(share).toBeFocused()
})

test('其他来源的访客看不到', async ({ page }) => {
  await page.goto('/', { referer: 'https://www.google.com/' })
  await hydrated(page)
  await exportGif(page)
  await page.waitForLoadState('networkidle')
  await expect(card(page)).toHaveCount(0)
})

test('从 claude.ai 来：/create 生成成功后出现在结果区', async ({ page }) => {
  const db = actionDb()
  try {
    await page.goto('/', { referer: 'https://claude.ai/' })
    await hydrated(page)
    const email = `ai-question-${randomUUID()}@example.com`
    await register(page, email)
    const { workspaceId } = await actor(email)
    await grant(db, {
      workspaceId,
      source: 'admin',
      sourceRef: randomUUID(),
      amount: 20,
      expiresAt: new Date(Date.now() + 86400000),
    })
    await page.route('**/api/files/uploads', (route) =>
      route.fulfill({ json: { fileId: 'avatar', uploadUrl: '/fake-upload', headers: {} } }),
    )
    await page.route('**/fake-upload', (route) => route.fulfill({ status: 200 }))
    await page.route('**/api/files/avatar/complete', (route) =>
      route.fulfill({ json: { id: 'avatar', status: 'ready' } }),
    )
    await page.route('**/api/headbop/generate', (route) =>
      route.fulfill({ json: { taskId: 'test' } }),
    )
    await page.route('**/api/ai/tasks/test?*', (route) =>
      route.fulfill({
        json: {
          task: {
            id: 'test',
            kind: 'image',
            status: 'succeeded',
            files: [{ id: 'out', downloadUrl: '/examples/ai-avatar-input-shiba.webp' }],
          },
        },
      }),
    )
    await page.goto('/create')
    await hydrated(page)
    await expect(card(page)).toHaveCount(0)
    await page
      .locator('main input[type=file]')
      .setInputFiles('public/examples/ai-avatar-input-shiba.webp')
    await page.getByRole('checkbox').click()
    await page.locator('main button[aria-busy="false"]').click()
    await expect(card(page)).toContainText(title('Claude'), { timeout: 30_000 })
    await shotBoth(page, 'create-desktop')
    await page.setViewportSize({ width: 390, height: 844 })
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    ).toBeLessThanOrEqual(0)
    await shotBoth(page, 'create-mobile')
  } finally {
    await db.$client.end()
  }
})
