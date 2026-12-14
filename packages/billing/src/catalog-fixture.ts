import { type Database, plan, planPrice } from '@headbopcreator/db'
import { DEFAULT_FREE_FEATURES } from '@headbopcreator/entitlements'
import { inArray } from 'drizzle-orm'
import type { CatalogEntry } from './catalog.ts'

/**
 * 目录写入与同步测试用的独立夹具：免费层、两档月付/年付订阅和一档积分包，与本站实际售卖目录无关，
 * 本站改价目不影响这些用例。套餐键带 fixture_ 前缀，不与真实目录冲突；每次调用返回新副本，用例可以就地改金额。
 */
export function fixtureCatalog(): CatalogEntry[] {
  return [
    {
      key: 'free',
      name: 'Free',
      type: 'subscription',
      credits: 0,
      creditExpiryDays: null,
      rollover: false,
      features: DEFAULT_FREE_FEATURES,
      sort: 0,
      active: true,
      prices: [],
    },
    {
      key: 'fixture_pro',
      name: 'Pro (fixture)',
      type: 'subscription',
      credits: 1000,
      creditExpiryDays: null,
      rollover: false,
      features: { ...DEFAULT_FREE_FEATURES, models: [], maxConcurrentTasks: 10, watermark: false },
      sort: 10,
      active: true,
      prices: [
        { interval: 'month', amount: 1900 },
        { interval: 'year', amount: 19000 },
      ],
    },
    {
      key: 'fixture_team',
      name: 'Team (fixture)',
      type: 'subscription',
      credits: 5000,
      creditExpiryDays: null,
      rollover: false,
      features: { ...DEFAULT_FREE_FEATURES, models: [], maxConcurrentTasks: 30, watermark: false },
      sort: 20,
      active: true,
      prices: [
        { interval: 'month', amount: 4900 },
        { interval: 'year', amount: 49000 },
      ],
    },
    {
      key: 'fixture_pack',
      name: 'Credit pack (fixture)',
      type: 'credit_pack',
      credits: 1000,
      creditExpiryDays: 365,
      rollover: false,
      features: DEFAULT_FREE_FEATURES,
      sort: 30,
      active: true,
      prices: [{ interval: null, amount: 1000 }],
    },
  ]
}

export const FIXTURE_PLAN_KEYS = ['fixture_pro', 'fixture_team', 'fixture_pack']

/** 删掉事务外写入的夹具套餐与价格，免得留在共用的隔离库里影响其他用例；免费层属于真实目录，保留 */
export async function removeFixtureCatalog(db: Database): Promise<void> {
  const rows = await db.select().from(plan).where(inArray(plan.key, FIXTURE_PLAN_KEYS))
  const ids = rows.map((row) => row.id)
  if (!ids.length) return
  await db.delete(planPrice).where(inArray(planPrice.planId, ids))
  await db.delete(plan).where(inArray(plan.id, ids))
}
