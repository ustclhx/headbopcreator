import { type AuthEnv, type CreateAuthDeps, createAuth } from '@headbopcreator/auth'
import { grantSignupBonus, recordSignup, settlePendingReferral } from '@headbopcreator/billing'
import type { Database } from '@headbopcreator/db'
import { REFERRAL_RULES } from '../features/referral/rules.ts'
import { templateConfig } from './template-config.ts'
import { resolveWorkspaceMaxSeats } from './workspace-data.ts'

/** 中立认证工厂；发信、注册准入与删除外部能力由 composition root 注入。 */
export function createWebAuth(config: AuthEnv, db: Database, deps: Omit<CreateAuthDeps, 'config'>) {
  return createAuth(config, db, {
    ...deps,
    config: templateConfig,
    resolveMaxSeats: deps.resolveMaxSeats ?? resolveWorkspaceMaxSeats,
    // 首次实际创建用户时登记 Google 身份，并按注册时带来的邀请码归因（packages/billing/src/referral.ts）
    onUserCreated:
      deps.onUserCreated ??
      (async (user, signup) => {
        if (templateConfig.credits.enabled)
          await recordSignup({
            db,
            userId: user.id,
            inviteCode: signup.inviteCode,
            rules: REFERRAL_RULES,
          })
      }),
    // 验邮成功：发注册赠分；受邀注册时邮箱暂未验证的，在这里结算记下的邀请归因（两件事互不拦着，出错照常抛出）
    onEmailVerified:
      deps.onEmailVerified ??
      (async (user) => {
        if (!templateConfig.credits.enabled) return
        const [bonus, referral] = await Promise.allSettled([
          grantSignupBonus({ db, userId: user.id, config: templateConfig.billing }),
          settlePendingReferral({ db, userId: user.id, rules: REFERRAL_RULES }),
        ])
        if (bonus.status === 'rejected') throw bonus.reason
        if (referral.status === 'rejected') throw referral.reason
        return bonus.value
      }),
  })
}
