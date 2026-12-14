import {
  account as authAccount,
  createDb,
  creditGrant,
  creditLedger,
  member,
  organization,
  referral,
  referralCode,
  shareBonus,
  signupIdentity,
  user,
} from '@headbopcreator/db'
import { newId } from '@headbopcreator/shared'
import { and, eq, inArray, or } from 'drizzle-orm'
import { afterAll, afterEach, describe, expect, it } from 'vitest'
import {
  ensureReferralCode,
  getInviteBonus,
  getReferralStatus,
  googleIdentityHash,
  grantShareBonus,
  type ReferralRules,
  recordSignup,
  settlePendingReferral,
} from './referral.ts'

const url = process.env.BILLING_TEST_DATABASE_URL
if (!url) throw new Error('Missing isolated billing test database')
const db = createDb({ connectionString: url })
const ids: string[] = []
const identities: string[] = []
const rules: ReferralRules = {
  shareCredits: 3,
  inviterCredits: 5,
  inviteeCredits: 2,
  maxInvites: 10,
}

/**
 * 建一个带 Google 登录方式的账号；googleId 相同表示同一个 Google 身份（删号后重建）。
 * google: false 建只用邮箱验证码登录的账号（没有 Google 登录方式）。
 */
async function account(
  options: { email?: string; googleId?: string; google?: boolean; verified?: boolean } = {},
) {
  const id = newId()
  ids.push(id)
  const googleId = options.googleId ?? newId()
  identities.push(await googleIdentityHash(googleId))
  await db.insert(user).values({
    id,
    name: 'Referral',
    email: options.email ?? `${id}@example.test`,
    emailVerified: options.verified ?? true,
  })
  await db
    .insert(organization)
    .values({ id, name: 'Referral workspace', slug: id, isPersonal: true })
  await db.insert(member).values({ id: newId(), organizationId: id, userId: id, role: 'owner' })
  if (options.google !== false)
    await db
      .insert(authAccount)
      .values({ id: newId(), accountId: googleId, providerId: 'google', userId: id })
  return { id, googleId }
}

/** Google 回调首次建出用户：认证层的 user.create.after 调用 recordSignup */
async function signUp(
  options: { email?: string; googleId?: string; code?: string | null; verified?: boolean } = {},
) {
  const created = await account(options)
  const result = await recordSignup({
    db,
    userId: created.id,
    inviteCode: options.code ?? null,
    rules,
  })
  return { ...created, result }
}

/** 与 packages/auth/src/deletion.ts 对本功能有影响的写入相同：删 Google 登录方式与邀请码、匿名化并封禁用户行 */
async function deleteAccount(id: string) {
  await db.delete(authAccount).where(eq(authAccount.userId, id))
  await db.delete(referralCode).where(eq(referralCode.userId, id))
  await db
    .update(user)
    .set({ email: `deleted+${id}@invalid`, emailVerified: false, banned: true })
    .where(eq(user.id, id))
  await db.update(organization).set({ deletedAt: new Date() }).where(eq(organization.id, id))
}

const share = (userId: string) => grantShareBonus({ db, userId, rules })

/** 本站验邮成功：标记已验证后走 onEmailVerified 里的结算 */
async function verifyEmail(userId: string, settleRules: ReferralRules = rules) {
  await db.update(user).set({ emailVerified: true }).where(eq(user.id, userId))
  return settlePendingReferral({ db, userId, rules: settleRules })
}

async function pendingOf(identity: string) {
  const [row] = await db
    .select({
      invitee: signupIdentity.pendingInviteeUserId,
      inviter: signupIdentity.pendingInviterUserId,
    })
    .from(signupIdentity)
    .where(eq(signupIdentity.identityHash, identity))
  return row
}

async function grants(workspaceId: string) {
  return db
    .select({ source: creditGrant.source, amount: creditGrant.amount })
    .from(creditGrant)
    .where(eq(creditGrant.workspaceId, workspaceId))
}

afterEach(async () => {
  if (!ids.length) return
  await db
    .delete(referral)
    .where(or(inArray(referral.inviterUserId, ids), inArray(referral.referredUserId, ids)))
  await db.delete(referralCode).where(inArray(referralCode.userId, ids))
  await db.delete(shareBonus).where(inArray(shareBonus.userId, ids))
  await db.delete(signupIdentity).where(inArray(signupIdentity.identityHash, identities))
  await db.delete(creditLedger).where(inArray(creditLedger.workspaceId, ids))
  await db.delete(creditGrant).where(inArray(creditGrant.workspaceId, ids))
  await db.delete(authAccount).where(inArray(authAccount.userId, ids))
  await db.delete(member).where(inArray(member.organizationId, ids))
  await db.delete(organization).where(inArray(organization.id, ids))
  await db.delete(user).where(inArray(user.id, ids))
  ids.length = 0
  identities.length = 0
})
afterAll(() => db.$client.end())

describe('share bonus on PostgreSQL', () => {
  it('grants once under concurrent clicks and refuses repeats', async () => {
    const { id } = await account()
    const results = await Promise.all([share(id), share(id), share(id)])
    expect(results.map((r) => r.status).sort()).toEqual([
      'already_claimed',
      'already_claimed',
      'granted',
    ])
    expect(await share(id)).toEqual({ status: 'already_claimed' })
    expect(await grants(id)).toEqual([{ source: 'share', amount: 3 }])
    expect(
      await db.select().from(creditLedger).where(eq(creditLedger.workspaceId, id)),
    ).toHaveLength(1)
    expect((await getReferralStatus(db, id)).shareClaimed).toBe(true)
  })

  it('counts a re-registered Gmail alias as the same person', async () => {
    const local = newId().replaceAll('-', '')
    const first = await account({ email: `${local}@gmail.com` })
    const second = await account({ email: `${local.slice(0, 4)}.${local.slice(4)}@googlemail.com` })
    const results = await Promise.all([share(first.id), share(second.id)])
    expect(results.map((r) => r.status).sort()).toEqual(['already_claimed', 'granted'])
  })

  it('does not pay again after the same Google identity deletes and recreates with a new email', async () => {
    const first = await account()
    expect((await share(first.id)).status).toBe('granted')
    await deleteAccount(first.id)
    const again = await account({ googleId: first.googleId })
    expect(await share(again.id)).toEqual({ status: 'already_claimed' })
    expect((await getReferralStatus(db, again.id)).shareClaimed).toBe(true)
    expect(await grants(again.id)).toEqual([])
  })

  it('rejects a duplicate share record at the database level', async () => {
    const { id } = await account()
    expect((await share(id)).status).toBe('granted')
    const [row] = await db.select().from(shareBonus).where(eq(shareBonus.userId, id))
    await expect(
      db.insert(shareBonus).values({
        userId: id,
        identityHash: row?.identityHash ?? '',
        emailHash: 'other',
      }),
    ).rejects.toThrow()
  })
})

describe('referral attribution on PostgreSQL', () => {
  it('gives the inviter +5 and the new user +2 exactly once, at first creation', async () => {
    const inviter = await signUp()
    const code = await ensureReferralCode(db, inviter.id)
    const invitee = await signUp({ code })
    expect(invitee.result).toEqual({ status: 'granted', credits: 2 })
    expect(await grants(inviter.id)).toEqual([{ source: 'referral', amount: 5 }])
    expect(await grants(invitee.id)).toEqual([{ source: 'referral', amount: 2 }])
    expect(await getInviteBonus(db, invitee.id, rules)).toBe(2)
    expect(await getReferralStatus(db, inviter.id)).toMatchObject({ invited: 1, eligible: true })
    // 注册时已验证（Gmail 等）的走原路径，不留待结算记录；之后的验邮回调什么都不做
    expect(await pendingOf(await googleIdentityHash(invitee.googleId))).toEqual({
      invitee: null,
      inviter: null,
    })
    expect(await settlePendingReferral({ db, userId: invitee.id, rules })).toEqual({
      status: 'none',
    })
    expect(await grants(inviter.id)).toEqual([{ source: 'referral', amount: 5 }])
  })

  it('holds the attribution while the invitee email is unverified and settles once after verification', async () => {
    const inviter = await signUp()
    const code = await ensureReferralCode(db, inviter.id)
    const invitee = await signUp({ code, verified: false })
    expect(invitee.result).toEqual({ status: 'unverified' })
    const identity = await googleIdentityHash(invitee.googleId)
    expect(await pendingOf(identity)).toEqual({ invitee: invitee.id, inviter: inviter.id })
    // 验邮前双方都不发；回调提前到来也只是继续等
    expect(await settlePendingReferral({ db, userId: invitee.id, rules })).toEqual({
      status: 'unverified',
    })
    expect(await grants(inviter.id)).toEqual([])
    expect(await grants(invitee.id)).toEqual([])
    expect((await getReferralStatus(db, inviter.id)).invited).toBe(0)

    // 验邮后双方各发一次；并发与重放的回调不重复发
    await db.update(user).set({ emailVerified: true }).where(eq(user.id, invitee.id))
    const results = await Promise.all([
      settlePendingReferral({ db, userId: invitee.id, rules }),
      settlePendingReferral({ db, userId: invitee.id, rules }),
    ])
    expect(results.map((r) => r.status).sort()).toEqual(['granted', 'none'])
    expect(await verifyEmail(invitee.id)).toEqual({ status: 'none' })
    expect(await grants(inviter.id)).toEqual([{ source: 'referral', amount: 5 }])
    expect(await grants(invitee.id)).toEqual([{ source: 'referral', amount: 2 }])
    expect((await getReferralStatus(db, inviter.id)).invited).toBe(1)
    expect(await pendingOf(identity)).toEqual({ invitee: null, inviter: null })
  })

  it('pays nothing after verification when the inviter is already at the cap', async () => {
    const capped = { ...rules, maxInvites: 1 }
    const inviter = await signUp()
    const code = await ensureReferralCode(db, inviter.id)
    const waiting = await signUp({ code, verified: false })
    const first = await account()
    expect(await recordSignup({ db, userId: first.id, inviteCode: code, rules: capped })).toEqual({
      status: 'granted',
      credits: 2,
    })
    expect(await verifyEmail(waiting.id, capped)).toEqual({ status: 'inviter_full' })
    expect(await grants(waiting.id)).toEqual([])
    expect(await grants(inviter.id)).toEqual([{ source: 'referral', amount: 5 }])
    // 确定不发后清掉记录，之后的回调不再尝试
    expect(await pendingOf(await googleIdentityHash(waiting.googleId))).toEqual({
      invitee: null,
      inviter: null,
    })
  })

  it('gives nothing to an email-code-only account, for sharing or as an invitee', async () => {
    const inviter = await signUp()
    const code = await ensureReferralCode(db, inviter.id)
    const emailOnly = await account({ google: false })
    // 页面据此说明领不到：仍有邀请码，但不可领奖
    expect(await getReferralStatus(db, emailOnly.id)).toMatchObject({
      shareClaimed: false,
      invited: 0,
      eligible: false,
    })
    expect(await share(emailOnly.id)).toEqual({ status: 'ineligible' })
    expect(await recordSignup({ db, userId: emailOnly.id, inviteCode: code, rules })).toEqual({
      status: 'no_identity',
    })
    expect(await grants(emailOnly.id)).toEqual([])
    expect(await grants(inviter.id)).toEqual([])
    expect((await getReferralStatus(db, inviter.id)).invited).toBe(0)
  })

  it('does not reward an existing account signing in again with an invite code', async () => {
    const inviter = await signUp()
    const code = await ensureReferralCode(db, inviter.id)
    // 二十分钟前无邀请码注册的账号
    const existing = await signUp()
    expect(existing.result).toEqual({ status: 'no_code' })
    // 再次登录不经过用户创建；即使认证层误把它当成创建再调一次，身份已登记也不归因
    expect(await recordSignup({ db, userId: existing.id, inviteCode: code, rules })).toEqual({
      status: 'not_new',
    })
    expect(await grants(inviter.id)).toEqual([])
    expect(await grants(existing.id)).toEqual([])
    expect(await getInviteBonus(db, existing.id, rules)).toBeNull()
  })

  it('does not reward a Google identity that signed up without a code, deleted and recreated', async () => {
    const inviter = await signUp()
    const code = await ensureReferralCode(db, inviter.id)
    const first = await signUp()
    await deleteAccount(first.id)
    const again = await signUp({ googleId: first.googleId, email: `${newId()}@example.test`, code })
    expect(again.result).toEqual({ status: 'not_new' })
    expect(await grants(inviter.id)).toEqual([])
    expect(await grants(again.id)).toEqual([])
  })

  it('rejects self-invites by user and by email alias', async () => {
    const local = newId().replaceAll('-', '')
    const inviter = await signUp({ email: `${local}@gmail.com` })
    const code = await ensureReferralCode(db, inviter.id)
    const alias = await signUp({ email: `${local}+again@gmail.com`, code })
    expect(alias.result).toEqual({ status: 'self' })
    expect(await grants(inviter.id)).toEqual([])
    expect(await grants(alias.id)).toEqual([])
  })

  it('rejects unknown and malformed codes', async () => {
    expect((await signUp({ code: 'abcdefgh' })).result).toEqual({ status: 'invalid_code' })
    expect((await signUp({ code: '../../x' })).result).toEqual({ status: 'invalid_code' })
  })

  it('caps an inviter at 10 friends under concurrent sign-ups', async () => {
    const inviter = await signUp()
    const code = await ensureReferralCode(db, inviter.id)
    const invitees = await Promise.all(Array.from({ length: 14 }, () => signUp({ code })))
    const results = invitees.map((i) => i.result)
    expect(results.filter((r) => r.status === 'granted')).toHaveLength(10)
    expect(results.filter((r) => r.status === 'inviter_full')).toHaveLength(4)
    const inviterGrants = await grants(inviter.id)
    expect(inviterGrants.reduce((sum, g) => sum + g.amount, 0)).toBe(50)
    const inviteeGrants = await db
      .select()
      .from(creditGrant)
      .where(
        and(
          eq(creditGrant.source, 'referral'),
          inArray(
            creditGrant.workspaceId,
            invitees.map((i) => i.id),
          ),
        ),
      )
    expect(inviteeGrants).toHaveLength(10)
    expect((await getReferralStatus(db, inviter.id)).invited).toBe(10)
  })

  it('keeps the 10-friend cap after the inviter deletes and recreates the same Google identity', async () => {
    const inviter = await signUp()
    const code = await ensureReferralCode(db, inviter.id)
    for (let i = 0; i < 10; i++) expect((await signUp({ code })).result.status).toBe('granted')
    await deleteAccount(inviter.id)
    // 删号后旧邀请码失效
    expect((await signUp({ code })).result).toEqual({ status: 'invalid_code' })
    const reborn = await account({ googleId: inviter.googleId })
    const newCode = await ensureReferralCode(db, reborn.id)
    expect((await getReferralStatus(db, reborn.id)).invited).toBe(10)
    expect((await signUp({ code: newCode })).result).toEqual({ status: 'inviter_full' })
    expect(await grants(reborn.id)).toEqual([])
  })

  it('treats a deleted (banned) inviter as an invalid code', async () => {
    const inviter = await signUp()
    const code = await ensureReferralCode(db, inviter.id)
    await db.update(user).set({ banned: true }).where(eq(user.id, inviter.id))
    const invitee = await signUp({ code })
    expect(invitee.result).toEqual({ status: 'invalid_code' })
    expect(await grants(invitee.id)).toEqual([])
  })

  it('rejects a duplicate attribution at the database level', async () => {
    const inviter = await signUp()
    const code = await ensureReferralCode(db, inviter.id)
    const invitee = await signUp({ code })
    const [row] = await db.select().from(referral).where(eq(referral.referredUserId, invitee.id))
    const other = await account()
    // 同一被邀请身份换用户与邮箱再写一行：唯一约束拒绝
    await expect(
      db.insert(referral).values({
        inviterUserId: inviter.id,
        referredUserId: other.id,
        referredEmailHash: 'other-email',
        referredIdentityHash: row?.referredIdentityHash ?? '',
        inviterIdentityHash: row?.inviterIdentityHash ?? '',
      }),
    ).rejects.toThrow()
    // 同一规范化邮箱：唯一约束拒绝
    await expect(
      db.insert(referral).values({
        inviterUserId: inviter.id,
        referredUserId: other.id,
        referredEmailHash: row?.referredEmailHash ?? '',
      }),
    ).rejects.toThrow()
  })

  it('attributes one normalized email once across inviters under concurrency', async () => {
    const a = await signUp()
    const b = await signUp()
    const [codeA, codeB] = await Promise.all([
      ensureReferralCode(db, a.id),
      ensureReferralCode(db, b.id),
    ])
    const local = newId().replaceAll('-', '')
    const results = await Promise.all([
      signUp({ email: `${local}@gmail.com`, code: codeA }),
      signUp({ email: `${local.slice(0, 3)}.${local.slice(3)}+x@googlemail.com`, code: codeB }),
    ])
    expect(results.map((r) => r.result.status).sort()).toEqual(['already_referred', 'granted'])
    const paid = [...(await grants(a.id)), ...(await grants(b.id))]
    expect(paid).toEqual([{ source: 'referral', amount: 5 }])
  })

  it('rolls back the attribution and both grants when the second grant fails, keeping the identity', async () => {
    const inviter = await signUp()
    const code = await ensureReferralCode(db, inviter.id)
    const invitee = await account()
    const identity = await googleIdentityHash(invitee.googleId)
    // 被邀请人的 +2 批次已被占用：第二笔发分失败
    await db.insert(creditGrant).values({
      workspaceId: inviter.id,
      source: 'referral',
      sourceRef: `invitee:${identity}`,
      amount: 1,
      remaining: 1,
    })
    expect(await recordSignup({ db, userId: invitee.id, inviteCode: code, rules })).toEqual({
      status: 'failed',
    })
    expect(await db.select().from(referral).where(eq(referral.referredUserId, invitee.id))).toEqual(
      [],
    )
    expect(await grants(inviter.id)).toEqual([{ source: 'referral', amount: 1 }])
    expect(await grants(invitee.id)).toEqual([])
    // 身份登记照样提交：之后再来不算新用户
    expect(
      await db.select().from(signupIdentity).where(eq(signupIdentity.identityHash, identity)),
    ).toHaveLength(1)
  })
})
