import type { BillingProviders, WebhookResult } from '@headbopcreator/billing'
import type { Database } from '@headbopcreator/db'
import { pvuvEventId } from '@headbopcreator/shared/pvuv-events'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { type WebRuntime, withWebRuntime } from '../../server/runtime.ts'

// pvuv 服务端事件：业务提交后才入队、失败路径不入队、入队失败不影响业务结果；同一业务事件的事件 id 固定。
const VISITOR = '2a9d93d6-29ac-4987-867d-876a44fe433f'
const STORED = '6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4b'
const SECRET = 'test-auth-secret-with-at-least-32-characters'
const mocks = vi.hoisted(() => ({
  counted: vi.fn(),
  remember: vi.fn(),
  visitorOf: vi.fn(),
  paymentOf: vi.fn(),
  createCheckout: vi.fn(),
  grantShareBonus: vi.fn(),
  processWebhook: vi.fn(),
}))

vi.mock('@headbopcreator/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@headbopcreator/db')>()),
  pvuvCountedUser: mocks.counted,
  rememberPvuvVisitor: mocks.remember,
  pvuvVisitorOf: mocks.visitorOf,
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
      headers: {
        cookie: '_pv_id=2a9d93d6-29ac-4987-867d-876a44fe433f',
        host: 'headbopcreator.com',
      },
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
import { pvuvTaskContext, reportPvuvEvent } from './pvuv-server.ts'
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
      BETTER_AUTH_SECRET: SECRET,
      ...config,
    },
    db,
    eventsQueue: { available: true, value: { send } },
    background: { waitUntil: (task: Promise<unknown>) => tasks.push(task) },
    requestMeta: { clientIp: '203.0.113.9', requestId: 'r1' },
    cache: {},
  } as unknown as WebRuntime
  const run = <T>(work: () => T) => withWebRuntime(runtime, work)
  const settle = () => Promise.all(tasks)
  /** 入队的 pvuv 消息（同一队列里的其他消息不算） */
  const queued = (calls = send.mock.calls) =>
    calls.map(([message]) => (message as { pvuv?: Record<string, unknown> }).pvuv).filter(Boolean)
  return { run, settle, send, queued, tasks }
}

beforeEach(() => {
  mocks.counted.mockReset().mockResolvedValue(true)
  mocks.remember.mockReset().mockResolvedValue(undefined)
  mocks.visitorOf.mockReset().mockResolvedValue({ site: 'wtm9aiLj', visitorId: STORED })
  mocks.paymentOf.mockReset().mockResolvedValue(null)
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  vi.restoreAllMocks()
  mocks.createCheckout.mockReset()
  mocks.grantShareBonus.mockReset()
  mocks.processWebhook.mockReset()
})

const draft = async () => ({ name: 'sign_up' as const, internalId: 'u1', props: {} })

describe('reportPvuvEvent', () => {
  it('未配置令牌、site 或密钥（本地、测试与 staging）时什么都不做', async () => {
    for (const config of [
      { PVUV_INGEST_TOKEN: '' },
      { PVUV_SITE: '' },
      { BETTER_AUTH_SECRET: '' },
    ]) {
      const h = harness(config)
      h.run(() => reportPvuvEvent({ headers: browser(), userId: 'u1', draft }))
      await h.settle()
      expect(h.tasks).toHaveLength(0)
      expect(h.send).not.toHaveBeenCalled()
    }
  })

  it('只用本次请求的有效 Cookie：DNT / GPC、没有或格式不对的 _pv_id 都不关联，也不回落到历史关联', async () => {
    const h = harness()
    for (const headers of [
      browser({ 'sec-gpc': '1' }),
      browser({ dnt: '1' }),
      new Headers({ host: 'headbopcreator.com' }),
      new Headers({ cookie: '_pv_id=203.0.113.7', host: 'headbopcreator.com' }),
      undefined,
    ])
      h.run(() => reportPvuvEvent({ headers, userId: 'u1', draft, remember: true }))
    await h.settle()
    expect(h.send).not.toHaveBeenCalled()
    expect(mocks.visitorOf).not.toHaveBeenCalled()
    expect(mocks.remember).not.toHaveBeenCalled()
  })

  it('测试账号、管理员与已注销账号不发', async () => {
    const h = harness()
    mocks.counted.mockResolvedValueOnce(false)
    h.run(() => reportPvuvEvent({ headers: browser(), userId: 'u1', draft, remember: true }))
    await h.settle()
    expect(h.send).not.toHaveBeenCalled()
    expect(mocks.remember).not.toHaveBeenCalled()
  })

  it('运行时缺失、读请求头出错、入队失败都只记日志，不抛给业务', async () => {
    expect(() =>
      withWebRuntime({} as WebRuntime, () =>
        reportPvuvEvent({ headers: browser(), userId: 'u1', draft }),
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
          headers: () => {
            throw new Error('no request')
          },
          userId: 'u1',
          draft,
        }),
      ),
    ).not.toThrow()
    h.run(() => reportPvuvEvent({ headers: browser(), userId: 'u1', draft }))
    await expect(h.settle()).resolves.toBeDefined()
    expect(h.send).toHaveBeenCalledOnce()
  })
})

describe('sign_up', () => {
  const record = (h: ReturnType<typeof harness>) =>
    h.run(() =>
      createSignUpRecorder({
        db: {
          insert: () => ({ values: () => ({ onConflictDoNothing: async () => {} }) }),
        } as unknown as Database,
        queue: undefined,
      })({ id: 'user-uuid-1' }, browser(), { path: '/callback/google', inviteCode: 'abcd2345' }),
    )

  it('注册提交后入队一次：entry 取注册接口、has_referral 看邀请码；事件 id 由用户 id 派生、不含用户 id', async () => {
    const h = harness()
    await record(h)
    await record(h)
    await h.settle()
    const id = await pvuvEventId(SECRET, 'sign_up', 'user-uuid-1')
    const expected = {
      site: 'wtm9aiLj',
      visitorId: VISITOR,
      event: {
        name: 'sign_up',
        id,
        props: { entry: 'google', has_referral: true },
        ts: expect.any(Number),
      },
    }
    // 同一账号重复触发得到同一事件 id，由 pvuv 去重
    expect(h.queued()).toEqual([expected, expected])
    expect(JSON.stringify(h.queued())).not.toContain('user-uuid-1')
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

  it('结账会话建好后入队一次，并记下本次的 site 与访客供付款回调使用', async () => {
    const h = harness()
    mocks.createCheckout.mockResolvedValueOnce({ url: 'https://checkout.test/s' })
    expect(await h.run(call)).toEqual({ ok: true, result: { url: 'https://checkout.test/s' } })
    await h.settle()
    expect(h.queued()).toEqual([
      {
        site: 'wtm9aiLj',
        visitorId: VISITOR,
        event: {
          name: 'checkout_start',
          id: await pvuvEventId(SECRET, 'checkout_start', idempotencyKey),
          props: { plan: 'pack-100', amount: 900, currency: 'USD' },
          ts: expect.any(Number),
        },
      },
    ])
    expect(mocks.remember).toHaveBeenCalledWith(expect.anything(), 'u1', 'wtm9aiLj', VISITOR)
  })

  it('建结账失败不入队；入队失败不影响返回的收银台地址', async () => {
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
    expect(h.send).not.toHaveBeenCalled()

    mocks.createCheckout.mockResolvedValueOnce({ url: 'https://checkout.test/s' })
    expect(await h.run(call)).toEqual({ ok: true, result: { url: 'https://checkout.test/s' } })
    await h.settle()
    expect(h.send).toHaveBeenCalledOnce()
  })
})

describe('share_credit_granted', () => {
  const call = () =>
    handlerOf(claimShareCredits)({ context: { db: {}, user: { id: 'u1', email: 'a@b.test' } } })

  it('积分入账才入队一次：事件 id 由奖励流水 id 派生，流水 id 不返回页面', async () => {
    const h = harness()
    mocks.grantShareBonus.mockResolvedValueOnce({ status: 'granted', credits: 20, bonusId: 'b1' })
    expect(await h.run(call)).toEqual({ status: 'granted', credits: 20 })
    await h.settle()
    expect(h.queued()).toEqual([
      expect.objectContaining({
        event: {
          name: 'share_credit_granted',
          id: await pvuvEventId(SECRET, 'share_credit_granted', 'b1'),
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
    mocks.grantShareBonus.mockResolvedValueOnce({ status: 'granted', credits: 20, bonusId: 'b1' })
    expect(await down.run(call)).toEqual({ status: 'granted', credits: 20 })
    await down.settle()
  })
})

describe('ai_generate_done 的提交关联', () => {
  it('带上提交请求的 site、访客与由任务 id 派生的事件 id；没有有效 Cookie 或不计入统计时不带', async () => {
    const h = harness()
    expect(await h.run(() => pvuvTaskContext(browser(), 'u1', 'task-1'))).toEqual({
      site: 'wtm9aiLj',
      visitorId: VISITOR,
      eventId: await pvuvEventId(SECRET, 'ai_generate_done', 'task-1'),
    })
    expect(
      await h.run(() => pvuvTaskContext(browser({ dnt: '1' }), 'u1', 'task-1')),
    ).toBeUndefined()
    mocks.counted.mockResolvedValueOnce(false)
    expect(await h.run(() => pvuvTaskContext(browser(), 'u1', 'task-1'))).toBeUndefined()
    expect(mocks.visitorOf).not.toHaveBeenCalled()
  })
})

describe('purchase', () => {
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
  const paid = { id: 'pay-row-1', amount: 900, currency: 'usd', plan: 'pack-100', userId: 'u1' }
  /** 回调验签、去重并入账提交后才调用 notify（与管线一样，notify 抛错只记在结果上）；重复投递不调用 */
  function processed(events: unknown[]) {
    mocks.processWebhook.mockImplementationOnce(
      async (input: {
        notify: (n: { delivery: { id: string }; events: unknown[] }) => Promise<void>
      }) => {
        await input.notify({ delivery: { id: 'd1' }, events }).catch(() => {})
        return { status: 'processed' } as WebhookResult
      },
    )
  }
  const webhook = (h: ReturnType<typeof harness>, send = h.send) =>
    h.run(() =>
      handleBillingWebhook(request(), 'stripe', {
        db: {} as Database,
        subscriptionCreditGraceHours: 24,
        providers: { stripe: { id: 'stripe' } } as BillingProviders,
        queue: { send },
      }),
    )

  it('入账提交后入队；重复回调得到同一事件 id（由 pvuv 去重），原始支付单号不外发', async () => {
    const h = harness()
    mocks.paymentOf.mockResolvedValue(paid)
    processed([succeeded])
    processed([succeeded])
    mocks.processWebhook.mockResolvedValueOnce({ status: 'duplicate' } as WebhookResult)
    for (let i = 0; i < 3; i++) expect((await webhook(h)).status).toBe(200)
    const expected = {
      site: 'wtm9aiLj',
      // 回调没有浏览器：用结账时记下的访客
      visitorId: STORED,
      event: {
        name: 'purchase',
        id: await pvuvEventId(SECRET, 'purchase', 'pay-row-1'),
        props: { plan: 'pack-100', amount: 900, currency: 'USD' },
        revenue: 9,
        currency: 'USD',
        ts: expect.any(Number),
      },
    }
    expect(h.queued()).toEqual([expected, expected])
    expect(JSON.stringify(h.queued())).not.toContain('pi_1')
  })

  it('入账事务回滚（处理失败）、非成功付款或结账时没有访客都不入队', async () => {
    const h = harness()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    mocks.processWebhook.mockResolvedValueOnce({ status: 'failed' } as WebhookResult)
    expect((await webhook(h)).status).toBe(500)
    processed([{ ...succeeded, payment: { ...succeeded.payment, status: 'refunded' } }])
    await webhook(h)
    mocks.paymentOf.mockResolvedValue(paid)
    mocks.visitorOf.mockResolvedValueOnce(null)
    processed([succeeded])
    await webhook(h)
    expect(h.queued()).toEqual([])
  })

  it('计费后处理入队抛错也不跳过 purchase', async () => {
    const h = harness()
    mocks.paymentOf.mockResolvedValue(paid)
    const send = vi.fn(async (message: unknown) => {
      if ((message as { deliveryId?: string }).deliveryId) throw new Error('billing queue down')
    })
    processed([succeeded])
    await webhook(h, send)
    expect(h.queued(send.mock.calls)).toHaveLength(1)
  })
})
