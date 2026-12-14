import { getInviteBonus, getReferralStatus, grantShareBonus } from '@headbopcreator/billing'
import { createServerFn } from '@tanstack/react-start'
import { withCredits } from '../../server/feature-gates.ts'
import { withSession } from '../../server/middleware.ts'
import { REFERRAL_RULES } from './rules.ts'

/** 分享入口的状态：邀请码、是否已领分享奖励、已邀请人数。未登录时 withSession 抛出登录跳转，页面按访客显示。 */
export const getShareEarn = createServerFn({ method: 'GET' })
  .middleware([withCredits, withSession])
  .handler(({ context }) => getReferralStatus(context.db, context.user.id))

/** 点击分享按钮后发分享奖励；身份与资格只认数据库 */
export const claimShareCredits = createServerFn({ method: 'POST' })
  .middleware([withCredits, withSession])
  .handler(({ context }) =>
    grantShareBonus({ db: context.db, userId: context.user.id, rules: REFERRAL_RULES }),
  )

/**
 * 带邀请码注册回跳后读一次结果，给页面提示用。归因本身在服务端首次创建用户时完成（server/auth.ts），
 * 这里只读不写。
 */
export const getInviteWelcome = createServerFn({ method: 'GET' })
  .middleware([withCredits, withSession])
  .handler(async ({ context }) => ({
    credits: await getInviteBonus(context.db, context.user.id, REFERRAL_RULES),
  }))
