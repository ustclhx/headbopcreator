import { describe, expect, it } from 'vitest'
import { examplePricingCatalog } from '../../../scripts/pricing-snapshot.ts'
import {
  groupPricingPlans,
  marketingPlans,
  pricingFeatures,
  pricingForInterval,
} from './pricing-data.ts'
import { catalogWithTemplateSubscriptions } from './template-subscriptions.test-fixture.ts'

describe('公开定价展示', () => {
  it('groups subscriptions and packs while changing only subscription intervals and retaining features', () => {
    const catalog = catalogWithTemplateSubscriptions()
    const groups = groupPricingPlans(marketingPlans(catalog))
    expect(groups.subscriptions.every((plan) => plan.type === 'subscription')).toBe(true)
    expect(groups.creditPacks.length).toBeGreaterThan(0)
    for (const plan of groups.subscriptions) {
      expect(pricingForInterval(plan, 'year').every((price) => price.interval === 'year')).toBe(
        true,
      )
      expect(plan.features).toEqual(catalog.plans.find((entry) => entry.key === plan.key)?.features)
      expect(pricingFeatures(plan.features)).toContainEqual({
        key: 'maxConcurrentTasks',
        value: plan.features.maxConcurrentTasks,
      })
    }
    for (const pack of groups.creditPacks)
      expect(pricingForInterval(pack, 'year')).toEqual(pricingForInterval(pack, 'month'))
  })

  it('仅有积分包的目录在两种订阅周期下仍返回全部一次性价格', () => {
    const catalog = examplePricingCatalog()
    const packPlans = catalog.plans.filter((plan) => plan.type === 'credit_pack')
    const groups = groupPricingPlans(marketingPlans({ ...catalog, plans: packPlans }))
    expect(groups.subscriptions).toEqual([])
    expect(groups.creditPacks.map((plan) => plan.key)).toEqual(packPlans.map((plan) => plan.key))
    expect(groups.creditPacks.length).toBeGreaterThan(0)
    for (const pack of groups.creditPacks) {
      const prices = pricingForInterval(pack, 'month')
      expect(prices.length).toBeGreaterThan(0)
      expect(prices.every((price) => price.interval === null)).toBe(true)
      expect(pricingForInterval(pack, 'year')).toEqual(prices)
    }
  })

  it('区块展示套餐的积分、权益与价格，并合并不同支付渠道的同周期报价', () => {
    const plans = marketingPlans(catalogWithTemplateSubscriptions())
    const pro = plans.find((plan) => plan.key === 'pro')
    expect(pro).toMatchObject({ credits: 1000, maxSeats: 1, storageGb: 50 })
    expect(pro?.prices.map((p) => [p.interval, p.amount])).toEqual([
      ['month', 1900],
      ['year', 19000],
    ])
  })

  it('本站目录只有免费层和三档积分包：$4.99 / $12.99 / $29.99，积分一年有效', () => {
    const groups = groupPricingPlans(marketingPlans(examplePricingCatalog()))
    expect(groups.subscriptions.filter((plan) => plan.prices.length > 0)).toEqual([])
    expect(
      groups.creditPacks.map((pack) => [
        pack.key,
        pack.credits,
        pack.creditExpiryDays,
        pricingForInterval(pack, 'month').map((price) => price.amount),
      ]),
    ).toEqual([
      ['credits_100', 100, 365, [499]],
      ['credits_300', 300, 365, [1299]],
      ['credits_750', 750, 365, [2999]],
    ])
  })
})
