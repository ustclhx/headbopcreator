import { randomUUID } from 'node:crypto'
import { getCreditBalance, grant } from '@headbopcreator/credits'
import { expect, test } from '@playwright/test'
import templateConfig from '../../../template.config.ts'
import { creditsText } from '../src/features/headbop/ai/models.ts'
import { actionDb, actor } from './billing-actions-helper.ts'
import { emailLink, hydrated, register, simulateClientIp } from './fixtures.ts'

test('创作失败后重读余额，包含页面打开后到账的积分', async ({ page }) => {
  const db = actionDb()
  try {
    const email = `create-${randomUUID()}@example.com`
    await simulateClientIp(page)
    await register(page, email)
    const { workspaceId } = await actor(email)
    const addCredits = () =>
      grant(db, {
        workspaceId,
        source: 'admin',
        sourceRef: randomUUID(),
        amount: 20,
        expiresAt: new Date(Date.now() + 86400000),
      })
    await addCredits()
    await page.goto('/create')
    await hydrated(page)
    const displayed = page.locator('main h1 + p')
    await expect(displayed).toContainText(
      creditsText((await getCreditBalance(db, workspaceId)).available),
    )
    await addCredits()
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
      route.fulfill({ json: { task: { id: 'test', status: 'failed', files: [] } } }),
    )
    await page
      .locator('main input[type=file]')
      .setInputFiles('public/examples/ai-avatar-input-shiba.webp')
    await page.getByRole('checkbox').click()
    await page.locator('main button[aria-busy="false"]').click()
    await expect(displayed).toContainText(
      creditsText((await getCreditBalance(db, workspaceId)).available),
    )
  } finally {
    await db.$client.end()
  }
})

test('邮箱未验证的新账号：发验证邮件，点开链接回到 /create 就有赠送积分', async ({ page }) => {
  const bonus = templateConfig.billing.signupBonusCredits
  test.skip(bonus === 0, 'billing.signupBonusCredits 为 0，无注册赠送')
  const email = `create-verify-${randomUUID()}@example.com`
  await simulateClientIp(page)
  await register(page, email)
  await page.goto('/create?mode=video')
  await hydrated(page)
  const balance = page.locator('main h1 + p')
  const buyLinks = page.locator('main a[href="/pricing"]')
  await expect(balance).toContainText(creditsText(0))
  await expect(buyLinks).toHaveCount(1)
  // 链接失效回到本页时说明原因
  const status = page.locator('main button[aria-busy] + [role=status]')
  await page.goto('/api/auth/verify-email?token=bad&callbackURL=%2Fcreate%3Fmode%3Dvideo')
  await expect(page).toHaveURL(/\/create\?mode=video&error=INVALID_TOKEN$/)
  await hydrated(page)
  await expect(status).not.toBeEmpty()

  await page.locator('main button[aria-busy="false"]').click()
  await expect(status).toContainText(email)
  await page.goto(await emailLink(email))
  await expect(page).toHaveURL(/\/create\?mode=video$/)
  await expect(balance).toContainText(creditsText(bonus))
  await expect(status).toHaveCount(0)
})

test('在手机上验证后，电脑上的旧页面再点发送：只刷新余额，不再发信', async ({ page, browser }) => {
  const bonus = templateConfig.billing.signupBonusCredits
  test.skip(bonus === 0, 'billing.signupBonusCredits 为 0，无注册赠送')
  const email = `create-device-${randomUUID()}@example.com`
  await simulateClientIp(page)
  await register(page, email)
  let sends = 0
  page.on('request', (request) => {
    if (request.url().endsWith('/api/auth/send-verification-email')) sends += 1
  })
  await page.goto('/create')
  await hydrated(page)
  const send = page.locator('main button[aria-busy="false"]')
  const status = page.locator('main button[aria-busy] + [role=status]')
  await send.click()
  await expect(status).toContainText(email)
  const phone = await browser.newContext()
  try {
    const opened = await phone.newPage()
    await opened.goto(await emailLink(email))
    await expect(opened.locator('main h1 + p')).toContainText(creditsText(bonus))
  } finally {
    await phone.close()
  }
  await send.click()
  await expect(page.locator('main h1 + p')).toContainText(creditsText(bonus))
  await expect(status).toHaveCount(0)
  expect(sends).toBe(1)
})
