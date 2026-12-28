import { redirect } from '@tanstack/react-router'
import { describe, expect, it, vi } from 'vitest'
import { type BuyDeps, resolveBuy } from './buy.ts'
import { buyPlanKey } from './buy-path.ts'

const catalog = {
  plans: [
    { id: 'p-small', key: 'credits_small', type: 'credit_pack' },
    { id: 'p-sub', key: 'pro', type: 'subscription' },
    { id: 'p-off', key: 'credits_off', type: 'credit_pack' },
  ],
  prices: [
    {
      id: '01900000-0000-7000-8000-0000000000a1',
      planId: 'p-small',
      provider: 'paypal',
      available: true,
    },
    {
      id: '01900000-0000-7000-8000-0000000000a2',
      planId: 'p-small',
      provider: 'stripe',
      available: true,
    },
    {
      id: '01900000-0000-7000-8000-0000000000b1',
      planId: 'p-sub',
      provider: 'stripe',
      available: true,
    },
    {
      id: '01900000-0000-7000-8000-0000000000c1',
      planId: 'p-off',
      provider: 'stripe',
      available: false,
    },
  ],
}

function deps(overrides: Partial<BuyDeps> = {}) {
  return {
    workspaceSlug: vi.fn(async () => 'u-1'),
    catalog: vi.fn(async () => catalog),
    checkout: vi.fn(async () => ({
      ok: true as const,
      result: { url: 'https://checkout.stripe.com/c/pay/cs_test_1' },
    })),
    reportFail: vi.fn(async () => {}),
    ...overrides,
  }
}

describe('定价页 Buy 直达收银台', () => {
  it('未登录：去登录，redirect 带上含积分包的站内购买地址', async () => {
    const d = deps({
      workspaceSlug: vi.fn(async () => Promise.reject(redirect({ href: '/login' }))),
    })
    await expect(resolveBuy('credits_small', d)).resolves.toEqual({
      kind: 'login',
      href: '/login?redirect=%2Fbuy%3Fplan%3Dcredits_small',
    })
    await expect(resolveBuy(undefined, d)).resolves.toEqual({
      kind: 'login',
      href: '/login?redirect=%2Fbuy',
    })
    expect(d.checkout).not.toHaveBeenCalled()
  })

  it('已登录且积分包在售：用 Stripe 价格调结账并跳到收银台', async () => {
    const d = deps()
    await expect(resolveBuy('credits_small', d)).resolves.toEqual({
      kind: 'checkout',
      href: 'https://checkout.stripe.com/c/pay/cs_test_1',
    })
    expect(d.checkout).toHaveBeenCalledWith({
      slug: 'u-1',
      planPriceId: '01900000-0000-7000-8000-0000000000a2',
      idempotencyKey: expect.stringMatching(/^[0-9a-f-]{36}$/),
    })
  })

  it.each([
    ['没带积分包', undefined],
    ['目录里没有', 'credits_none'],
    ['不是积分包', 'pro'],
    ['暂停销售', 'credits_off'],
  ])('%s：回到账单页，不建结账', async (_label, plan) => {
    const d = deps()
    await expect(resolveBuy(plan, d)).resolves.toEqual({ kind: 'billing', slug: 'u-1' })
    expect(d.checkout).not.toHaveBeenCalled()
    // 没带积分包只是去账单页，不算结账失败
    expect(vi.mocked(d.reportFail).mock.calls).toEqual(
      plan ? [[{ plan, reason: 'price_unavailable' }]] : [],
    )
  })

  it('失败原因各记一次：结账函数返回的失败由它自己记；统计出错不影响回账单页', async () => {
    const billing = { kind: 'billing', slug: 'u-1' }
    const down = () => vi.fn(async () => Promise.reject(new Error('down')))
    for (const [overrides, calls] of [
      [{ catalog: down() }, [[{ plan: 'credits_small', reason: 'catalog_unavailable' }]]],
      [{ checkout: down() }, [[{ plan: 'credits_small', reason: 'session_failed' }]]],
      [{ checkout: vi.fn(async () => ({ ok: false as const, error: 'X' })) }, []],
      [{ checkout: vi.fn(async () => Promise.reject(redirect({ href: '/login' }))) }, []],
    ] as [Partial<BuyDeps>, unknown[]][]) {
      const d = deps(overrides)
      await resolveBuy('credits_small', d)
      expect(vi.mocked(d.reportFail).mock.calls).toEqual(calls)
    }
    await expect(
      resolveBuy('credits_small', deps({ catalog: down(), reportFail: down() })),
    ).resolves.toEqual(billing)
  })

  it('结账失败或报错：回到账单页；会话失效：重新登录后回到购买地址', async () => {
    await expect(
      resolveBuy(
        'credits_small',
        deps({
          checkout: vi.fn(async () => ({ ok: false as const, error: 'BILLING_UNAVAILABLE' })),
        }),
      ),
    ).resolves.toEqual({ kind: 'billing', slug: 'u-1' })
    await expect(
      resolveBuy(
        'credits_small',
        deps({ checkout: vi.fn(async () => Promise.reject(new Error('down'))) }),
      ),
    ).resolves.toEqual({ kind: 'billing', slug: 'u-1' })
    await expect(
      resolveBuy(
        'credits_small',
        deps({ catalog: vi.fn(async () => Promise.reject(new Error('db'))) }),
      ),
    ).resolves.toEqual({ kind: 'billing', slug: 'u-1' })
    await expect(
      resolveBuy(
        'credits_small',
        deps({ checkout: vi.fn(async () => Promise.reject(redirect({ href: '/login' }))) }),
      ),
    ).resolves.toEqual({ kind: 'login', href: '/login?redirect=%2Fbuy%3Fplan%3Dcredits_small' })
  })

  it('只接受积分包键形状的值', () => {
    expect(buyPlanKey('credits_small')).toBe('credits_small')
    for (const bad of [undefined, 1, '', 'A', '../admin', 'x&redirect=//evil', 'a'.repeat(65)])
      expect(buyPlanKey(bad)).toBeUndefined()
  })
})
