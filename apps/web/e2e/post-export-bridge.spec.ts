import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, type Page, type Request, test } from '@playwright/test'
import { fixtureDb, hydrated, message, register, simulateClientIp } from './fixtures.ts'
import { stubTurnstile } from './turnstile.ts'

/**
 * 免费导出成功后的转化提示卡：导出前不出现、首屏没有 AI 身份查询；导出（文件真正下载成功）后查身份并出现在导出区，
 * 访客给 Google 登录、已登录给 AI 工作室入口；导出失败不出现；390 宽无横向溢出。
 * 截图写进 EVIDENCE_DIR（未设置时用已忽略的 test-results/evidence）。
 */
const SHOTS = resolve(process.env.EVIDENCE_DIR ?? 'test-results/evidence', 'post-export-bridge/r3')

// 开发服务器上首次编码 GIF 较慢
test.setTimeout(150_000)

/** 服务端函数的地址最后一段是 base64url 的 JSON，里面带函数名 */
function isIdentityUrl(url: URL) {
  const { pathname } = url
  if (!pathname.startsWith('/_serverFn/')) return false
  try {
    return Buffer.from(pathname.split('/').pop() ?? '', 'base64url')
      .toString()
      .includes('getHeadbopIdentity')
  } catch {
    return false
  }
}
const isIdentityRequest = (request: Request) => isIdentityUrl(new URL(request.url()))

/** 控制台错误只豁免核对过的外部响应：本地 Google 登录用假凭据，登录请求返回 403 */
const GOOGLE_SIGN_IN = /\/api\/auth\/sign-in\/social$/

/** 记录 AI 身份查询次数、页面错误与控制台错误 */
function watch(page: Page, allowConsole: (url: string) => boolean = () => false) {
  const state = { identity: 0, pageErrors: [] as string[], consoleErrors: [] as string[] }
  page.on('request', (r) => {
    if (isIdentityRequest(r)) state.identity += 1
  })
  page.on('pageerror', (e) => state.pageErrors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error' && !allowConsole(new URL(m.location().url || 'http://x').pathname))
      state.consoleErrors.push(m.text())
  })
  return state
}

async function openStudio(page: Page) {
  await page.goto('/')
  await hydrated(page)
  // 首屏分享入口的初始读取完成（按钮可点）后，再开始数 AI 身份查询
  await expect(page.getByTestId('share-x').first()).toBeEnabled({ timeout: 60_000 })
}

async function useStudioPage(page: Page, size: { width: number; height: number }) {
  await simulateClientIp(page)
  await stubTurnstile(page)
  await page.setViewportSize(size)
}

/** 水合完成前点击会被吞掉：点到导出开始（出现进度文字）为止，再确认下载成功 */
async function exportGif(page: Page) {
  const download = page.waitForEvent('download', { timeout: 90_000 })
  await expect(async () => {
    await page.getByTestId('studio-export-gif').click({ timeout: 2000 })
    await expect(page.locator('p[aria-live="polite"]').first()).not.toHaveText('', {
      timeout: 1500,
    })
  }).toPass({ timeout: 30_000 })
  expect(await (await download).failure()).toBeNull()
}

test.beforeEach(async ({ page }) => {
  await simulateClientIp(page)
  await stubTurnstile(page)
})

/** 真实本地账号：注册后会话留在浏览器里，返回邮箱供夹具改库 */
async function memberSession(page: Page) {
  const email = `bridge-${randomUUID()}@example.com`
  await register(page, email)
  return email
}

async function updateUser(sql: ReturnType<typeof fixtureDb>, email: string, banned: boolean) {
  await sql`update "user" set banned = ${banned} where email = ${email}`
}

const SIZES = [
  ['desktop', { width: 1280, height: 900 }],
  ['mobile', { width: 390, height: 844 }],
] as const

/** 导出 GIF 后的公共断言：卡片出现、不挡导出、无横向溢出；返回前已截图 */
async function expectCardAfterExport(
  page: Page,
  state: ReturnType<typeof watch>,
  action: 'post-export-ai' | 'post-export-sign-in',
  shot: string,
) {
  const card = page.getByTestId('post-export-card')
  await expect(card).toHaveCount(0)
  // 首屏操作前没有 AI 身份查询（分享区自己的状态查询不算）
  expect(state.identity).toBe(0)
  await exportGif(page)
  await expect(card).toBeVisible({ timeout: 30_000 })
  expect(state.identity).toBeGreaterThan(0)
  await expect(page.getByTestId('studio-export-gif')).toBeEnabled()
  await expect(page.getByTestId(action)).toBeVisible()
  await card.scrollIntoViewIfNeeded()
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )
  expect(overflow).toBeLessThanOrEqual(0)
  mkdirSync(SHOTS, { recursive: true })
  await page.screenshot({ path: resolve(SHOTS, shot) })
}

for (const scheme of ['light', 'dark'] as const) {
  for (const [name, size] of SIZES) {
    test(`访客导出 GIF 后出现登录提示（${name} ${scheme}）`, async ({ page }) => {
      await useStudioPage(page, size)
      await page.emulateMedia({ colorScheme: scheme })
      const state = watch(page, (path) => GOOGLE_SIGN_IN.test(path))
      await openStudio(page)
      await expectCardAfterExport(page, state, 'post-export-sign-in', `guest-${name}-${scheme}.png`)
      // 访客点登录动作发起 Google 登录请求（本地假凭据，不真登录）
      const signInRequest = page.waitForRequest('**/api/auth/sign-in/social')
      await page.getByTestId('post-export-sign-in').click()
      await signInRequest
      expect(state.pageErrors).toEqual([])
      expect(state.consoleErrors).toEqual([])
    })
  }
}

for (const [name, size] of SIZES) {
  test(`真实已登录会话导出 GIF 后出现 AI 入口（${name}）`, async ({ page }) => {
    await useStudioPage(page, size)
    const state = watch(page)
    await memberSession(page)
    await openStudio(page)
    await expectCardAfterExport(page, state, 'post-export-ai', `signed-in-${name}-light.png`)
    await expect(page.getByTestId('post-export-ai')).toHaveAttribute('href', '/create')
    expect(state.pageErrors).toEqual([])
    expect(state.consoleErrors).toEqual([])
  })
}

test('会话过期（会话记录已删）按访客处理', async ({ page }) => {
  await useStudioPage(page, SIZES[0][1])
  const state = watch(page)
  const email = await memberSession(page)
  const sql = fixtureDb()
  try {
    await sql`delete from session where user_id = (select id from "user" where email = ${email})`
  } finally {
    await sql.end()
  }
  await openStudio(page)
  await expectCardAfterExport(page, state, 'post-export-sign-in', 'expired-desktop-light.png')
  expect(state.pageErrors).toEqual([])
  expect(state.consoleErrors).toEqual([])
})

test('封禁账号（会话仍在）导出成功但不显示卡片', async ({ page }) => {
  await useStudioPage(page, SIZES[0][1])
  // 身份查询对封禁账号报错，浏览器会记一条该请求的失败日志，只豁免它
  const state = watch(page, (path) => path.startsWith('/_serverFn/'))
  const email = await memberSession(page)
  const sql = fixtureDb()
  try {
    await updateUser(sql, email, true)
    await openStudio(page)
    await exportGif(page)
    await expect.poll(() => state.identity, { timeout: 30_000 }).toBeGreaterThan(0)
    await expect(page.locator('p[aria-live="polite"]').first()).toContainText('GIF saved')
    // 给卡片留出出现的时间，仍不应出现
    await page.waitForTimeout(1500)
    await expect(page.getByTestId('post-export-card')).toHaveCount(0)
    expect(state.pageErrors).toEqual([])
  } finally {
    await updateUser(sql, email, false)
    await sql.end()
  }
})

test('导出失败不出现；成功后可关闭，关闭后再导出不再出现', async ({ page }) => {
  const state = watch(page)
  // 第一次 PNG 编码失败（toBlob 交回空），之后恢复正常
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.toBlob
    let failNext = true
    HTMLCanvasElement.prototype.toBlob = function (cb, ...rest) {
      if (failNext) {
        failNext = false
        cb(null)
        return
      }
      return original.call(this, cb, ...rest)
    }
  })
  await openStudio(page)
  const card = page.getByTestId('post-export-card')
  const png = page.getByTestId('studio-export-png')
  await png.click()
  await expect(page.locator('p[aria-live="polite"]').first()).toHaveText(
    message('headbop_export_png_failed'),
  )
  await expect(card).toHaveCount(0)
  expect(state.identity).toBe(0)

  const saved = page.waitForEvent('download', { timeout: 60_000 })
  await png.click()
  expect(await (await saved).failure()).toBeNull()
  await expect(card).toBeVisible({ timeout: 30_000 })
  await page.getByTestId('post-export-dismiss').click()
  await expect(card).toHaveCount(0)
  const again = page.waitForEvent('download', { timeout: 60_000 })
  await png.click()
  expect(await (await again).failure()).toBeNull()
  await expect(card).toHaveCount(0)
  expect(state.pageErrors).toEqual([])
  expect(state.consoleErrors).toEqual([])
})
