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
 * 邀请归因：每个被邀请人只归因一次。删号只匿名化用户行，记录保留，邀请人名额不会因此回升；
 * 被邀请人的规范化邮箱摘要唯一，删号重注册不能再被归因（与注册赠送同一摘要）。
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
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('referral_inviter_user_id_idx').on(t.inviterUserId)],
)
