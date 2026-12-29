import { newId } from '@headbopcreator/shared'
import { index, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core'
import { user } from './auth.ts'

/** 等候名单按规范化邮箱去重，邀请凭据只保存在服务端。 */
export const waitlist = pgTable('waitlist', {
  id: uuid('id').primaryKey().$defaultFn(newId),
  email: text('email').notNull().unique(),
  invitationNonce: uuid('invitation_nonce'),
  invitedAt: timestamp('invited_at', { withTimezone: true }),
  invitationExpiresAt: timestamp('invitation_expires_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
})

/** 每次重新订阅换确认凭据，旧确认链接不能恢复已退订的订阅。 */
export const newsletterSubscriber = pgTable(
  'newsletter_subscriber',
  {
    id: uuid('id').primaryKey().$defaultFn(newId),
    email: text('email').notNull().unique(),
    status: text('status', { enum: ['pending', 'confirmed', 'unsubscribed'] })
      .notNull()
      .default('pending'),
    confirmToken: uuid('confirm_token').notNull().$defaultFn(newId),
    confirmedAt: timestamp('confirmed_at', { withTimezone: true }),
    unsubscribedAt: timestamp('unsubscribed_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [index('newsletter_subscriber_status_id_idx').on(t.status, t.id)],
)

/** 每个用户一个邀请码，首次打开分享入口时生成；邀请链接为 `/?ref=<code>`。删号时删除，旧链接随之失效。 */
export const referralCode = pgTable('referral_code', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => user.id, { onDelete: 'cascade' }),
  code: text('code').notNull().unique(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

/**
 * 邀请归因：每个被邀请人只归因一次。删号只匿名化用户行，记录保留，邀请人名额不会因此回升。
 * 认人按 Google 账号标识的摘要（`signup_identity`）：被邀请人的身份摘要与规范化邮箱摘要各自唯一，
 * 邀请人名额按邀请人的身份摘要计数，同一 Google 身份删号重建后上限不重置。
 * 两个身份列由 0037 补上，旧行经迁移回填，新写入一律带值。
 */
export const referral = pgTable(
  'referral',
  {
    id: uuid('id').primaryKey().$defaultFn(newId),
    inviterUserId: uuid('inviter_user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    referredUserId: uuid('referred_user_id')
      .notNull()
      .unique()
      .references(() => user.id, { onDelete: 'cascade' }),
    referredEmailHash: text('referred_email_hash').notNull().unique(),
    inviterIdentityHash: text('inviter_identity_hash'),
    referredIdentityHash: text('referred_identity_hash').unique(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index('referral_inviter_user_id_idx').on(t.inviterUserId),
    index('referral_inviter_identity_hash_idx').on(t.inviterIdentityHash),
  ],
)

/**
 * 首次注册过的 Google 身份：`sha256('google:' + Google 账号标识)`。只在服务端首次实际创建用户时写入，
 * 删号后保留，同一 Google 身份再建账号不算新用户，不能再被邀请归因。
 *
 * pending 两列是待验邮的邀请归因：带邀请码首次用 Google 注册、但邮箱按 Google 归属规则暂未验证
 * （packages/auth/src/oauth-email.ts）时记下受邀者与邀请人，本站验邮成功后结算并清空
 * （packages/billing/src/referral.ts 的 settlePendingReferral）。不设外键：删号后结算时按账号不可用丢弃。
 */
export const signupIdentity = pgTable(
  'signup_identity',
  {
    identityHash: text('identity_hash').primaryKey(),
    pendingInviteeUserId: uuid('pending_invitee_user_id'),
    pendingInviterUserId: uuid('pending_inviter_user_id'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('signup_identity_pending_invitee_idx').on(t.pendingInviteeUserId)],
)

/**
 * 分享奖励的领取记录：每个 Google 身份、每个规范化邮箱终生一次，两列各自唯一，删号后保留。
 * user_id 只作记录，不设外键，删号匿名化或物理删除都不影响去重。
 */
export const shareBonus = pgTable('share_bonus', {
  id: uuid('id').primaryKey().$defaultFn(newId),
  userId: uuid('user_id').notNull(),
  identityHash: text('identity_hash').notNull().unique(),
  emailHash: text('email_hash').notNull().unique(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

/**
 * AI 助手引荐访客选填的「当时怎么问 AI 的」，用来反哺内容；只经只读 SQL 查看，没有后台页面。
 * 匿名：不存用户、IP、UA、邮箱。文字入库前去密钥与邮箱，落地路径已脱敏（web 的 features/ai-question/save.server.ts）。
 */
export const aiReferralPrompt = pgTable('ai_referral_prompt', {
  id: uuid('id').primaryKey().$defaultFn(newId),
  source: text('source', { enum: ['chatgpt', 'perplexity', 'claude'] }).notNull(),
  prompt: text('prompt').notNull(),
  landingPath: text('landing_path').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})
