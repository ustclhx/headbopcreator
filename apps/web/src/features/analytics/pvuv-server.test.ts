import type { BillingProviders, WebhookResult } from '@headbopcreator/billing'
import type { Database } from '@headbopcreator/db'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { type WebRuntime, withWebRuntime } from '../../server/runtime.ts'

// pvuv 服务端事件：每个事件成功路径发一次、失败路径不发、发送失败不影响业务结果；同一笔付款只发一次。
const mocks = vi.hoisted(() => ({
  visitorFor: vi.fn(),
  paymentOf: vi.fn(),
  createCheckout: vi.fn(),
  grantShareBonus: vi.fn(),
  processWebhook: vi.fn(),
}))

vi.mock('@headbopcreator/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@headbopcreator/db')>()),
  pvuvVisitorFor: mocks.visitorFor,
  pvuvPaymentOf: mocks.paymentOf,
}))
vi.mock('@headbopcreator/billing', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@headbopcreator/billing')>()),
  createCheckout: mocks.createCheckout,
  createPaymentRuntime: () => ({ providers: {} }),
  grantShareBonus: mocks.grantShareBonus,
  processWebhook: mocks.processWebhook,
  createBillingEventHandler: () => ({}),
  createCompensationFailureHandler: () => vi.fn(),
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
  getRequest: () =>
    new Request('https://headbopcreator.com/_serverFn', {
      headers: { cookie: '_pv_id=v_visitor01', host: 'headbopcreator.com' },
    }),
}))
vi.mock('../../server/middleware.ts', () => ({
  withSession: {},
  withRealSession: {},
  withWorkspace: {},
}))
vi.mock('../../server/feature-gates.ts', () => ({ withBilling: {}, withCredits: {} }))

import { checkoutCustomer } from '../billing/customer.functions.ts'
import { handleBillingWebhook } from '../billing/webhook-http.ts'
import { claimShareCredits } from '../referral/referral.functions.ts'
import { reportPvuvEvent } from './pvuv-server.ts'
import { createSignUpRecorder, signUpEntry } from './server.ts'

const handlerOf = (fn: unknown) => (fn as { handler: Handler }).handler

/** 记下后台任务、占位表与发出的请求的运行时替身 */
function harness(config: Record<string, string> = {}) {
  const tasks: Promise<unknown>[] = []
  const claims = new Set<string>()
  const db = {
    insert: () => ({
      values: (row: { eventKey: string }) => ({
        onConflictDoNothing: () => ({
          returning: async () => {
            if (claims.has(row.eventKey)) return []
            claims.add(row.eventKey)
            return [row]
          },
        }),
      }),
    }),
    delete: () => ({ where: async () => claims.clear() }),
    // checkoutStartEvent 的价格查询
    select: () => {
      const chain = {
        from: () => chain,
        innerJoin: () => chain,
        where: () => chain,
        limit: async () => [{ plan: 'pack-100', amount: 900, currency: 'usd' }],
      }
      return chain
    },
  } as unknown as Database
  const runtime = {
    config: {
      APP_URL: 'https://headbopcreator.com',
      PVUV_SITE: 'wtm9aiLj',
      PVUV_INGEST_TOKEN: 'ingest-token',
      ...config,
    },
    db,
    background: { waitUntil: (task: Promise<unknown>) => tasks.push(task) },
    requestMeta: { clientIp: '203.0.113.9', requestId: 'r1' },
    cache: {},
  } as unknown as WebRuntime
  const fetch = vi.fn(async (_url: string, _init?: RequestInit) => new Response('{}'))
  vi.stubGlobal('fetch', fetch)
  const run = <T>(work: () => T) => withWebRuntime(runtime, work)
  const settle = () => Promise.all(tasks)
  const sent = () =>
    fetch.mock.calls.map(
      ([, init]) =>
        (JSON.parse(String(init?.body)) as { events: Record<string, unknown>[] }).events[0],
    )
  return { run, settle, sent, fetch, tasks }
}

beforeEach(() => {
  mocks.visitorFor.mockReset()
  mocks.paymentOf.mockReset()
  mocks.paymentOf.mockResolvedValue(null)
  mocks.visitorFor.mockImplementation(
    async (_db: unknown, _user: string, fromRequest?: string) => fromRequest ?? 'v_stored01',
  )
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  mocks.createCheckout.mockReset()
  mocks.grantShareBonus.mockReset()
  mocks.processWebhook.mockReset()
})

describe('reportPvuvEvent', () => {
  const event = {
    name: 'sign_up',
    id: 'sign_up:fixture-1',
    props: { has_referral: false },
  } as const

  it('未配置令牌或 site（本地、测试与 staging）时什么都不做', async () => {
    for (const config of [{ PVUV_INGEST_TOKEN: '' }, { PVUV_SITE: '' }]) {
      const h = harness(config)
      const resolve = vi.fn()
      h.run(() => reportPvuvEvent({ resolve }))
      await h.settle()
      expect(resolve).not.toHaveBeenCalled()
      expect(h.tasks).toHaveLength(0)
    }
  })

  it('DNT / GPC 的访客不发；拿不到访客 id 不发', async () => {
    const h = harness()
    h.run(() =>
      reportPvuvEvent({
        headers: new Headers({ cookie: '_pv_id=v_visitor01', 'sec-gpc': '1' }),
        resolve: async () => ({ userId: 'u1', event }),
      }),
    )
    mocks.visitorFor.mockResolvedValueOnce(null)
    h.run(() => reportPvuvEvent({ resolve: async () => ({ userId: 'u1', event }) }))
    await h.settle()
    expect(h.fetch).not.toHaveBeenCalled()
  })

  it('运行时缺配置或读请求头出错时静默跳过，不抛给业务', async () => {
    const h = harness()
    const resolve = vi.fn()
    expect(() => withWebRuntime({} as WebRuntime, () => reportPvuvEvent({ resolve }))).not.toThrow()
    expect(() =>
      h.run(() =>
        reportPvuvEvent({
          headers: () => {
            throw new Error('no request')
          },
          resolve,
        }),
      ),
    ).not.toThrow()
    await h.settle()
    expect(resolve).not.toHaveBeenCalled()
  })

  it('发送失败只记日志：后台任务正常结束', async () => {
    const h = harness()
    h.fetch.mockRejectedValueOnce(new Error('timeout'))
    h.run(() => reportPvuvEvent({ resolve: async () => ({ userId: 'u1', event }) }))
    await expect(h.settle()).resolves.toBeDefined()
    expect(h.fetch).toHaveBeenCalledTimes(1)
  })
})

describe('sign_up', () => {
  it('注册提交后发一次：entry 取注册接口，has_referral 看有没有邀请码；不带用户 id', async () => {
    const h = harness()
    const db = {
      insert: () => ({ values: () => ({ onConflictDoNothing: async () => {} }) }),
    } as unknown as Database
    await h.run(() =>
      createSignUpRecorder({ db, queue: undefined })(
        { id: 'user-uuid-1' },
        new Headers({ cookie: '_pv_id=v_visitor01', host: 'headbopcreator.com' }),
        { path: '/callback/google', inviteCode: 'abcd2345' },
      ),
    )
    await h.settle()
    expect(h.sent()).toEqual([
      expect.objectContaining({
        name: 'sign_up',
        visitor_id: 'v_visitor01',
        props: { entry: 'google', has_referral: true },
      }),
    ])
    expect(JSON.stringify(h.sent())).not.toContain('user-uuid-1')
    expect(mocks.visitorFor).toHaveBeenCalledWith(expect.anything(), 'user-uuid-1', 'v_visitor01')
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
        idempotencyKey: '00000000-0000-4000-8000-0000000000aa',
      },
    })

  it('结账会话建好后发一次：套餐、最小单位金额与币种', async () => {
    const h = harness()
    mocks.createCheckout.mockResolvedValueOnce({ url: 'https://checkout.test/s' })
    expect(await h.run(call)).toEqual({ ok: true, result: { url: 'https://checkout.test/s' } })
    await h.settle()
    expect(h.sent()).toEqual([
      {
        name: 'checkout_start',
        visitor_id: 'v_visitor01',
        id: 'checkout_start:00000000-0000-4000-8000-0000000000aa',
        props: { plan: 'pack-100', amount: 900, currency: 'USD' },
      },
    ])
  })

  it('建结账失败不发；pvuv 发送失败不影响返回的收银台地址', async () => {
    const h = harness()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.createCheckout.mockRejectedValueOnce(new Error('provider down'))
    expect(await h.run(call)).toMatchObject({ ok: false })
    await h.settle()
    expect(h.fetch).not.toHaveBeenCalled()

    h.fetch.mockRejectedValue(new Error('pvuv down'))
    mocks.createCheckout.mockResolvedValueOnce({ url: 'https://checkout.test/s' })
    expect(await h.run(call)).toEqual({ ok: true, result: { url: 'https://checkout.test/s' } })
    await h.settle()
  })
})

describe('share_credit_granted', () => {
  const call = () =>
    handlerOf(claimShareCredits)({ context: { db: {}, user: { id: 'u1', email: 'a@b.test' } } })

  it('积分入账才发一次，props 只有 credits', async () => {
    const h = harness()
    mocks.grantShareBonus.mockResolvedValueOnce({ status: 'granted', credits: 20 })
    expect(await h.run(call)).toEqual({ status: 'granted', credits: 20 })
    await h.settle()
    expect(h.sent()).toEqual([
      expect.objectContaining({ name: 'share_credit_granted', props: { credits: 20 } }),
    ])
    expect(JSON.stringify(h.sent())).not.toContain('a@b.test')
  })

  it('没入账（已领过、无资格、出错）不发；发送失败照常返回入账结果', async () => {
    const h = harness()
    for (const status of ['already_claimed', 'ineligible', 'unverified'])
      mocks.grantShareBonus.mockResolvedValueOnce({ status })
    for (let i = 0; i < 3; i++) await h.run(call)
    mocks.grantShareBonus.mockRejectedValueOnce(new Error('db'))
    await expect(h.run(call)).rejects.toThrow('db')
    await h.settle()
    expect(h.fetch).not.toHaveBeenCalled()

    h.fetch.mockRejectedValue(new Error('pvuv down'))
    mocks.grantShareBonus.mockResolvedValueOnce({ status: 'granted', credits: 20 })
    expect(await h.run(call)).toEqual({ status: 'granted', credits: 20 })
    await h.settle()
  })
})

describe('purchase', () => {
  const options = {
    db: {} as Database,
    subscriptionCreditGraceHours: 24,
    providers: { stripe: { id: 'stripe' } } as BillingProviders,
    queue: { send: vi.fn(async () => {}) },
  }
  const request = () =>
    new Request('https://headbopcreator.com/api/billing/webhooks/stripe', {
      method: 'POST',
      body: '{"id":"evt"}',
    })
  const succeeded = {
    type: 'payment.succeeded',
    provider: 'stripe',
    payment: { providerPaymentId: 'pi_1', status: 'succeeded', amount: 900, currency: 'usd' },
  }
  const paid = { amount: 900, currency: 'usd', plan: 'pack-100', userId: 'u1' }
  /** 回调验签、去重并入账提交后才调用 notify；重复投递不调用 */
  function processed(events: unknown[]) {
    mocks.processWebhook.mockImplementationOnce(
      async (input: {
        notify: (n: { delivery: { id: string }; events: unknown[] }) => Promise<void>
      }) => {
        await input.notify({ delivery: { id: 'd1' }, events })
        return { status: 'processed' } as WebhookResult
      },
    )
  }

  it('入账后发一次：同一笔付款经多个回调事件或重复投递也只发一次', async () => {
    const h = harness()
    mocks.paymentOf.mockResolvedValue(paid)
    processed([succeeded])
    processed([succeeded])
    mocks.processWebhook.mockResolvedValueOnce({ status: 'duplicate' } as WebhookResult)
    for (let i = 0; i < 3; i++)
      expect((await h.run(() => handleBillingWebhook(request(), 'stripe', options))).status).toBe(
        200,
      )
    await h.settle()
    expect(h.sent()).toEqual([
      {
        name: 'purchase',
        visitor_id: 'v_stored01',
        id: 'purchase:stripe:pi_1',
        props: { plan: 'pack-100', amount: 900, currency: 'USD' },
        revenue: 9,
        currency: 'USD',
      },
    ])
    // 回调没有浏览器：按用户之前记下的访客关联，不传本次请求的 Cookie
    expect(mocks.visitorFor).toHaveBeenCalledWith(expect.anything(), 'u1', undefined)
  })

  it('处理失败或非成功付款不发；pvuv 发送失败仍应答 200 并释放占位', async () => {
    const h = harness()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.processWebhook.mockResolvedValueOnce({ status: 'failed' } as WebhookResult)
    expect((await h.run(() => handleBillingWebhook(request(), 'stripe', options))).status).toBe(500)
    processed([{ ...succeeded, payment: { ...succeeded.payment, status: 'refunded' } }])
    await h.run(() => handleBillingWebhook(request(), 'stripe', options))
    await h.settle()
    expect(h.fetch).not.toHaveBeenCalled()

    mocks.paymentOf.mockResolvedValue(paid)
    h.fetch.mockResolvedValueOnce(new Response('down', { status: 503 }))
    processed([succeeded])
    expect((await h.run(() => handleBillingWebhook(request(), 'stripe', options))).status).toBe(200)
    await h.settle()
    // 占位已释放：下一个回调还能补发
    processed([succeeded])
    await h.run(() => handleBillingWebhook(request(), 'stripe', options))
    await h.settle()
    expect(h.fetch).toHaveBeenCalledTimes(2)
  })
})
