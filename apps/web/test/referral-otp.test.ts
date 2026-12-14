import type { AuthEmail } from '@headbopcreator/auth'
import {
  ensureReferralCode,
  getReferralStatus,
  googleIdentityHash,
  grantSignupBonus,
  recordSignup,
  settlePendingReferral,
} from '@headbopcreator/billing'
import {
  account as authAccount,
  creditGrant,
  creditLedger,
  member,
  organization,
  referral,
  referralCode,
  signupIdentity,
  user,
} from '@headbopcreator/db'
import { newId } from '@headbopcreator/shared'
import { eq, inArray, or } from 'drizzle-orm'
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import { REFERRAL_RULES } from '../src/features/referral/rules.ts'
import { createWebAuth } from '../src/server/auth.ts'
import { templateConfig } from '../src/server/template-config.ts'
import { createAdminTestDb } from './admin-test-resources.ts'

// 受邀的非 Gmail Google 新用户注册时邮箱按 0.24.0 规则未验证，邀请归因待定。之后若改用同一邮箱的
// 验证码登录完成验证，Better Auth 会先删掉验证前挂上的全部登录方式（含这个 Google 身份）再标记已验证
// （better-auth db/revoke-unproven-account-access）：账号变成只用邮箱登录，按奖励规则双方都不发。
// 页面兜底结算（个人页读奖励状态）据此丢弃待定记录，之后怎么领注册赠分、再结算都不会发邀请积分。

const APP_URL = 'http://localhost:3000'
const EMAIL_DOMAIN = `${newId()}.referral-otp-test.example`
const ids: string[] = []
const identities: string[] = []
const db = createAdminTestDb()

/** 建账号与个人空间；google 为 Google 账号标识（不传则没有 Google 登录方式） */
async function account(options: { email: string; verified: boolean; googleId?: string }) {
  const id = newId()
  ids.push(id)
  await db
    .insert(user)
    .values({ id, name: 'Referral', email: options.email, emailVerified: options.verified })
  await db
    .insert(organization)
    .values({ id, name: 'Referral workspace', slug: id, isPersonal: true })
  await db.insert(member).values({ id: newId(), organizationId: id, userId: id, role: 'owner' })
  if (options.googleId) {
    identities.push(await googleIdentityHash(options.googleId))
    await db
      .insert(authAccount)
      .values({ id: newId(), accountId: options.googleId, providerId: 'google', userId: id })
  }
  return id
}

async function referralGrants(workspaceId: string) {
  const rows = await db
    .select({ source: creditGrant.source, amount: creditGrant.amount })
    .from(creditGrant)
    .where(eq(creditGrant.workspaceId, workspaceId))
  return rows.filter((row) => row.source === 'referral')
}

function setup() {
  const sent: AuthEmail[] = []
  const auth = createWebAuth(
    {
      BETTER_AUTH_SECRET: 'test-secret-0123456789-abcdefghijklmnopqrstuvwxyz',
      APP_URL,
      GOOGLE_CLIENT_ID: 'test-google-client',
      GOOGLE_CLIENT_SECRET: 'test-google-secret',
      // Cloudflare 官方「始终通过」测试 secret；siteverify 由下面的 fetch 替身应答
      TURNSTILE_SECRET_KEY: '1x0000000000000000000000000000000AA',
    },
    db,
    {
      sendEmail: async (email) => {
        sent.push(email)
      },
    },
  )
  const post = (path: string, body: unknown) =>
    auth.handler(
      new Request(`${APP_URL}/api/auth${path}`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: APP_URL,
          'x-turnstile-token': 'test-token',
        },
        body: JSON.stringify(body),
      }),
    )
  return { sent, post }
}

afterEach(() => {
  vi.restoreAllMocks()
})

afterAll(async () => {
  if (ids.length) {
    const sql = db.$client
    await db
      .delete(referral)
      .where(or(inArray(referral.inviterUserId, ids), inArray(referral.referredUserId, ids)))
    await db.delete(referralCode).where(inArray(referralCode.userId, ids))
    if (identities.length)
      await db.delete(signupIdentity).where(inArray(signupIdentity.identityHash, identities))
    await db.delete(creditLedger).where(inArray(creditLedger.workspaceId, ids))
    await db.delete(creditGrant).where(inArray(creditGrant.workspaceId, ids))
    await sql`delete from verification where identifier like ${`%@${EMAIL_DOMAIN}%`}`
    await sql`delete from session where user_id in ${sql(ids)}`
    await db.delete(authAccount).where(inArray(authAccount.userId, ids))
    await db.delete(member).where(inArray(member.organizationId, ids))
    await db.delete(organization).where(inArray(organization.id, ids))
    await db.delete(user).where(inArray(user.id, ids))
  }
  await db.$client.end()
})

describe.skipIf(!templateConfig.auth.emailOtp || !templateConfig.credits.enabled)(
  '待验邮的邀请归因：同邮箱验证码登录',
  () => {
    it('非 Gmail 的 Google 受邀者改用同邮箱验证码登录：Google 身份被移除，双方都不发、待定记录清掉', async () => {
      vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
        Response.json({ success: true, 'error-codes': [] }),
      )
      const inviter = await account({
        email: `inviter-${newId()}@${EMAIL_DOMAIN}`,
        verified: true,
        googleId: newId(),
      })
      const code = await ensureReferralCode(db, inviter)
      const email = `invitee-${newId()}@${EMAIL_DOMAIN}`
      // Google 回调首次建出用户：邮箱不是 Gmail，按 0.24.0 规则未验证
      const invitee = await account({ email, verified: false, googleId: newId() })
      expect(
        await recordSignup({ db, userId: invitee, inviteCode: code, rules: REFERRAL_RULES }),
      ).toEqual({ status: 'unverified' })
      expect(await referralGrants(inviter)).toEqual([])

      const { sent, post } = setup()
      expect(
        (await post('/email-otp/send-verification-otp', { email, type: 'sign-in' })).status,
      ).toBe(200)
      const otp = sent.find((mail) => mail.type === 'otp')
      if (otp?.type !== 'otp') throw new Error('OTP email missing')
      const signIn = await post('/sign-in/email-otp', { email, otp: otp.otp })
      expect(signIn.status).toBe(200)

      const [verified] = await db
        .select({ emailVerified: user.emailVerified })
        .from(user)
        .where(eq(user.id, invitee))
      expect(verified?.emailVerified).toBe(true)
      expect(await db.select().from(authAccount).where(eq(authAccount.userId, invitee))).toEqual([])

      // 页面兜底结算（个人页读奖励状态，与领注册赠分同页）：没有 Google 身份，丢弃待定记录
      await grantSignupBonus({ db, userId: invitee, config: templateConfig.billing })
      expect(await settlePendingReferral({ db, userId: invitee, rules: REFERRAL_RULES })).toEqual({
        status: 'no_identity',
      })
      expect(await settlePendingReferral({ db, userId: invitee, rules: REFERRAL_RULES })).toEqual({
        status: 'none',
      })
      expect(await referralGrants(inviter)).toEqual([])
      expect(await referralGrants(invitee)).toEqual([])
      expect((await getReferralStatus(db, inviter)).invited).toBe(0)
      expect((await getReferralStatus(db, invitee)).eligible).toBe(false)
    })
  },
)
