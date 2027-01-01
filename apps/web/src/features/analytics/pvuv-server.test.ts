import type { Database } from '@headbopcreator/db'
import { AppError } from '@headbopcreator/shared'
import { pvuvEventId } from '@headbopcreator/shared/pvuv-events'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { type WebRuntime, withWebRuntime } from '../../server/runtime.ts'

// pvuv 服务端事件：业务提交后才入队、失败路径不入队、入队失败不影响业务结果；事件 id 不依赖服务端密钥。
const VISITOR = '2a9d93d6-29ac-4987-867d-876a44fe433f'
const EVENT_ID = /^[0-9a-f]{64}$/
const mocks = vi.hoisted(() => ({
  session: vi.fn(),
  setCookie: vi.fn(),
  request: vi.fn(),
  counted: vi.fn(),
  createCheckout: vi.fn(),
  grantShareBonus: vi.fn(),
}))

vi.mock('@headbopcreator/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@headbopcreator/db')>()),
  pvuvCountedUser: mocks.counted,
}))
vi.mock('@headbopcreator/billing', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@headbopcreator/billing')>()),
  createCheckout: mocks.createCheckout,
  createPaymentRuntime: () => ({ providers: {} }),
  grantShareBonus: mocks.grantShareBonus,
}))
type Handler = (ctx: { context: unknown; data?: unknown }) => Promise<unknown>
// server function 构建器替身：只记下处理函数，测试直接调用
vi.mock('@tanstack/react-start', () => ({
  createMiddleware: () => ({ server: (handler: unknown) => handler }),
  createServerFn: () => {
    const builder = {
      middleware: () => builder,
      inputValidator: () => builder,
      handler: (handler: Handler) => Object.assign(() => undefined, { handler }),
    }
    return builder
  },
}))
vi.mock('@tanstack/react-start/server', () => ({
  setResponseStatus: vi.fn(),
  getRequest: mocks.request,
  setCookie: mocks.setCookie,
}))
vi.mock('../i18n/session.server.ts', () => ({ readRequestSession: mocks.session }))
vi.mock('../../server/middleware.ts', () => ({
  withSession: {},
  withRealSession: {},
  withWorkspace: {},
}))
vi.mock('../../server/feature-gates.ts', () => ({ withBilling: {}, withCredits: {} }))

import { checkoutCustomer } from '../billing/customer.functions.ts'
import { reportBuyFail } from '../headbop/buy.functions.ts'
import { claimShareCredits } from '../referral/referral.functions.ts'
import { reportPvuvEvent } from './pvuv-server.ts'
import { resumePvuvSignUp } from './pvuv-signup.functions.ts'
import { createSignUpRecorder, signUpEntry } from './server.ts'

const handlerOf = (fn: unknown) => (fn as { handler: Handler }).handler
const browser = (extra: Record<string, string> = {}) =>
  new Headers({ cookie: `_pv_id=${VISITOR}`, host: 'headbopcreator.com', ...extra })

/** 记下后台任务与入队消息的运行时替身 */
function harness(config: Record<string, string> = {}, send = vi.fn(async (_m: unknown) => {})) {
  const tasks: Promise<unknown>[] = []
  const db = {
    // checkoutStartDraft 的价格查询
    select: () => {
      const chain = {
        from: () => chain,
        innerJoin: () => chain,
        where: () => chain,
        limit: async () => [{ plan: 'credits_100', amount: 900, currency: 'usd' }],
      }
      return chain
    },
  } as unknown as Database
  const runtime = {
    config: {
      BETTER_AUTH_SECRET: 'local-only-test',
      APP_URL: 'https://headbopcreator.com',
      PVUV_SITE: 'wtm9aiLj',
      PVUV_INGEST_TOKEN: 'ingest-token',
      ...config,
    },
    db,
    eventsQueue: { available: true, value: { send } },
    background: { waitUntil: (task: Promise<unknown>) => tasks.push(task) },
    requestMeta: { country: 'US', clientIp: '203.0.113.9', requestId: 'r1' },
    cache: {},
  } as unknown as WebRuntime
  const run = <T>(work: () => T) => withWebRuntime(runtime, work)
  const settle = () => Promise.all(tasks)
  /** 入队的 pvuv 消息（同一队列里的其他消息不算） */
  const queued = (calls = send.mock.calls) =>
    calls.map(([message]) => (message as { pvuv?: Record<string, unknown> }).pvuv).filter(Boolean)
  return { run, settle, send, queued, tasks, runtime }
}

const userId = '019a8e4b-2148-783b-b862-d90198c277ea'
beforeEach(() => {
  mocks.session.mockReset().mockResolvedValue({ user: { id: userId }, session: {} })
  mocks.setCookie.mockReset()
  mocks.request.mockReturnValue({ headers: browser() })
  vi.spyOn(console, 'log').mockImplementation(() => {})
  mocks.counted.mockReset().mockResolvedValue(true)
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  vi.restoreAllMocks()
  mocks.createCheckout.mockReset()
  mocks.grantShareBonus.mockReset()
})

const draft = async () => ({ props: {} })

describe('reportPvuvEvent', () => {
  it('未配置令牌或 site（本地、测试与 staging）时什么都不做', async () => {
    for (const config of [{ PVUV_INGEST_TOKEN: '' }, { PVUV_SITE: '' }]) {
      const h = harness(config)
      h.run(() =>
        reportPvuvEvent({ eventName: 'sign_up', headers: browser(), userId: 'u1', draft }),
      )
      await h.settle()
      expect(h.tasks).toHaveLength(0)
      expect(h.send).not.toHaveBeenCalled()
    }
  })

  it('只用本次请求的有效 Cookie：DNT / GPC、没有或格式不对的 _pv_id 都不发', async () => {
    const h = harness()
    for (const headers of [
      browser({ 'sec-gpc': '1' }),
      browser({ dnt: '1' }),
      new Headers({ host: 'headbopcreator.com' }),
      new Headers({ cookie: '_pv_id=203.0.113.7', host: 'headbopcreator.com' }),
      undefined,
    ])
      await h.run(() =>
        reportPvuvEvent({ eventName: 'share_credit_granted', headers, userId: 'u1', draft }),
      )
    await h.settle()
    expect(h.send).not.toHaveBeenCalled()
  })

  it('测试账号、管理员与已注销账号不发', async () => {
    const h = harness()
    mocks.counted.mockResolvedValueOnce(false)
    h.run(() => reportPvuvEvent({ eventName: 'sign_up', headers: browser(), userId: 'u1', draft }))
    await h.settle()
    expect(h.send).not.toHaveBeenCalled()
  })

  it('运行时缺失、读请求头出错、入队失败都只记日志，不抛给业务', async () => {
    expect(() =>
      withWebRuntime({} as WebRuntime, () =>
        reportPvuvEvent({ eventName: 'sign_up', headers: browser(), userId: 'u1', draft }),
      ),
    ).not.toThrow()
    const h = harness(
      {},
      vi.fn(async () => {
        throw new Error('queue down')
      }),
    )
    expect(() =>
      h.run(() =>
        reportPvuvEvent({
          eventName: 'sign_up',
          headers: () => {
            throw new Error('no request')
          },
          userId: 'u1',
          draft,
        }),
      ),
    ).not.toThrow()
    h.run(() => reportPvuvEvent({ eventName: 'sign_up', headers: browser(), userId: 'u1', draft }))
    await expect(h.settle()).resolves.toBeDefined()
    expect(h.send).toHaveBeenCalledOnce()
  })
})

describe('sign_up', () => {
  const record = (h: ReturnType<typeof harness>, headers = browser(), path = '/callback/google') =>
    h.run(() =>
      createSignUpRecorder({
        db: {
          insert: () => ({ values: () => ({ onConflictDoNothing: async () => {} }) }),
        } as unknown as Database,
        queue: undefined,
      })({ id: userId }, headers, { path, inviteCode: 'abcd2345' }),
    )

  it('注册提交后入队一次：entry 取注册接口、has_referral 看邀请码；事件 id 随机、不含用户 id', async () => {
    const h = harness()
    await record(h)
    await h.settle()
    expect(h.queued()).toEqual([
      {
        site: 'wtm9aiLj',
        visitorId: VISITOR,
        event: {
          name: 'sign_up',
          id: expect.stringMatching(EVENT_ID),
          props: { entry: 'google', has_referral: true },
          ts: expect.any(Number),
        },
      },
    ])
    expect(JSON.stringify(h.queued())).not.toContain(userId)
    expect(mocks.setCookie).not.toHaveBeenCalled()
  })

  it('验证码注册已有标识时直接入队，不登记待报', async () => {
    const h = harness()
    await record(h, browser(), '/sign-in/email-otp')
    await h.settle()
    expect(h.queued()).toMatchObject([
      { event: { name: 'sign_up', props: { entry: 'email_otp' } } },
    ])
    expect(mocks.setCookie).not.toHaveBeenCalled()
  })

  const register = async (h: ReturnType<typeof harness>, cookie = '') => {
    await record(h, browser({ cookie }), '/sign-in/email-otp')
    const options = { maxAge: 86400, path: '/', secure: true, sameSite: 'lax' }
    expect(mocks.setCookie.mock.calls).toEqual([
      ['pv_su', expect.any(String), { ...options, httpOnly: true }],
      ['pv_su_hint', '1', options],
    ])
    const token = String(mocks.setCookie.mock.calls[0]?.[1])
    mocks.setCookie.mockClear()
    return token
  }
  const resume = (
    h: ReturnType<typeof harness>,
    token: string,
    extra: Record<string, string> = {},
  ) => {
    const headers = browser(extra)
    headers.set('cookie', `${extra.cookie ?? `_pv_id=${VISITOR}`}; pv_su_hint=1; pv_su=${token}`)
    mocks.request.mockReturnValue({ headers })
    return h.run(() => handlerOf(resumePvuvSignUp)({ context: {} }))
  }
  const expectCleared = () => {
    expect(mocks.setCookie.mock.calls).toEqual([
      ['pv_su', '', expect.objectContaining({ maxAge: 0, httpOnly: true })],
      ['pv_su_hint', '', expect.objectContaining({ maxAge: 0 })],
    ])
  }

  it('直落登录页注册，补报仍无访客时保留，拿到后清除，重放只产生同一事件 id', async () => {
    const h = harness()
    const token = await register(h)
    const payload = JSON.parse(
      atob((token.split('.')[0] ?? '').replaceAll('-', '+').replaceAll('_', '/')),
    )
    expect(payload).toEqual({
      userId,
      key: expect.stringMatching(/^[0-9a-f-]{14}4[0-9a-f-]{21}$/),
      expires: expect.any(Number),
    })
    expect(await resume(h, token, { cookie: '' })).toEqual({ waiting: true })
    expect(mocks.setCookie).not.toHaveBeenCalled()
    expect(h.send).not.toHaveBeenCalled()
    expect(await resume(h, token)).toEqual({ waiting: false })
    expectCleared()
    const expected = {
      visitorId: VISITOR,
      event: { name: 'sign_up', id: await pvuvEventId('sign_up', payload.key), props: {} },
    }
    expect(h.queued()).toMatchObject([expected])
    await resume(h, token)
    expect(h.queued()).toMatchObject([expected, expected])
    expect(JSON.stringify(h.queued())).not.toContain(userId)
    expect(vi.mocked(console.log).mock.calls.map(([line]) => JSON.parse(line))).toEqual(
      ['visitor_deferred', 'visitor_missing'].map((reason) => ({
        level: 'info',
        event: 'analytics.pvuv_skipped',
        eventName: 'sign_up',
        reason,
      })),
    )
  })

  it('补报带非法访客标识时拒绝并清除，无标识时才能等待', async () => {
    const h = harness()
    const token = await register(h)
    await resume(h, token, { cookie: '_pv_id=invalid' })
    expectCleared()
    expect(h.send).not.toHaveBeenCalled()
  })

  it.each([
    '签名被改',
    '标记已过期',
    '会话不同',
    '管理员模拟用户会话',
    '无会话',
    '账号不合格',
    '队列故障',
  ])('%s 时结束补报并清除两个 Cookie', async (reason) => {
    const h = harness()
    let token = await register(h, '_pv_id=invalid')
    if (reason === '签名被改')
      token = token.replace(/\.([^.])/, (_, first) => (first === 'A' ? '.B' : '.A'))
    if (reason === '标记已过期') vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 86400000)
    if (reason === '会话不同')
      mocks.session.mockResolvedValue({ user: { id: 'other' }, session: {} })
    if (reason === '管理员模拟用户会话')
      mocks.session.mockResolvedValue({
        user: { id: userId },
        session: { impersonatedBy: 'admin' },
      })
    if (reason === '无会话') mocks.session.mockRejectedValue(new Error('secret'))
    if (reason === '账号不合格') mocks.counted.mockResolvedValue(false)
    if (reason === '队列故障') h.send.mockRejectedValue(new Error('secret'))
    await resume(h, token)
    expectCleared()
    expect(h.send).toHaveBeenCalledTimes(reason === '队列故障' ? 1 : 0)
    const logs = JSON.stringify([
      vi.mocked(console.log).mock.calls,
      vi.mocked(console.warn).mock.calls,
    ])
    for (const field of ['secret', userId, VISITOR, token, 'ingest-token'])
      expect(logs).not.toContain(field)
  })

  it.each([{ dnt: '1' }, { 'sec-gpc': '1' }, { cookie: `_pv_c=0; _pv_id=${VISITOR}` }])(
    '拒绝追踪或未同意时不登记、不补报、不记统计日志 %o',
    async (extra) => {
      const h = harness()
      const token = await register(h)
      vi.mocked(console.log).mockClear()
      await record(h, browser({ ...extra, cookie: extra.cookie?.split(';')[0] ?? '' }))
      expect(mocks.setCookie).not.toHaveBeenCalled()
      await resume(h, token, extra)
      expectCleared()
      expect(h.send).not.toHaveBeenCalled()
      expect(console.log).not.toHaveBeenCalled()
    },
  )

  it.each([
    ['可信欧盟标记', { country: 'US', isEUCountry: true }],
    ...'DE NO GB CH GP GF MQ MF RE YT AX XX T1'
      .split(' ')
      .map((country) => [country, { country }] as const),
    ['地区未知', {}],
  ] as const)('%s 未同意时不登记、当场上报或补报，明确同意后允许三条路径', async (_, region) => {
    const h = harness()
    const token = await register(h)
    vi.mocked(console.log).mockClear()
    Object.assign(h.runtime, { requestMeta: region })
    await record(h, browser({ cookie: '' }))
    await record(h)
    await h.settle()
    expect(mocks.setCookie).not.toHaveBeenCalled()
    await resume(h, token)
    expectCleared()
    expect(h.send).not.toHaveBeenCalled()
    expect(console.log).not.toHaveBeenCalled()
    expect(console.warn).not.toHaveBeenCalled()

    mocks.setCookie.mockClear()
    const allowedToken = await register(h, '_pv_c=1')
    const allowed = { cookie: `_pv_c=1; _pv_id=${VISITOR}` }
    await record(h, browser(allowed))
    await h.settle()
    expect(h.queued()).toHaveLength(1)
    await resume(h, allowedToken, allowed)
    expectCleared()
    expect(h.queued()).toHaveLength(2)
  })

  it('只有访客标识缺失时才登记，其他缺失按固定原因记录', async () => {
    for (const reason of ['not_configured', 'invalid_host', 'queue_unavailable', 'ineligible']) {
      const h = harness({ PVUV_SITE: reason === 'not_configured' ? '' : 'site' })
      if (reason === 'queue_unavailable')
        Object.assign(h.runtime, { eventsQueue: { available: false } })
      if (reason === 'ineligible') mocks.counted.mockResolvedValue(false)
      await record(
        h,
        browser({ cookie: '', host: reason === 'invalid_host' ? 'bad host' : 'a.test' }),
      )
      expect(JSON.parse(vi.mocked(console.log).mock.calls.at(-1)?.[0])).toEqual({
        level: 'info',
        event: 'analytics.pvuv_skipped',
        eventName: 'sign_up',
        reason,
      })
    }
    expect(mocks.setCookie).not.toHaveBeenCalled()
  })

  it('注册入口按 Better Auth 接口路径识别', () => {
    expect(signUpEntry('/callback/google')).toBe('google')
    expect(signUpEntry('/oauth2/callback/github')).toBe('github')
    expect(signUpEntry('/sign-in/email-otp')).toBe('email_otp')
    expect(signUpEntry('/sign-up/email')).toBeUndefined()
    expect(signUpEntry(undefined)).toBeUndefined()
  })
})

describe('checkout_start', () => {
  const idempotencyKey = '00000000-0000-4000-8000-0000000000aa'
  const call = () =>
    handlerOf(checkoutCustomer)({
      context: {
        db: {},
        workspace: { id: 'w1', slug: 'me' },
        user: { id: 'u1' },
        workspaceReadOnly: false,
      },
      data: {
        slug: 'me',
        provider: 'stripe',
        planPriceId: '00000000-0000-4000-8000-000000000001',
        idempotencyKey,
      },
    })

  it('结账会话建好后入队；同一操作的重试（同一幂等键）事件 id 相同，由 pvuv 去重，不外发幂等键', async () => {
    const h = harness()
    mocks.createCheckout.mockResolvedValue({ url: 'https://checkout.test/s' })
    expect(await h.run(call)).toEqual({ ok: true, result: { url: 'https://checkout.test/s' } })
    await h.run(call)
    await h.settle()
    const expected = {
      site: 'wtm9aiLj',
      visitorId: VISITOR,
      event: {
        name: 'checkout_start',
        id: await pvuvEventId('checkout_start', idempotencyKey),
        props: { plan: 'credits_100', amount: 900, currency: 'USD' },
        ts: expect.any(Number),
      },
    }
    expect(h.queued()).toEqual([expected, expected])
    expect(JSON.stringify(h.queued())).not.toContain(idempotencyKey)
  })

  it.each([
    ['价格不可用', new AppError('BILLING_PRICE_UNAVAILABLE', 'secret text'), 'price_unavailable'],
    [
      '渠道不可用',
      new AppError('BILLING_PROVIDER_DISABLED', 'secret text'),
      'provider_unavailable',
    ],
    ['没登记的错误', new Error('secret text'), 'session_failed'],
  ])('建结账失败（%s）入队 checkout_fail，只带原因码与套餐键', async (_l, error, reason) => {
    const h = harness()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.createCheckout.mockRejectedValueOnce(error)
    expect(await h.run(call)).toMatchObject({ ok: false })
    await h.settle()
    expect(h.queued()).toEqual([
      expect.objectContaining({
        event: {
          name: 'checkout_fail',
          id: await pvuvEventId('checkout_fail', idempotencyKey),
          props: { reason, plan: 'credits_100' },
          ts: expect.any(Number),
        },
      }),
    ])
    expect(JSON.stringify(h.queued())).not.toContain('secret')
  })

  it('/buy 在结账之前失败：入队 checkout_fail；测试账号与管理员不发', async () => {
    const h = harness()
    const report = () =>
      handlerOf(reportBuyFail)({
        context: { user: { id: 'u1' } },
        data: { plan: 'anything-from-url', reason: 'price_unavailable' },
      })
    await h.run(report)
    mocks.counted.mockResolvedValueOnce(false)
    await h.run(report)
    await h.settle()
    // 套餐键取自库里的行，不外发地址栏里的值
    expect(h.queued()).toMatchObject([
      {
        event: {
          name: 'checkout_fail',
          props: { reason: 'price_unavailable', plan: 'credits_100' },
        },
      },
    ])
    expect(JSON.stringify(h.queued())).not.toContain('anything-from-url')
  })

  it('建结账失败不算 checkout_start；入队失败不影响返回的收银台地址', async () => {
    const h = harness(
      {},
      vi.fn(async () => {
        throw new Error('queue down')
      }),
    )
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.createCheckout.mockRejectedValueOnce(new Error('provider down'))
    expect(await h.run(call)).toMatchObject({ ok: false })
    await h.settle()
    expect(h.queued()).toMatchObject([{ event: { name: 'checkout_fail' } }])
    h.send.mockClear()

    mocks.createCheckout.mockResolvedValueOnce({ url: 'https://checkout.test/s' })
    expect(await h.run(call)).toEqual({ ok: true, result: { url: 'https://checkout.test/s' } })
    await h.settle()
    expect(h.send).toHaveBeenCalledOnce()
  })
})

describe('share_credit_granted', () => {
  const call = () =>
    handlerOf(claimShareCredits)({ context: { db: {}, user: { id: 'u1', email: 'a@b.test' } } })

  it('积分入账才入队一次，事件 id 随机', async () => {
    const h = harness()
    mocks.grantShareBonus.mockResolvedValueOnce({ status: 'granted', credits: 20 })
    expect(await h.run(call)).toEqual({ status: 'granted', credits: 20 })
    await h.settle()
    expect(h.queued()).toEqual([
      expect.objectContaining({
        event: {
          name: 'share_credit_granted',
          id: expect.stringMatching(EVENT_ID),
          props: { credits: 20 },
          ts: expect.any(Number),
        },
      }),
    ])
    expect(JSON.stringify(h.queued())).not.toContain('a@b.test')
  })

  it('没入账（已领过、无资格、出错）不入队；入队失败照常返回入账结果', async () => {
    const h = harness()
    for (const status of ['already_claimed', 'ineligible', 'unverified'])
      mocks.grantShareBonus.mockResolvedValueOnce({ status })
    for (let i = 0; i < 3; i++) await h.run(call)
    mocks.grantShareBonus.mockRejectedValueOnce(new Error('db'))
    await expect(h.run(call)).rejects.toThrow('db')
    await h.settle()
    expect(h.send).not.toHaveBeenCalled()

    const down = harness(
      {},
      vi.fn(async () => {
        throw new Error('queue down')
      }),
    )
    mocks.grantShareBonus.mockResolvedValueOnce({ status: 'granted', credits: 20 })
    expect(await down.run(call)).toEqual({ status: 'granted', credits: 20 })
    await down.settle()
  })
})
