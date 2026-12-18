import { requestHandler } from '@tanstack/react-start/server'
import { makeSignature } from 'better-auth/crypto'
import { expect, it, vi } from 'vitest'
import { type WebRuntime, withWebRuntime } from '../../server/runtime.ts'
import { resumePvuvSignUp } from './pvuv-signup.functions.ts'
import { createSignUpRecorder } from './server.ts'

// 仅绕过框架的构建期函数分发。使用真实请求上下文、会话验签和 Set-Cookie 合并。
vi.mock('@tanstack/react-start', () => ({
  createServerFn: () => ({ handler: (handler: unknown) => handler }),
}))
vi.mock('@headbopcreator/db', async (original) => ({
  ...(await original<typeof import('@headbopcreator/db')>()),
  pvuvCountedUser: async () => true,
}))

const secret = 'local-only-test'
const sessionName = 'session'
const userId = crypto.randomUUID()
const origin = 'https://app.example'
const signInCookie = async (token: string) =>
  `${sessionName}=${encodeURIComponent(`${token}.${await makeSignature(token, secret)}`)}`

it.each([200, 302])(
  '注册响应 %i 保留会话和待报 Cookie，补报只认同一账号且重放编号不变',
  async (status) => {
    const findFirst = vi.fn()
    const send = vi.fn()
    const runtime = {
      requestMeta: { country: 'US' },
      config: { BETTER_AUTH_SECRET: secret, PVUV_SITE: 'fixture', PVUV_INGEST_TOKEN: 'test-only' },
      eventsQueue: { available: true, value: { send } },
      auth: {
        $context: Promise.resolve({ secret, authCookies: { sessionToken: { name: sessionName } } }),
      },
      db: { query: { session: { findFirst } } },
    } as unknown as WebRuntime
    const session = await signInCookie('original')
    const path = status === 302 ? '/callback/google' : '/sign-in/email-otp'
    const register = requestHandler(async (request) => {
      await createSignUpRecorder({ db: runtime.db, queue: undefined })(
        { id: userId },
        request.headers,
        { path, inviteCode: null },
      )
      return new Response(null, {
        status,
        headers: {
          'set-cookie': `${session}; Path=/; Secure; HttpOnly`,
          ...(status === 302 && { location: '/create' }),
        },
      })
    })
    const registration = await withWebRuntime(runtime, () =>
      register(
        new Request(`${origin}/api/auth${path}`, {
          method: status === 302 ? 'GET' : 'POST',
          headers: { host: 'app.example' },
        }),
        {},
      ),
    )
    expect(registration.status).toBe(status)
    const cookies = registration.headers.getSetCookie().map((value) => value.split(';')[0])
    expect(cookies).toEqual(
      expect.arrayContaining([session, 'pv_su_hint=1', expect.stringMatching(/^pv_su=.+/)]),
    )
    expect(send).not.toHaveBeenCalled()
    const pending = cookies.filter((cookie) => cookie !== session)
    const visitor = `_pv_id=${crypto.randomUUID()}`
    const post = requestHandler(async () => Response.json(await resumePvuvSignUp()))
    const replay = async (login: string, account?: string) => {
      if (account)
        findFirst.mockResolvedValue({
          user: { id: account },
          expiresAt: new Date(Date.now() + 60000),
        })
      const cookie = [...pending, visitor, login].filter(Boolean).join('; ')
      const response = await withWebRuntime(runtime, () =>
        post(
          new Request(`${origin}/_serverFn`, {
            method: 'POST',
            headers: { host: 'app.example', cookie },
          }),
          {},
        ),
      )
      expect(response.status).toBe(200)
      expect(response.headers.getSetCookie()).toEqual(
        expect.arrayContaining([
          expect.stringMatching(/^pv_su=;.*Max-Age=0/),
          expect.stringMatching(/^pv_su_hint=;.*Max-Age=0/),
        ]),
      )
    }
    await replay(session, userId)
    await replay(session, userId)
    await replay(await signInCookie('new-session'), userId)
    const id = send.mock.calls[0]?.[0].pvuv.event.id
    expect(id).toMatch(/^[a-f0-9]{64}$/)
    expect(send.mock.calls.map(([body]) => body.pvuv.event.id)).toEqual([id, id, id])
    await replay(await signInCookie('different-account'), crypto.randomUUID())
    await replay('')
    expect(send).toHaveBeenCalledTimes(3)
  },
)
