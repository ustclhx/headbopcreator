import { signupBonusPending } from '@headbopcreator/billing'
import { getCreditBalance } from '@headbopcreator/credits'
import { createServerFn } from '@tanstack/react-start'
import { withBilling } from '@web/server/feature-gates.ts'
import { withWorkspace } from '@web/server/middleware.ts'
import { templateConfig } from '@web/server/template-config.ts'

/** /create 首屏：当前空间与可用积分。未登录时 withWorkspace 抛出到 /login 的跳转，由路由改写为带回跳地址。 */
export const getHeadbopCreate = createServerFn({ method: 'GET' })
  .middleware([withBilling, withWorkspace])
  .handler(async ({ context }) => {
    const { db, user, workspace } = context
    const [balance, bonusPending] = await Promise.all([
      getCreditBalance(db, workspace.id),
      // 赠送发到个人空间，在别的空间里验证邮箱也不会让这里的余额变多
      templateConfig.credits.enabled &&
        workspace.id === user.id &&
        signupBonusPending({ db, user, config: templateConfig.billing }),
    ])
    return {
      userId: user.id,
      email: user.email,
      workspaceId: workspace.id,
      workspaceSlug: workspace.slug,
      readOnly: context.workspaceReadOnly,
      credits: balance.available,
      /** 验证邮箱就能领到注册赠送积分 */
      bonusPending,
    }
  })
