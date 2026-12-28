import { CHECKOUT_FAIL_REASONS } from '@headbopcreator/shared/analytics'
import { createServerFn } from '@tanstack/react-start'
import { getRequest } from '@tanstack/react-start/server'
import { z } from 'zod'
import { withBilling } from '../../server/feature-gates.ts'
import { withRealSession, withWorkspace } from '../../server/middleware.ts'
import { buyFailDraft, reportPvuvEvent } from '../analytics/pvuv-server.ts'

/** /buy 没走到结账函数就失败（价格不在售、目录读不到）：失败后直接跳到不加载统计脚本的账单页，只能由服务端记 */
export const reportBuyFail = createServerFn({ method: 'POST' })
  .middleware([withBilling, withWorkspace, withRealSession])
  .inputValidator(
    z.strictObject({ plan: z.string().max(64), reason: z.enum(CHECKOUT_FAIL_REASONS) }),
  )
  .handler(async ({ context, data }) => {
    await reportPvuvEvent({
      eventName: 'checkout_fail',
      headers: () => getRequest().headers,
      userId: context.user.id,
      draft: (db) => buyFailDraft(db, data),
    })
  })
