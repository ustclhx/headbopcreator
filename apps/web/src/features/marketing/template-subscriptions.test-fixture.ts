// 本站只卖积分包（packages/billing/src/catalog.ts）；模板的订阅展示逻辑仍在，用模板原来的两档示例订阅测试。
import { DEFAULT_FREE_FEATURES } from '@headbopcreator/entitlements'
import { examplePricingCatalog } from '../../../scripts/pricing-snapshot.ts'
import type { PricingCatalog } from './pricing-data.ts'

const SUBSCRIPTIONS: {
  key: string
  name: string
  credits: number
  features: typeof DEFAULT_FREE_FEATURES
  prices: { interval: 'month' | 'year'; amount: number }[]
}[] = [
  {
    key: 'pro',
    name: 'Pro (template example)',
    credits: 1000,
    features: {
      ...DEFAULT_FREE_FEATURES,
      models: [],
      maxConcurrentTasks: 10,
      storageGb: 50,
      watermark: false,
    },
    prices: [
      { interval: 'month', amount: 1900 },
      { interval: 'year', amount: 19000 },
    ],
  },
  {
    key: 'team',
    name: 'Team (template example)',
    credits: 5000,
    features: {
      ...DEFAULT_FREE_FEATURES,
      models: [],
      maxConcurrentTasks: 30,
      maxSeats: 10,
      storageGb: 200,
      publicApi: true,
      priorityQueue: true,
      watermark: false,
    },
    prices: [
      { interval: 'month', amount: 4900 },
      { interval: 'year', amount: 49000 },
    ],
  },
]

/** 本站目录（免费层 + 三档积分包）加上模板的两档示例订阅，免费层之后、积分包之前 */
export function catalogWithTemplateSubscriptions(): PricingCatalog {
  const site = examplePricingCatalog()
  const [free, ...packs] = site.plans
  if (!free) throw new Error('示例目录缺少免费层')
  return {
    ...site,
    plans: [
      free,
      ...SUBSCRIPTIONS.map((plan) => ({
        id: `example:${plan.key}`,
        key: plan.key,
        name: plan.name,
        type: 'subscription' as const,
        credits: plan.credits,
        creditExpiryDays: null,
        features: plan.features,
      })),
      ...packs,
    ],
    prices: [
      ...site.prices,
      ...SUBSCRIPTIONS.flatMap((plan) =>
        plan.prices.map((price) => ({
          id: `example:${plan.key}:stripe:${price.interval}`,
          planId: `example:${plan.key}`,
          provider: 'stripe' as const,
          interval: price.interval,
          amount: price.amount,
          currency: 'USD',
          active: false,
          available: false,
        })),
      ),
    ],
  }
}
