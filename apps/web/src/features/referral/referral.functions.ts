import {
  getInviteBonus,
  getReferralStatus,
  grantShareBonus,
  settlePendingReferral,
} from '@headbopcreator/billing'
import { createServerFn } from '@tanstack/react-start'
import { getRequest } from '@tanstack/react-start/server'
import { withCredits } from '../../server/feature-gates.ts'
import { withSession } from '../../server/middleware.ts'
import { reportPvuvEvent } from '../analytics/pvuv-server.ts'
import { isGmailAddress } from './gmail.ts'
import { REFERRAL_RULES } from './rules.ts'

/**
 * 分享入口的状态：邀请码、是否已领分享奖励、已邀请人数，以及邮箱是否 Gmail（只有 Gmail 用同邮箱登 Google
 * 一定会并入当前账号，见 packages/auth/src/oauth-email.ts）。未登录时 withSession 抛出登录跳转，页面按访客显示。
 * 读之前先结算待验邮的邀请归因：验邮回调出错时的兜底（个人页的注册赠分领取区与奖励区同页）；改用验证码登录完成验证的
 * 账号已被 Better Auth 移除 Google 身份，在这里按无资格丢弃记录。
 * 结算幂等，没有待定记录时只是一次按索引的查询。
 */
export const getShareEarn = createServerFn({ method: 'GET' })
  .middleware([withCredits, withSession])
  .handler(async ({ context }) => ({
    ...(await settleThenStatus(context.db, context.user.id)),
    gmail: isGmailAddress(context.user.email),
  }))

/** 点击分享按钮后发分享奖励；身份与资格只认数据库。积分实际入账（granted）后发 pvuv 的 share_credit_granted */
export const claimShareCredits = createServerFn({ method: 'POST' })
  .middleware([withCredits, withSession])
  .handler(async ({ context }) => {
    const result = await grantShareBonus({
      db: context.db,
      userId: context.user.id,
      rules: REFERRAL_RULES,
    })
    if (result.status === 'granted') {
      const userId = context.user.id
      reportPvuvEvent({
        headers: () => getRequest().headers,
        resolve: async () => ({
          userId,
          event: {
            name: 'share_credit_granted',
            // 每个账号只入账一次；不用用户 id 作事件 id（不向第三方发送用户标识）
            id: `share_credit_granted:${crypto.randomUUID()}`,
            props: { credits: result.credits },
          },
        }),
      })
    }
    return result
  })

/**
 * 带邀请码注册回跳后读一次结果，给页面提示用。归因本身在服务端首次创建用户时完成（server/auth.ts），
 * 这里只读不写。
 */
export const getInviteWelcome = createServerFn({ method: 'GET' })
  .middleware([withCredits, withSession])
  .handler(async ({ context }) => ({
    credits: await getInviteBonus(context.db, context.user.id, REFERRAL_RULES),
  }))

async function settleThenStatus(db: Parameters<typeof getReferralStatus>[0], userId: string) {
  await settlePendingReferral({ db, userId, rules: REFERRAL_RULES })
  return getReferralStatus(db, userId)
}
