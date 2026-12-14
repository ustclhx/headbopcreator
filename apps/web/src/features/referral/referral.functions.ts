import { claimReferral, getReferralStatus, grantShareBonus } from '@headbopcreator/billing'
import { createServerFn } from '@tanstack/react-start'
import { z } from 'zod'
import { withCredits } from '../../server/feature-gates.ts'
import { withSession } from '../../server/middleware.ts'
import { SHARE_EARN } from '../headbop/content.ts'

/** 注册后一小时内回到站点才算新用户（Google 登录回跳通常只要几秒）；更早注册的老用户带着邀请链接登录不归因 */
const SIGNUP_WINDOW_MS = 60 * 60 * 1000

const RULES = {
  shareCredits: SHARE_EARN.share,
  inviterCredits: SHARE_EARN.inviter,
  inviteeCredits: SHARE_EARN.invitee,
  maxInvites: SHARE_EARN.maxInvites,
  signupWindowMs: SIGNUP_WINDOW_MS,
}

/** 分享入口的状态：邀请码、是否已领分享奖励、已邀请人数。未登录时 withSession 抛出登录跳转，页面按访客显示。 */
export const getShareEarn = createServerFn({ method: 'GET' })
  .middleware([withCredits, withSession])
  .handler(({ context }) => getReferralStatus(context.db, context.user.id))

/** 点击分享按钮后发分享奖励；身份与资格只认数据库 */
export const claimShareCredits = createServerFn({ method: 'POST' })
  .middleware([withCredits, withSession])
  .handler(({ context }) =>
    grantShareBonus({ db: context.db, userId: context.user.id, rules: RULES }),
  )

/** 新注册后用浏览器暂存的邀请码归因 */
export const claimReferralCode = createServerFn({ method: 'POST' })
  .middleware([withCredits, withSession])
  .validator(z.object({ code: z.string().min(1).max(32) }))
  .handler(({ context, data }) =>
    claimReferral({ db: context.db, userId: context.user.id, code: data.code, rules: RULES }),
  )
