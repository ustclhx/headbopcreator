import { CreditsError, grant, lockWorkspaceCredits } from '@headbopcreator/credits'
import {
  account as authAccount,
  type Database,
  referral,
  referralCode,
  shareBonus,
  signupIdentity,
  user,
} from '@headbopcreator/db'
import { log } from '@headbopcreator/shared/log'
import { and, count, eq, gt, or, sql } from 'drizzle-orm'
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
}

type Tx = Parameters<Parameters<Database['transaction']>[0]>[0]

const CODE_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789'
const CODE_LENGTH = 8
export const REFERRAL_CODE_PATTERN = /^[a-hjkmnp-z2-9]{8}$/

function randomCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH))
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('')
}

/**
 * Google 身份摘要：`sha256('google:' + Google 账号标识)`。删号会删掉 account 行，
 * 摘要留在 signup_identity、share_bonus 与 referral 里认人。迁移 0037 用同一公式回填。
 */
export async function googleIdentityHash(googleAccountId: string) {
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`google:${googleAccountId}`),
  )
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** 用户当前绑定的 Google 身份摘要；没有 Google 登录方式时为 null（不参与分享与邀请奖励）。 */
async function identityOf(tx: Tx | Database, userId: string) {
  const [row] = await tx
    .select({ accountId: authAccount.accountId })
    .from(authAccount)
    .where(and(eq(authAccount.userId, userId), eq(authAccount.providerId, 'google')))
    .limit(1)
  return row ? googleIdentityHash(row.accountId) : null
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
  /** 账号绑定了 Google 身份才能领分享与邀请奖励（防刷）；只用邮箱验证码登录的账号为 false */
  eligible: boolean
}

/** 分享与邀请状态：邀请码、是否已领分享奖励、已计入的邀请人数（按 Google 身份累计，删号重建不清零）、能否领奖。 */
export async function getReferralStatus(db: Database, userId: string): Promise<ReferralStatus> {
  const code = await ensureReferralCode(db, userId)
  const [account] = await db.select({ email: user.email }).from(user).where(eq(user.id, userId))
  const identity = await identityOf(db, userId)
  const digest = account ? await emailDigest(account.email) : null
  const [claimed] = await db
    .select({ id: shareBonus.id })
    .from(shareBonus)
    .where(
      or(
        identity ? eq(shareBonus.identityHash, identity) : sql`false`,
        digest ? eq(shareBonus.emailHash, digest) : sql`false`,
      ),
    )
    .limit(1)
  const [invited] = await db
    .select({ n: count() })
    .from(referral)
    .where(
      identity ? eq(referral.inviterIdentityHash, identity) : eq(referral.inviterUserId, userId),
    )
  return {
    code,
    shareClaimed: Boolean(claimed),
    invited: invited?.n ?? 0,
    eligible: Boolean(identity),
  }
}

export type ShareBonusResult =
  | { status: 'granted'; credits: number; bonusId: string }
  | { status: 'already_claimed' | 'unverified' | 'blacklisted' | 'ineligible' }

/**
 * 分享奖励：每个 Google 身份、每个规范化邮箱终生一次（删号重建、Gmail 别名都算同一人）。
 * share_bonus 的两列各自唯一，与积分在同一事务写入：并发连点或两个别名账号同时点只发一次。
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
    const identityHash = await identityOf(tx, userId)
    if (!identityHash) return { status: 'ineligible' }
    const emailHash = await emailDigest(account.email)
    const [claimed] = await tx
      .select({ id: shareBonus.id })
      .from(shareBonus)
      .where(or(eq(shareBonus.identityHash, identityHash), eq(shareBonus.emailHash, emailHash)))
      .limit(1)
    if (claimed) return { status: 'already_claimed' }
    // 两个唯一键任一冲突都不写：另一个同身份或同邮箱的请求刚领过
    const [created] = await tx
      .insert(shareBonus)
      .values({ userId, identityHash, emailHash })
      .onConflictDoNothing()
      .returning({ id: shareBonus.id })
    if (!created) return { status: 'already_claimed' }
    await lockWorkspaceCredits(tx, personal.id)
    try {
      await grant(
        db,
        {
          workspaceId: personal.id,
          source: 'share',
          sourceRef: created.id,
          amount: rules.shareCredits,
        },
        tx,
      )
    } catch (error) {
      if (error instanceof CreditsError && error.code === 'SOURCE_ALREADY_GRANTED')
        return { status: 'already_claimed' }
      throw error
    }
    return { status: 'granted', credits: rules.shareCredits, bonusId: created.id }
  })
}

export type SignupReferralResult =
  | { status: 'granted'; credits: number }
  | {
      status:
        | 'no_identity'
        | 'not_new'
        | 'no_code'
        | 'invalid_code'
        | 'self'
        | 'already_referred'
        | 'inviter_full'
        | 'unverified'
        | 'blacklisted'
        | 'failed'
    }

/**
 * 首次实际创建用户后调用（认证层的 user.create.after，只在 Google 回调真正建出用户时触发；
 * 已有账号再次登录不会经过这里）。先登记 Google 身份：身份已登记过（删号后同一 Google 身份重建）
 * 就不是新用户，不归因。新身份且注册时带着邀请码，才在同一事务的保存点里归因并给双方发分：
 * - 自己邀请自己（同一用户、同一空间、同一 Google 身份、同一规范化邮箱）不算；
 * - 被邀请人按身份、邮箱与用户各自唯一，只归因一次；
 * - 邀请人名额按其 Google 身份计数并串行，删号重建后不重置，满额时双方都不发；
 * 归因或发分出错只回滚保存点（归因与两笔积分一起撤销），身份登记照样提交。
 * 被邀请人邮箱按 Google 归属规则暂未验证时不发，把归因记在这条身份登记上，验邮后由 settlePendingReferral 结算。
 */
export async function recordSignup(input: {
  db: Database
  userId: string
  /** 注册时随 Google 登录带来的邀请码；未经校验 */
  inviteCode: string | null
  rules: ReferralRules
}): Promise<SignupReferralResult> {
  const { db, userId, rules } = input
  const code = input.inviteCode?.trim().toLowerCase() ?? ''
  const [owner] = REFERRAL_CODE_PATTERN.test(code)
    ? await db
        .select({ userId: referralCode.userId })
        .from(referralCode)
        .where(eq(referralCode.code, code))
    : []
  const inviterId = owner?.userId ?? null
  return db.transaction(async (tx): Promise<SignupReferralResult> => {
    const ids = inviterId && inviterId !== userId ? [userId, inviterId] : [userId]
    for (const id of ids.sort()) await lockOwner(tx, id)
    const identity = await identityOf(tx, userId)
    if (!identity) return { status: 'no_identity' }
    const [first] = await tx
      .insert(signupIdentity)
      .values({ identityHash: identity })
      .onConflictDoNothing()
      .returning({ identityHash: signupIdentity.identityHash })
    if (!first) return { status: 'not_new' }
    if (!code) return { status: 'no_code' }
    if (!inviterId) return { status: 'invalid_code' }
    if (inviterId === userId) return { status: 'self' }
    const invitee = await usableAccount(tx, userId)
    if (!invitee) return { status: 'failed' }
    if (!invitee.account.emailVerified) {
      // 邮箱按 Google 归属规则暂未验证：记下这次归因，本站验邮成功后由 settlePendingReferral 结算
      await tx
        .update(signupIdentity)
        .set({ pendingInviteeUserId: userId, pendingInviterUserId: inviterId })
        .where(eq(signupIdentity.identityHash, identity))
      return { status: 'unverified' }
    }
    return settleReferral(tx, { db, userId, inviterId, identity, invitee, rules })
  })
}

/**
 * 待验邮的邀请归因结算：本站验邮成功的回调里调用（apps/web/src/server/auth.ts 的 onEmailVerified）。
 * 只认注册时记下的那条（首次 Google 身份、受邀者、邀请人），校验与发分和注册时同一套：
 * 名额按邀请人 Google 身份计数、被邀请人按用户/身份/邮箱只归因一次、积分来源唯一，重放不会重复发。
 * 结算出结果（发了或确定不发）就清空记录；只有发分出错（failed）才留着，下次验邮回调可再试。
 */
export async function settlePendingReferral(input: {
  db: Database
  userId: string
  rules: ReferralRules
}): Promise<SignupReferralResult | { status: 'none' }> {
  const { db, userId, rules } = input
  const [pending] = await db
    .select({ inviterId: signupIdentity.pendingInviterUserId })
    .from(signupIdentity)
    .where(eq(signupIdentity.pendingInviteeUserId, userId))
    .limit(1)
  const inviterId = pending?.inviterId
  if (!inviterId) return { status: 'none' }
  return db.transaction(async (tx): Promise<SignupReferralResult | { status: 'none' }> => {
    for (const id of [userId, inviterId].sort()) await lockOwner(tx, id)
    // 锁住后再读一次：并发或重放的回调只有一个能拿到这条记录
    const [row] = await tx
      .select({ identity: signupIdentity.identityHash })
      .from(signupIdentity)
      .where(
        and(
          eq(signupIdentity.pendingInviteeUserId, userId),
          eq(signupIdentity.pendingInviterUserId, inviterId),
        ),
      )
      .for('update')
      .limit(1)
    if (!row) return { status: 'none' }
    const invitee = await usableAccount(tx, userId)
    // 受邀者仍须绑定着注册时的那个 Google 身份，且邮箱已验证
    const identity = invitee ? await identityOf(tx, userId) : null
    const result: SignupReferralResult = !invitee
      ? { status: 'failed' }
      : identity !== row.identity
        ? { status: 'no_identity' }
        : !invitee.account.emailVerified
          ? { status: 'unverified' }
          : await settleReferral(tx, { db, userId, inviterId, identity, invitee, rules })
    if (result.status === 'unverified' || (result.status === 'failed' && invitee)) return result
    await tx
      .update(signupIdentity)
      .set({ pendingInviteeUserId: null, pendingInviterUserId: null })
      .where(eq(signupIdentity.identityHash, row.identity))
    return result
  })
}

/**
 * 归因并给双方发分（调用方已按用户 ID 顺序锁住双方、确认受邀者邮箱已验证）：
 * 注册时邮箱已验证的走 recordSignup，待验邮的走 settlePendingReferral。
 */
async function settleReferral(
  tx: Tx,
  input: {
    db: Database
    userId: string
    inviterId: string
    identity: string
    invitee: NonNullable<Awaited<ReturnType<typeof usableAccount>>>
    rules: ReferralRules
  },
): Promise<SignupReferralResult> {
  const { db, userId, inviterId, identity, invitee, rules } = input
  const inviter = await usableAccount(tx, inviterId)
  const inviterIdentity = inviter ? await identityOf(tx, inviterId) : null
  if (!inviter || !inviterIdentity) return { status: 'invalid_code' }
  if (inviter.personal.id === invitee.personal.id || inviterIdentity === identity)
    return { status: 'self' }
  const digest = await emailDigest(invitee.account.email)
  if (digest === (await emailDigest(inviter.account.email))) return { status: 'self' }
  if (await bonusEmailBlacklisted(tx, invitee.account.email)) return { status: 'blacklisted' }
  // 同一邀请人（按 Google 身份）的归因排队：计数与写入之间不会插进别的归因
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`referral-inviter:${inviterIdentity}`}, 0))`,
  )
  const [already] = await tx
    .select({ id: referral.id })
    .from(referral)
    .where(
      or(
        eq(referral.referredUserId, userId),
        eq(referral.referredIdentityHash, identity),
        eq(referral.referredEmailHash, digest),
      ),
    )
    .limit(1)
  if (already) return { status: 'already_referred' }
  const [counted] = await tx
    .select({ n: count() })
    .from(referral)
    .where(eq(referral.inviterIdentityHash, inviterIdentity))
  if ((counted?.n ?? 0) >= rules.maxInvites) return { status: 'inviter_full' }
  try {
    return await tx.transaction(async (sp): Promise<SignupReferralResult> => {
      // 被邀请人的用户、身份、邮箱三个唯一键兜底：跨邀请人并发同一邮箱时，后到的在这里冲突
      const [created] = await sp
        .insert(referral)
        .values({
          inviterUserId: inviterId,
          referredUserId: userId,
          referredEmailHash: digest,
          inviterIdentityHash: inviterIdentity,
          referredIdentityHash: identity,
        })
        .onConflictDoNothing()
        .returning({ id: referral.id })
      if (!created) return { status: 'already_referred' }
      // 两个空间的积分锁按 ID 顺序先取，grant 内再取同一把锁是重入
      for (const id of [inviter.personal.id, invitee.personal.id].sort())
        await lockWorkspaceCredits(sp, id)
      await grant(
        db,
        {
          workspaceId: inviter.personal.id,
          source: 'referral',
          sourceRef: `inviter:${created.id}`,
          amount: rules.inviterCredits,
        },
        sp,
      )
      await grant(
        db,
        {
          workspaceId: invitee.personal.id,
          source: 'referral',
          sourceRef: `invitee:${identity}`,
          amount: rules.inviteeCredits,
        },
        sp,
      )
      return { status: 'granted', credits: rules.inviteeCredits }
    })
  } catch (error) {
    log.warn('referral.grant_failed', { error })
    return { status: 'failed' }
  }
}

/** 被邀请人刚到账的邀请奖励（注册回跳后给页面提示用）：十分钟内归因的才算；没有时为 null。 */
export async function getInviteBonus(
  db: Database,
  userId: string,
  rules: Pick<ReferralRules, 'inviteeCredits'>,
): Promise<number | null> {
  const [row] = await db
    .select({ id: referral.id })
    .from(referral)
    .where(
      and(
        eq(referral.referredUserId, userId),
        gt(referral.createdAt, sql`now() - interval '10 minutes'`),
      ),
    )
    .limit(1)
  return row ? rules.inviteeCredits : null
}

/** 账号须仍可用：被封、删号或个人空间不可用时为 null（邀请人的邀请码随之视为无效）。 */
async function usableAccount(tx: Tx, userId: string) {
  try {
    return await personalAccount(tx, userId)
  } catch {
    return null
  }
}
