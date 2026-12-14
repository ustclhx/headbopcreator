import { env } from 'cloudflare:workers'
import { defineTemplateConfig } from '@headbopcreator/config'
import { createDb } from '@headbopcreator/db'
import { newId } from '@headbopcreator/shared'
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest'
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

function setupAuth() {
  const created: { id: string; inviteCode: string | null }[] = []
  const auth = createAuth(testEnv, createDb(env.HYPERDRIVE), {
    clientIp: nextIp(),
    config: defineTemplateConfig({ app, auth: { oauth: ['google'], emailPassword: false } }),
    sendEmail: async () => {},
    onUserCreated: async (user, signup) => {
      created.push({ id: user.id, inviteCode: signup.inviteCode })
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
  }
  return { created, signIn }
}

describe('Google sign-in invite code', () => {
  it('reaches onUserCreated only when the user is first created', async () => {
    const sub = newId()
    const email = users.email('invitee')
    mockGoogle(sub, email)
    const { created, signIn } = setupAuth()
    await signIn('abcd2345')
    expect(created).toHaveLength(1)
    expect(created[0]?.inviteCode).toBe('abcd2345')
    // 已有账号带着邀请码再次登录：不是新建用户，不调用
    await signIn('wxyz6789')
    expect(created).toHaveLength(1)
  })

  it('passes null when the sign-in carried no invite code', async () => {
    mockGoogle(newId(), users.email('plain'))
    const { created, signIn } = setupAuth()
    await signIn()
    expect(created.map((c) => c.inviteCode)).toEqual([null])
  })
})
