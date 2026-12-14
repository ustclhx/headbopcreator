import { CreditsError, grant, lockWorkspaceCredits } from '@headbopcreator/credits'
import { creditGrant, type Database, referral, referralCode, user } from '@headbopcreator/db'
import { and, count, eq, or } from 'drizzle-orm'
import { bonusEmailBlacklisted, emailDigest, lockOwner, personalAccount } from './signup.ts'

/** 分享与邀请奖励的数额与上限，由站点传入（apps/web 的 features/referral/rules.ts）。 */
export interface ReferralRules {
  /** 分享奖励，每人终生一次 */
  shareCredits: number
  /** 邀请人每邀请一位新用户所得 */
  inviterCredits: number
  /** 被邀请人在注册赠送之外另得 */
  inviteeCredits: number
  /** 每位邀请人最多计入的人数 */
  maxInvites: number
  /** 注册后多久之内的账号算「新注册」，可以被归因 */
  signupWindowMs: number
}

type Tx = Parameters<Parameters<Database['transaction']>[0]>[0]

const CODE_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'
const CODE_LENGTH = 8
export const REFERRAL_CODE_PATTERN = /^[a-hjkmnp-z2-9]{8}$/

function randomCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH))
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('')
}

/** 取用户的邀请码，没有就生成一个；并发生成时以先写入的为准。 */
export async function ensureReferralCode(db: Database, userId: string): Promise<string> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const [existing] = await db
      .select({ code: referralCode.code })
      .from(referralCode)
      .where(eq(referralCode.userId, userId))
    if (existing) return existing.code
    // 用户主键与邀请码各自唯一：主键冲突说明另一请求已生成；邀请码碰撞则换一个重试
    await db.insert(referralCode).values({ userId, code: randomCode() }).onConflictDoNothing()
  }
  throw new Error('Could not allocate a referral code')
}

export interface ReferralStatus {
  code: string
  shareClaimed: boolean
  invited: number
}

/** 分享与邀请状态：邀请码、是否已领分享奖励、已计入的邀请人数。 */
export async function getReferralStatus(db: Database, userId: string): Promise<ReferralStatus> {
  const code = await ensureReferralCode(db, userId)
  const [account] = await db.select({ email: user.email }).from(user).where(eq(user.id, userId))
  const digest = account ? await emailDigest(account.email) : null
  const [claimed] = digest
    ? await db
        .select({ id: creditGrant.id })
        .from(creditGrant)
        .where(and(eq(creditGrant.source, 'share'), eq(creditGrant.sourceRef, digest)))
    : []
  const [invited] = await db
    .select({ n: count() })
    .from(referral)
    .where(eq(referral.inviterUserId, userId))
  return { code, shareClaimed: Boolean(claimed), invited: invited?.n ?? 0 }
}

export type ShareBonusResult =
  | { status: 'granted'; credits: number }
  | { status: 'already_claimed' | 'unverified' | 'blacklisted' }

/**
 * 分享奖励：每人终生一次，按规范化邮箱认人（删号重注册不能再领）。
 * 唯一性由积分批次的 (source, source_ref) 唯一约束保证，并发重复点击只发一次。
 */
export async function grantShareBonus(input: {
  db: Database
  userId: string
  rules: Pick<ReferralRules, 'shareCredits'>
}): Promise<ShareBonusResult> {
  const { db, userId, rules } = input
  return db.transaction(async (tx): Promise<ShareBonusResult> => {
    await lockOwner(tx, userId)
    const { account, personal } = await personalAccount(tx, userId)
    if (!account.emailVerified) return { status: 'unverified' }
    if (await bonusEmailBlacklisted(tx, account.email)) return { status: 'blacklisted' }
    const sourceRef = await emailDigest(account.email)
    await lockWorkspaceCredits(tx, personal.id)
    const [claimed] = await tx
      .select({ id: creditGrant.id })
      .from(creditGrant)
      .where(and(eq(creditGrant.source, 'share'), eq(creditGrant.sourceRef, sourceRef)))
    if (claimed) return { status: 'already_claimed' }
    try {
      await grant(
        db,
        { workspaceId: personal.id, source: 'share', sourceRef, amount: rules.shareCredits },
        tx,
      )
    } catch (error) {
      // 同一邮箱的另一个账号刚刚领过
      if (error instanceof CreditsError && error.code === 'SOURCE_ALREADY_GRANTED')
        return { status: 'already_claimed' }
      throw error
    }
    return { status: 'granted', credits: rules.shareCredits }
  })
}

export type ReferralClaimResult =
  | { status: 'granted'; credits: number }
  | {
      status:
        | 'invalid_code'
        | 'self'
        | 'not_new'
        | 'already_referred'
        | 'inviter_full'
        | 'unverified'
        | 'blacklisted'
    }

/**
 * 邀请归因：只认刚注册的新用户，自己邀请自己（同一用户、同一空间、同一邮箱）不算，
 * 每位被邀请人只归因一次（referral 表按用户与邮箱摘要唯一），每位邀请人最多计入 maxInvites 人。
 * 两个账号的 owner 锁按 ID 顺序取得：同一邀请人的并发归因排队计数，不会超出上限。
 * 邀请人已满时不归因，双方都不发奖励。
 */
export async function claimReferral(input: {
  db: Database
  userId: string
  code: string
  rules: ReferralRules
  now?: Date
}): Promise<ReferralClaimResult> {
  const { db, userId, rules } = input
  const code = input.code.trim().toLowerCase()
  if (!REFERRAL_CODE_PATTERN.test(code)) return { status: 'invalid_code' }
  const [owner] = await db
    .select({ userId: referralCode.userId })
    .from(referralCode)
    .where(eq(referralCode.code, code))
  if (!owner) return { status: 'invalid_code' }
  const inviterId = owner.userId
  if (inviterId === userId) return { status: 'self' }
  const now = input.now ?? new Date()
  return db.transaction(async (tx): Promise<ReferralClaimResult> => {
    for (const id of [userId, inviterId].sort()) await lockOwner(tx, id)
    const invitee = await personalAccount(tx, userId)
    if (now.getTime() - invitee.account.createdAt.getTime() > rules.signupWindowMs)
      return { status: 'not_new' }
    if (!invitee.account.emailVerified) return { status: 'unverified' }
    const inviter = await inviterAccount(tx, inviterId)
    if (!inviter) return { status: 'invalid_code' }
    if (inviter.personal.id === invitee.personal.id) return { status: 'self' }
    const digest = await emailDigest(invitee.account.email)
    if (digest === (await emailDigest(inviter.account.email))) return { status: 'self' }
    const [already] = await tx
      .select({ id: referral.id })
      .from(referral)
      .where(or(eq(referral.referredUserId, userId), eq(referral.referredEmailHash, digest)))
    if (already) return { status: 'already_referred' }
    if (await bonusEmailBlacklisted(tx, invitee.account.email)) return { status: 'blacklisted' }
    const [counted] = await tx
      .select({ n: count() })
      .from(referral)
      .where(eq(referral.inviterUserId, inviterId))
    if ((counted?.n ?? 0) >= rules.maxInvites) return { status: 'inviter_full' }
    const [created] = await tx
      .insert(referral)
      .values({ inviterUserId: inviterId, referredUserId: userId, referredEmailHash: digest })
      .onConflictDoNothing()
      .returning({ id: referral.id })
    if (!created) return { status: 'already_referred' }
    // 两个空间的积分锁按 ID 顺序先取，grant 内再取同一把锁是重入
    for (const id of [inviter.personal.id, invitee.personal.id].sort())
      await lockWorkspaceCredits(tx, id)
    await grant(
      db,
      {
        workspaceId: inviter.personal.id,
        source: 'referral',
        sourceRef: `inviter:${created.id}`,
        amount: rules.inviterCredits,
      },
      tx,
    )
    await grant(
      db,
      {
        workspaceId: invitee.personal.id,
        source: 'referral',
        sourceRef: `invitee:${digest}`,
        amount: rules.inviteeCredits,
      },
      tx,
    )
    return { status: 'granted', credits: rules.inviteeCredits }
  })
}

/** 邀请人须仍可用：被封、删号或个人空间不可用时，其邀请码视为无效。 */
async function inviterAccount(tx: Tx, inviterId: string) {
  try {
    return await personalAccount(tx, inviterId)
  } catch {
    return null
  }
}
