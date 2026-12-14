#!/usr/bin/env -S node --experimental-strip-types
import { seedCatalog } from '@headbopcreator/billing'
// headbopcreator 上线初始化（可重跑）：写入售卖目录（免费层 + 三档积分包）、两个 AI 模型，
// 并把两个模型授权给全部套餐。在 apps/web 下运行：pnpm --filter @headbopcreator/web seed:headbop。连接串用 DATABASE_URL（生产传 migrator 连接，不打印）。
import { aiModel, createDb, plan } from '@headbopcreator/db'
import { eq, sql } from 'drizzle-orm'
import { HEADBOP_MODEL_ROWS as models } from '../src/features/headbop/ai/model-rows.ts'

const url = process.env.DATABASE_URL
if (!url) throw new Error('Set DATABASE_URL')
const db = createDb({ connectionString: url })

try {
  await seedCatalog(db)
  for (const model of models) {
    await db
      .insert(aiModel)
      .values(model)
      .onConflictDoUpdate({ target: aiModel.key, set: { ...model, updatedAt: new Date() } })
  }
  const keys = models.map((model) => model.key)
  const plans = await db.select({ id: plan.id, features: plan.features }).from(plan)
  for (const row of plans) {
    const current = (row.features as { models?: string[] }).models ?? []
    const next = [...new Set([...current, ...keys])]
    await db
      .update(plan)
      .set({
        features: sql`jsonb_set(${plan.features}, '{models}', ${JSON.stringify(next)}::jsonb)`,
      })
      .where(eq(plan.id, row.id))
  }
  console.log(`Seeded catalog, ${models.length} AI models, granted to ${plans.length} plans.`)
} finally {
  await db.$client.end()
}
