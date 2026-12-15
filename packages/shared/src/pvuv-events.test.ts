import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  type PvuvDelivery,
  parsePvuvQueueMessage,
  pvuvEventId,
  pvuvVisitorFromHeaders,
  sendPvuvServerEvent,
} from './pvuv-events.ts'

afterEach(() => vi.restoreAllMocks())

const VISITOR = '2a9d93d6-29ac-4987-867d-876a44fe433f'

describe('pvuvVisitorFromHeaders', () => {
  it('只收 f.js 生成的小写 UUID v4；开了 DNT / GPC 时不关联', () => {
    const cookie = `a=1; _pv_id=${VISITOR}; b=2`
    expect(pvuvVisitorFromHeaders(new Headers({ cookie }))).toBe(VISITOR)
    expect(pvuvVisitorFromHeaders(new Headers({ cookie, 'sec-gpc': '1' }))).toBeUndefined()
    expect(pvuvVisitorFromHeaders(new Headers({ cookie, dnt: '1' }))).toBeUndefined()
    expect(pvuvVisitorFromHeaders(new Headers())).toBeUndefined()
    expect(pvuvVisitorFromHeaders(undefined)).toBeUndefined()
  })

  it.each([
    ['IPv4 原文', '203.0.113.7'],
    ['IPv6 原文', '2001:db8::1'],
    ['大写 UUID', VISITOR.toUpperCase()],
    ['非 v4 UUID', '2a9d93d6-29ac-1987-867d-876a44fe433f'],
    ['变体位不对', '2a9d93d6-29ac-4987-c67d-876a44fe433f'],
    ['任意文本', 'v_abc12345'],
    ['编码过的 UUID', encodeURIComponent(`<${VISITOR}>`)],
  ])('丢弃%s', (_label, value) => {
    expect(pvuvVisitorFromHeaders(new Headers({ cookie: `_pv_id=${value}` }))).toBeUndefined()
  })
})

describe('pvuvEventId', () => {
  it('不传键时每次随机，不依赖任何密钥', async () => {
    const id = await pvuvEventId('sign_up')
    expect(id).toMatch(/^[0-9a-f]{64}$/)
    expect(await pvuvEventId('sign_up')).not.toBe(id)
  })

  it('同一操作的随机键得到同一 id，不含原文；换事件名或键都不同', async () => {
    const key = '5f0c6c1e-4a52-4f1e-9d47-3d2b8a6e7c10'
    const id = await pvuvEventId('checkout_start', key)
    expect(id).toMatch(/^[0-9a-f]{64}$/)
    expect(id).not.toContain(key.slice(0, 8))
    expect(await pvuvEventId('checkout_start', key)).toBe(id)
    expect(await pvuvEventId('sign_up', key)).not.toBe(id)
    expect(await pvuvEventId('checkout_start', `${key.slice(0, -1)}1`)).not.toBe(id)
  })
})

const delivery: PvuvDelivery = {
  site: 'wtm9aiLj',
  visitorId: VISITOR,
  event: {
    name: 'checkout_start',
    id: 'a'.repeat(64),
    props: { plan: 'pack', amount: 900, currency: 'USD' },
    ts: 1_797_000_000_000,
  },
}

describe('parsePvuvQueueMessage', () => {
  it('放行约定字段，带上请求 id', () => {
    expect(parsePvuvQueueMessage({ v: 1, pvuv: delivery, requestId: 'req-1' })).toEqual({
      pvuv: delivery,
      requestId: 'req-1',
    })
  })

  it.each([
    ['访客 id 不合格', { ...delivery, visitorId: '203.0.113.7' }],
    ['site 不合格', { ...delivery, site: 'a/b' }],
    ['事件名不在约定内', { ...delivery, event: { ...delivery.event, name: 'pageview' } }],
    ['事件 id 是原始单号', { ...delivery, event: { ...delivery.event, id: 'checkout:cs_1' } }],
    ['已移除的事件', { ...delivery, event: { ...delivery.event, name: 'purchase' } }],
    ['属性不是平铺值', { ...delivery, event: { ...delivery.event, props: { a: { b: 1 } } } }],
    ['缺发生时间', { ...delivery, event: { ...delivery.event, ts: undefined } }],
  ])('%s时返回 null', (_label, pvuv) => {
    expect(parsePvuvQueueMessage({ v: 1, pvuv })).toBeNull()
  })

  it('其他队列消息返回 null', () => {
    expect(parsePvuvQueueMessage({ v: 1, deliveryId: 'x' })).toBeNull()
    expect(parsePvuvQueueMessage(null)).toBeNull()
  })
})

describe('sendPvuvServerEvent', () => {
  const reply = (status: number, body?: unknown) =>
    vi.fn(async (_url: string, _init?: RequestInit) =>
      body === undefined ? new Response(null, { status }) : Response.json(body, { status }),
    )

  it('只发 site、访客、固定 id、发生时间与约定属性，带只写令牌', async () => {
    const send = reply(200, { accepted: 1, duplicate: 0, rejected: [] })
    expect(
      await sendPvuvServerEvent('ingest-token', delivery, send as unknown as typeof fetch),
    ).toBe('delivered')
    const [url, init] = send.mock.calls[0] ?? []
    expect(url).toBe('https://api.pvuv.ai/v1/sites/wtm9aiLj/events')
    expect(new Headers(init?.headers).get('authorization')).toBe('Bearer ingest-token')
    expect(JSON.parse(String(init?.body))).toEqual({
      events: [
        {
          name: 'checkout_start',
          visitor_id: VISITOR,
          id: 'a'.repeat(64),
          props: { plan: 'pack', amount: 900, currency: 'USD' },
          ts: 1_797_000_000_000,
        },
      ],
    })
  })

  it.each([
    ['按 id 判为重复', reply(200, { accepted: 0, duplicate: 1, rejected: [] }), 'delivered'],
    [
      'HTTP 200 但逐条拒收',
      reply(200, { accepted: 0, duplicate: 0, rejected: [{ index: 0, error: 'bad name' }] }),
      'rejected',
    ],
    ['令牌无效 401', reply(401), 'rejected'],
    ['格式错误 400', reply(400), 'rejected'],
    ['限流 429', reply(429), 'retry'],
    ['服务端 503', reply(503), 'retry'],
    ['应答读不懂', vi.fn(async () => new Response('oops', { status: 200 })), 'retry'],
    ['应答没有确认', reply(200, {}), 'retry'],
    [
      '网络错误',
      vi.fn(async () => {
        throw new TypeError('fetch failed')
      }),
      'retry',
    ],
  ])('%s → %s', async (_label, send, expected) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(await sendPvuvServerEvent('t', delivery, send as unknown as typeof fetch)).toBe(expected)
  })
})
