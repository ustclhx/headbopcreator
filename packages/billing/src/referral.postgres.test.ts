import {
  createDb,
  creditGrant,
  creditLedger,
  member,
  organization,
  referral,
  referralCode,
  user,
} from '@headbopcreator/db'
import { newId } from '@headbopcreator/shared'
import { and, eq, inArray, or } from 'drizzle-orm'
import { afterAll, afterEach, describe, expect, it } from 'vitest'
import {
  claimReferral,
  ensureReferralCode,
  getReferralStatus,
  grantShareBonus,
  type ReferralRules,
} from './referral.ts'

const url = process.env.BILLING_TEST_DATABASE_URL
if (!url) throw new Error('Missing isolated billing test database')
const db = createDb({ connectionString: url })
const ids: string[] = []
const HOUR = 60 * 60 * 1000
const rules: ReferralRules = {
  shareCredits: 3,
  inviterCredits: 5,
  inviteeCredits: 2,
  maxInvites: 10,
  signupWindowMs: HOUR,
}

async function account(options: { email?: string; createdAt?: Date } = {}) {
  const id = newId()
  ids.push(id)
  await db.insert(user).values({
    id,
    name: 'Referral',
    email: options.email ?? `${id}@example.test`,
    emailVerified: true,
    ...(options.createdAt ? { createdAt: options.createdAt } : {}),
  })
  await db
    .insert(organization)
    .values({ id, name: 'Referral workspace', slug: id, isPersonal: true })
  await db.insert(member).values({ id: newId(), organizationId: id, userId: id, role: 'owner' })
  return id
}

const share = (userId: string) => grantShareBonus({ db, userId, rules })
const claim = (userId: string, code: string) => claimReferral({ db, userId, code, rules })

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
  await db.delete(creditLedger).where(inArray(creditLedger.workspaceId, ids))
  await db.delete(creditGrant).where(inArray(creditGrant.workspaceId, ids))
  await db.delete(member).where(inArray(member.organizationId, ids))
  await db.delete(organization).where(inArray(organization.id, ids))
  await db.delete(user).where(inArray(user.id, ids))
  ids.length = 0
})
afterAll(() => db.$client.end())

describe('share bonus on PostgreSQL', () => {
  it('grants once under concurrent clicks and refuses repeats', async () => {
    const id = await account()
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
    const results = await Promise.all([share(first), share(second)])
    expect(results.map((r) => r.status).sort()).toEqual(['already_claimed', 'granted'])
  })
})

describe('referral attribution on PostgreSQL', () => {
  it('gives the inviter +5 and the new user +2 exactly once', async () => {
    const inviter = await account({ createdAt: new Date(Date.now() - 30 * 24 * HOUR) })
    const code = await ensureReferralCode(db, inviter)
    expect(await ensureReferralCode(db, inviter)).toBe(code)
    const invitee = await account()
    const results = await Promise.all([claim(invitee, code), claim(invitee, code)])
    expect(results.map((r) => r.status).sort()).toEqual(['already_referred', 'granted'])
    expect(await claim(invitee, code)).toEqual({ status: 'already_referred' })
    // 换另一个邀请人的链接也不能再领 +2
    const other = await account({ createdAt: new Date(Date.now() - 30 * 24 * HOUR) })
    expect(await claim(invitee, await ensureReferralCode(db, other))).toEqual({
      status: 'already_referred',
    })
    expect(await grants(inviter)).toEqual([{ source: 'referral', amount: 5 }])
    expect(await grants(invitee)).toEqual([{ source: 'referral', amount: 2 }])
    expect(await grants(other)).toEqual([])
    expect((await getReferralStatus(db, inviter)).invited).toBe(1)
  })

  it('rejects self-invites by user and by email alias', async () => {
    const local = newId().replaceAll('-', '')
    const inviter = await account({ email: `${local}@gmail.com` })
    const code = await ensureReferralCode(db, inviter)
    expect(await claim(inviter, code)).toEqual({ status: 'self' })
    const alias = await account({ email: `${local}+again@gmail.com` })
    expect(await claim(alias, code)).toEqual({ status: 'self' })
    expect(await grants(inviter)).toEqual([])
    expect(await grants(alias)).toEqual([])
  })

  it('does not attribute users who registered before the signup window', async () => {
    const inviter = await account()
    const code = await ensureReferralCode(db, inviter)
    const existing = await account({ createdAt: new Date(Date.now() - 2 * HOUR) })
    expect(await claim(existing, code)).toEqual({ status: 'not_new' })
    expect(await grants(inviter)).toEqual([])
    expect(await db.select().from(referral).where(eq(referral.referredUserId, existing))).toEqual(
      [],
    )
  })

  it('rejects unknown and malformed codes', async () => {
    const invitee = await account()
    expect(await claim(invitee, 'abcdefgh')).toEqual({ status: 'invalid_code' })
    expect(await claim(invitee, '../../x')).toEqual({ status: 'invalid_code' })
  })

  it('caps an inviter at 10 friends under concurrent sign-ups', async () => {
    const inviter = await account()
    const code = await ensureReferralCode(db, inviter)
    const invitees = await Promise.all(Array.from({ length: 14 }, () => account()))
    const results = await Promise.all(invitees.map((id) => claim(id, code)))
    expect(results.filter((r) => r.status === 'granted')).toHaveLength(10)
    expect(results.filter((r) => r.status === 'inviter_full')).toHaveLength(4)
    const inviterGrants = await grants(inviter)
    expect(inviterGrants).toHaveLength(10)
    expect(inviterGrants.reduce((sum, g) => sum + g.amount, 0)).toBe(50)
    const inviteeGrants = await db
      .select()
      .from(creditGrant)
      .where(and(eq(creditGrant.source, 'referral'), inArray(creditGrant.workspaceId, invitees)))
    expect(inviteeGrants).toHaveLength(10)
    expect((await getReferralStatus(db, inviter)).invited).toBe(10)
  })

  it('treats a deleted (banned) inviter as an invalid code', async () => {
    const inviter = await account()
    const code = await ensureReferralCode(db, inviter)
    await db.update(user).set({ banned: true }).where(eq(user.id, inviter))
    const invitee = await account()
    expect(await claim(invitee, code)).toEqual({ status: 'invalid_code' })
    expect(await grants(invitee)).toEqual([])
  })
})
