import { getCreditBalance } from '@headbopcreator/credits'
import { createServerFn } from '@tanstack/react-start'
import { withBilling } from '@web/server/feature-gates.ts'
import { withWorkspace } from '@web/server/middleware.ts'

/** /create 首屏：当前空间与可用积分。未登录时 withWorkspace 抛出到 /login 的跳转，由路由改写为带回跳地址。 */
export const getHeadbopCreate = createServerFn({ method: 'GET' })
  .middleware([withBilling, withWorkspace])
  .handler(async ({ context }) => {
    const balance = await getCreditBalance(context.db, context.workspace.id)
    return {
      workspaceId: context.workspace.id,
      workspaceSlug: context.workspace.slug,
      readOnly: context.workspaceReadOnly,
      credits: balance.available,
    }
  })
