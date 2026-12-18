import { env } from 'cloudflare:workers'
import { defineTemplateConfig } from '@headbopcreator/config'
import { createDb } from '@headbopcreator/db'
import { newId } from '@headbopcreator/shared'
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
import { deleteAccount } from '../src/deletion.ts'
import { createAuth } from '../src/index.ts'
import { APP_URL, app, cookieHeader, nextIp, testEnv, testUsers } from './helpers.ts'

// 邀请码随 Google 登录带到服务端（additionalData.ref），onUserCreated 只在回调首次实际创建用户时调用：
// 同一 Google 身份再次登录不调用，邀请码不会被当成新注册消费。Google 的换令牌接口用假响应代替，不访问外网。

const users = testUsers('oauth-invite')
afterEach(() => {
  vi.restoreAllMocks()
})
afterAll(() => users.cleanup())

/** 未签名的 id_token：Better Auth 的 Google 提供方在授权码流程里只解码，不校验签名 */
function idToken(claims: Record<string, unknown>) {
  const part = (value: unknown) => btoa(JSON.stringify(value)).replace(/=+$/, '')
  return `${part({ alg: 'none', typ: 'JWT' })}.${part(claims)}.`
}

function mockGoogle(sub: string, email: string) {
  const original = globalThis.fetch
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const url = input instanceof Request ? input.url : String(input)
    if (!url.startsWith('https://oauth2.googleapis.com/token')) return original(input, init)
    const now = Math.floor(Date.now() / 1000)
    return Response.json({
      access_token: 'fake-access',
      token_type: 'Bearer',
      expires_in: 3600,
      id_token: idToken({
        iss: 'https://accounts.google.com',
        aud: testEnv.GOOGLE_CLIENT_ID,
        sub,
        email,
        email_verified: true,
        name: 'Invite Test',
        iat: now,
        exp: now + 3600,
      }),
    })
  })
}

function setupAuth(
  onCreated?: (user: { id: string }, signup: { inviteCode: string | null }) => Promise<void>,
) {
  const signedUp = vi.fn(async () => {})
  const created: { id: string; inviteCode: string | null }[] = []
  const db = createDb(env.HYPERDRIVE)
  const auth = createAuth(testEnv, db, {
    clientIp: nextIp(),
    config: defineTemplateConfig({ app, auth: { oauth: ['google'], emailPassword: false } }),
    sendEmail: async () => {},
    onUserSignedUp: signedUp,
    onUserCreated: async (user, signup) => {
      created.push({ id: user.id, inviteCode: signup.inviteCode })
      await onCreated?.(user, signup)
    },
  })
  async function signIn(ref?: string) {
    const start = await auth.handler(
      new Request(`${APP_URL}/api/auth/sign-in/social`, {
        method: 'POST',
        headers: { origin: APP_URL, 'content-type': 'application/json' },
        body: JSON.stringify({
          provider: 'google',
          callbackURL: '/',
          disableRedirect: true,
          ...(ref ? { additionalData: { ref } } : {}),
        }),
      }),
    )
    expect(start.status).toBe(200)
    const { url } = (await start.json()) as { url: string }
    const state = new URL(url).searchParams.get('state') ?? ''
    const callback = await auth.handler(
      new Request(`${APP_URL}/api/auth/callback/google?code=fake-code&state=${state}`, {
        headers: { cookie: cookieHeader(start) },
      }),
    )
    expect(callback.status).toBe(302)
    expect(callback.headers.get('location') ?? '').not.toContain('error')
    return cookieHeader(callback)
  }
  return { auth, db, created, signIn, signedUp }
}

describe('Google sign-in invite code', () => {
  it('reaches onUserCreated only when the user is first created', async () => {
    const sub = newId()
    const email = users.email('invitee')
    mockGoogle(sub, email)
    const { created, signIn, signedUp } = setupAuth()
    await signIn('abcd2345')
    expect(created).toHaveLength(1)
    expect(created[0]?.inviteCode).toBe('abcd2345')
    // 已有账号带着邀请码再次登录：不是新建用户，不调用
    await signIn('wxyz6789')
    expect(signedUp).toHaveBeenCalledOnce()
    expect(created).toHaveLength(1)
  })

  it('passes null when the sign-in carried no invite code', async () => {
    mockGoogle(newId(), users.email('plain'))
    const { created, signIn } = setupAuth()
    await signIn()
    expect(created.map((c) => c.inviteCode)).toEqual([null])
  })

  it('records the Google identity at account deletion even if signup registration failed', async () => {
    const sub = newId()
    mockGoogle(sub, users.email('lost'))
    const identity = await googleIdentity(sub)
    // 首次注册时登记身份失败（onUserCreated 抛错只记日志，注册照样成功）
    const first = setupAuth(async () => {
      throw new Error('identity insert failed')
    })
    const cookie = await first.signIn()
    const sql = first.db.$client
    expect(await sql`select 1 from signup_identity where identity_hash=${identity}`).toHaveLength(0)
    const [user] = await sql<
      { id: string }[]
    >`select user_id as id from account where account_id=${sub}`
    await deleteAccount({ auth: first.auth, db: first.db, headers: new Headers({ cookie }) })
    expect(await sql`select 1 from account where account_id=${sub}`).toHaveLength(0)
    // 删号在删除 Google 登录方式前补记了身份
    expect(await sql`select 1 from signup_identity where identity_hash=${identity}`).toHaveLength(1)
    // 同一 Google 身份重建：billing 的 recordSignup 第一步登记身份会冲突，判为不是新用户、不归因
    let fresh: boolean | undefined
    const again = setupAuth(async () => {
      const rows = await sql`insert into signup_identity (identity_hash) values (${identity})
        on conflict do nothing returning identity_hash`
      fresh = rows.length > 0
    })
    await again.signIn('abcd2345')
    expect(again.created.map((c) => c.inviteCode)).toEqual(['abcd2345'])
    expect(fresh).toBe(false)
    await sql`delete from signup_identity where identity_hash=${identity}`
    await sql`update "user" set email=${users.email('cleanup')} where id=${user?.id ?? ''}`
  })
})

/** 与 billing 的 googleIdentityHash 同一公式 */
async function googleIdentity(sub: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`google:${sub}`))
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}
