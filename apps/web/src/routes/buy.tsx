import { createFileRoute, redirect } from '@tanstack/react-router'
import { checkoutCustomer, getPublicPricing } from '../features/billing/customer.functions.ts'
import { getHeadbopCreate } from '../features/headbop/ai/create.functions.ts'
import { buyPlanKey, resolveBuy } from '../features/headbop/buy.ts'

// 定价页「Buy」：已登录直达所选积分包的 Stripe 收银台；未登录先去 Google 登录再回来
export const Route = createFileRoute('/buy')({
  validateSearch: (search: Record<string, unknown>): { plan?: string } => {
    const plan = buyPlanKey(search.plan)
    return plan ? { plan } : {}
  },
  loaderDeps: ({ search }) => ({ plan: search.plan }),
  loader: async ({ deps }) => {
    const target = await resolveBuy(deps.plan, {
      workspaceSlug: async () => (await getHeadbopCreate({ data: {} })).workspaceSlug,
      catalog: () => getPublicPricing(),
      checkout: (input) => checkoutCustomer({ data: { ...input, provider: 'stripe' } }),
    })
    if (target.kind === 'billing')
      throw redirect({ to: '/app/$slug/billing', params: { slug: target.slug } })
    throw redirect({ href: target.href })
  },
  head: () => ({ meta: [{ name: 'robots', content: 'noindex, nofollow' }] }),
})
