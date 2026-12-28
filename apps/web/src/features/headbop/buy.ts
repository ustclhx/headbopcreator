import type { CheckoutFailReason } from '@headbopcreator/shared/analytics'
import { isRedirect } from '@tanstack/react-router'
import { buyPath } from './buy-path.ts'

export type BuyTarget =
  | { kind: 'login'; href: string }
  | { kind: 'billing'; slug: string }
  | { kind: 'checkout'; href: string }

interface BuyCatalog {
  plans: readonly { id: string; key: string; type: string }[]
  prices: readonly { id: string; planId: string; provider: string; available: boolean }[]
}

export interface BuyDeps {
  /** 当前账户的空间；未登录时抛出登录跳转 */
  workspaceSlug: () => Promise<string>
  catalog: () => Promise<BuyCatalog>
  /** 与账单页同一个结账函数 */
  checkout: (input: {
    slug: string
    planPriceId: string
    idempotencyKey: string
  }) => Promise<{ ok: true; result: { url: string } } | { ok: false; error: string }>
  /** 没走到结账函数就失败时记一条统计；结账函数返回的失败由它自己记（customer.functions.ts） */
  reportFail: (input: { plan: string; reason: CheckoutFailReason }) => Promise<unknown>
}

/**
 * 定价页「Buy」：登录后直接为所选积分包建 Stripe 收银台；
 * 没带或带了不在售的积分包、结账失败时回到账单页（那里有完整的购买与报错提示）。
 */
export async function resolveBuy(plan: string | undefined, deps: BuyDeps): Promise<BuyTarget> {
  const login = {
    kind: 'login',
    href: `/login?redirect=${encodeURIComponent(buyPath(plan))}`,
  } as const
  let slug: string
  try {
    slug = await deps.workspaceSlug()
  } catch (error) {
    if (isRedirect(error)) return login
    throw error
  }
  const billing = { kind: 'billing', slug } as const
  if (!plan) return billing
  const failed = async (reason: CheckoutFailReason) => {
    await deps.reportFail({ plan, reason }).catch(() => {})
    return billing
  }
  let reason: CheckoutFailReason = 'catalog_unavailable'
  try {
    const catalog = await deps.catalog()
    const pack = catalog.plans.find((p) => p.key === plan && p.type === 'credit_pack')
    const price =
      pack &&
      catalog.prices.find((p) => p.planId === pack.id && p.provider === 'stripe' && p.available)
    if (!price) return failed('price_unavailable')
    reason = 'session_failed'
    const result = await deps.checkout({
      slug,
      planPriceId: price.id,
      idempotencyKey: crypto.randomUUID(),
    })
    return result.ok ? { kind: 'checkout', href: result.result.url } : billing
  } catch (error) {
    // 会话在结账前失效：重新登录后回到同一个购买地址
    if (isRedirect(error)) return login
    return failed(reason)
  }
}
