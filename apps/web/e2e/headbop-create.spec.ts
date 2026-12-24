import { randomUUID } from 'node:crypto'
import { getCreditBalance, grant } from '@headbopcreator/credits'
import { expect, test } from '@playwright/test'
import { creditsText } from '../src/features/headbop/ai/models.ts'
import { actionDb, actor } from './billing-actions-helper.ts'
import { hydrated, register, simulateClientIp } from './fixtures.ts'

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
