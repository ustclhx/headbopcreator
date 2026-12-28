import { checkoutCustomer, getPublicPricing } from '../billing/customer.functions.ts'
import { getHeadbopCreate } from './ai/create.functions.ts'
import { reportBuyFail } from './buy.functions.ts'
import { resolveBuy } from './buy.ts'

/** /buy 路由的加载：由路由按需引入，不进首页包 */
export function loadBuy(plan: string | undefined) {
  return resolveBuy(plan, {
    workspaceSlug: async () => (await getHeadbopCreate({ data: {} })).workspaceSlug,
    catalog: () => getPublicPricing(),
    checkout: (input) => checkoutCustomer({ data: { ...input, provider: 'stripe' } }),
    reportFail: (input) => reportBuyFail({ data: input }),
  })
}
