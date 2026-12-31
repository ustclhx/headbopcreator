import type { TemplateConfig } from '@headbopcreator/config'
import { CreditsError, grant, lockWorkspaceCredits } from '@headbopcreator/credits'
import { creditGrant, type Database, member, organization, setting, user } from '@headbopcreator/db'
import {
  AppError,
  isSignupEmailBlacklisted,
  normalizeSignupEmail,
  parseSignupBonusDomainBlacklist,
  SIGNUP_BONUS_DOMAIN_BLACKLIST_KEY,
} from '@headbopcreator/shared'
import { and, eq, isNull, sql } from 'drizzle-orm'

export { SIGNUP_BONUS_DOMAIN_BLACKLIST_KEY }

export type SignupBonusResult =
  | { status: 'granted'; credits: number }
  | { status: 'already_claimed' | 'unverified' | 'blacklisted' | 'disabled' }

// 增长名单与删号清理共用同一规范化规则，实现放在 shared，避免 auth 反向依赖 billing。
export { normalizeSignupEmail }

type Tx = Parameters<Parameters<Database['transaction']>[0]>[0]
/** 只读判断既在发放事务里用，也供页面直接查 */
type Reader = Pick<Tx, 'select'>

/** 与删号同一把账号锁、同一顺序：领取资格不会与删号并发交错。 */
export async function lockOwner(tx: Tx, userId: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`owner:${userId}`}, 0))`)
}

/** 读取账号与其个人空间；账号不存在、被封或个人空间不可用时抛错。调用方须已持有该账号的 lockOwner。 */
export async function personalAccount(tx: Tx, userId: string) {
  const [account] = await tx.select().from(user).where(eq(user.id, userId)).for('share')
  if (!account) throw new AppError('USER_NOT_FOUND', 'Account unavailable', { status: 404 })
  const [personal] = await tx
    .select({ id: organization.id })
    .from(organization)
    .innerJoin(member, eq(member.organizationId, organization.id))
    .where(
      and(
        eq(organization.id, userId),
        eq(organization.isPersonal, true),
        isNull(organization.deletedAt),
        eq(member.userId, userId),
        eq(member.role, 'owner'),
      ),
    )
  if (!personal)
    throw new AppError('PERSONAL_WORKSPACE_REQUIRED', 'Personal account unavailable', {
      status: 403,
    })
  if (account.banned)
    throw new AppError('ACCOUNT_UNAVAILABLE', 'Account unavailable', { status: 403 })
  return { account, personal }
}

/** 后台「注册赠送黑名单」里的域名：注册赠送、分享奖励与邀请奖励都不发。 */
export async function bonusEmailBlacklisted(tx: Reader, email: string) {
  const [persisted] = await tx
    .select({ value: setting.value })
    .from(setting)
    .where(eq(setting.key, SIGNUP_BONUS_DOMAIN_BLACKLIST_KEY))
  const domains = persisted ? parseSignupBonusDomainBlacklist(persisted.value) : []
  return isSignupEmailBlacklisted(email, domains)
}

/** 规范化邮箱的摘要：注册赠送、分享奖励与邀请按它认人，删号重注册与 Gmail 别名都算同一人。 */
export async function emailDigest(email: string) {
  return sha256Hex(normalizeSignupEmail(email))
}

async function sha256Hex(text: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

async function signupBonusClaimed(db: Reader, sourceRef: string) {
  const [claimed] = await db
    .select({ id: creditGrant.id })
    .from(creditGrant)
    .where(and(eq(creditGrant.source, 'signup'), eq(creditGrant.sourceRef, sourceRef)))
  return claimed !== undefined
}

/** 验证邮箱后能否领到注册赠送：只用于页面提示，不加锁；真正发放仍由 grantSignupBonus 判断。 */
export async function signupBonusPending(input: {
  db: Reader
  user: { email: string; emailVerified: boolean }
  config: Pick<TemplateConfig['billing'], 'signupBonusCredits'>
}): Promise<boolean> {
  const { db, user, config } = input
  if (config.signupBonusCredits <= 0 || user.emailVerified) return false
  if (await bonusEmailBlacklisted(db, user.email)) return false
  return !(await signupBonusClaimed(db, await emailDigest(user.email)))
}

/** No session/cookie email or verified flag is accepted. The database owns eligibility. */
export async function grantSignupBonus(input: {
  db: Database
  userId: string
  config: Pick<TemplateConfig['billing'], 'signupBonusCredits'>
}): Promise<SignupBonusResult> {
  const { db, userId, config } = input
  if (config.signupBonusCredits <= 0) return { status: 'disabled' }
  return db.transaction(async (tx): Promise<SignupBonusResult> => {
    // Same owner lock/order as account deletion: eligibility cannot race deletion.
    await lockOwner(tx, userId)
    const { account, personal } = await personalAccount(tx, userId)
    if (!account.emailVerified) return { status: 'unverified' }
    if (await bonusEmailBlacklisted(tx, account.email)) return { status: 'blacklisted' }
    const sourceRef = await emailDigest(account.email)
    await lockWorkspaceCredits(tx, personal.id)
    if (await signupBonusClaimed(tx, sourceRef)) return { status: 'already_claimed' }
    try {
      await grant(
        db,
        {
          workspaceId: personal.id,
          source: 'signup',
          sourceRef,
          amount: config.signupBonusCredits,
          paymentId: null,
          expiresAt: null,
        },
        tx,
      )
    } catch (error) {
      // The global key may have been concurrently claimed by another workspace.
      if (error instanceof CreditsError && error.code === 'SOURCE_ALREADY_GRANTED') {
        return { status: 'already_claimed' }
      }
      throw error
    }
    return { status: 'granted', credits: config.signupBonusCredits }
  })
}
