import { createFileRoute, redirect } from '@tanstack/react-router'
import { buyPlanKey } from '../features/headbop/buy-path.ts'

// 定价页「Buy」：已登录直达所选积分包的 Stripe 收银台；未登录先去 Google 登录再回来
export const Route = createFileRoute('/buy')({
  validateSearch: (search: Record<string, unknown>): { plan?: string } => {
    const plan = buyPlanKey(search.plan)
    return plan ? { plan } : {}
  },
  loaderDeps: ({ search }) => ({ plan: search.plan }),
  loader: async ({ deps }) => {
    const { loadBuy } = await import('../features/headbop/buy-load.ts')
    const target = await loadBuy(deps.plan)
    if (target.kind === 'billing')
      throw redirect({ to: '/app/$slug/billing', params: { slug: target.slug } })
    throw redirect({ href: target.href })
  },
})
