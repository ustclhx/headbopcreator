#!/usr/bin/env -S node --experimental-strip-types
import { seedCatalog } from '@headbopcreator/billing'
// headbopcreator 上线初始化（可重跑）：写入售卖目录（免费层 + 三档积分包）、两个 AI 模型，
// 并把两个模型授权给全部套餐。在 apps/web 下运行：pnpm --filter @headbopcreator/web seed:headbop。连接串用 DATABASE_URL（生产传 migrator 连接，不打印）。
import { aiModel, createDb, plan } from '@headbopcreator/db'
import { eq, sql } from 'drizzle-orm'
import { AI_MODES, AI_OPEN } from '../src/features/headbop/ai/models.ts'

const url = process.env.DATABASE_URL
if (!url) throw new Error('Set DATABASE_URL')
const db = createDb({ connectionString: url })

const imageParam = {
  type: 'string',
  title: 'Image',
  format: 'file',
  'x-standard': { param: 'image' },
}
const promptParam = (prompt: string) => ({
  type: 'string',
  title: 'Prompt',
  enum: [prompt],
  default: prompt,
  'x-standard': { param: 'prompt' },
})

const models = [
  {
    ...base('avatar'),
    kind: 'image' as const,
    paramsSchema: {
      type: 'object',
      required: ['prompt', 'image_url'],
      additionalProperties: false,
      description:
        'Reference: https://fal.ai/models/fal-ai/flux-pro/kontext/api (checked 2026-12-14)',
      properties: {
        prompt: promptParam(AI_MODES.avatar.prompt),
        image_url: imageParam,
        output_format: { enum: ['png'], type: 'string', title: 'Format', default: 'png' },
      },
    },
  },
  {
    ...base('video'),
    kind: 'video' as const,
    paramsSchema: {
      type: 'object',
      required: ['prompt', 'image_url', 'duration'],
      additionalProperties: false,
      description:
        'Reference: https://fal.ai/models/fal-ai/minimax/hailuo-02-fast/image-to-video/api (checked 2026-12-14)',
      properties: {
        prompt: promptParam(AI_MODES.video.prompt),
        image_url: imageParam,
        duration: {
          enum: ['6'],
          type: 'string',
          title: 'Duration',
          default: '6',
          'x-standard': { param: 'duration' },
        },
        prompt_optimizer: {
          enum: [false],
          type: 'boolean',
          title: 'Prompt optimizer',
          default: false,
        },
      },
    },
  },
]

function base(mode: keyof typeof AI_MODES) {
  const item = AI_MODES[mode]
  return {
    key: item.modelKey,
    displayName: item.name,
    provider: item.provider,
    providerModelId: item.providerModelId,
    pricing: { mode: 'per_call', credits: item.credits, chargeOn: 'success' } as never,
    // AI 未开放时模型保持停用，重跑脚本不会把它打开
    enabled: AI_OPEN,
    sort: mode === 'avatar' ? 10 : 20,
  }
}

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
