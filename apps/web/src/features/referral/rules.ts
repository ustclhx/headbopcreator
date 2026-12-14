import type { ReferralRules } from '@headbopcreator/billing'
import { SHARE_EARN } from '../headbop/content.ts'

/** 分享与邀请的数额与上限：页面、条款与服务端共用 content.ts 的 SHARE_EARN */
export const REFERRAL_RULES: ReferralRules = {
  shareCredits: SHARE_EARN.share,
  inviterCredits: SHARE_EARN.inviter,
  inviteeCredits: SHARE_EARN.invitee,
  maxInvites: SHARE_EARN.maxInvites,
}
