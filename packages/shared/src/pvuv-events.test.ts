import { afterEach, describe, expect, it, vi } from 'vitest'
import { pvuvVisitorFromHeaders, sendPvuvServerEvent } from './pvuv-events.ts'

afterEach(() => vi.restoreAllMocks())

describe('pvuvVisitorFromHeaders', () => {
  it('只取 _pv_id，开了 DNT / GPC 或值不像访客 id 时不关联', () => {
    const cookie = 'a=1; _pv_id=v_abc12345; b=2'
    expect(pvuvVisitorFromHeaders(new Headers({ cookie }))).toBe('v_abc12345')
    expect(pvuvVisitorFromHeaders(new Headers({ cookie, 'sec-gpc': '1' }))).toBeUndefined()
    expect(pvuvVisitorFromHeaders(new Headers({ cookie, dnt: '1' }))).toBeUndefined()
    expect(pvuvVisitorFromHeaders(new Headers({ cookie: '_pv_id=short' }))).toBeUndefined()
    expect(
      pvuvVisitorFromHeaders(new Headers({ cookie: '_pv_id=a%3Cscript%3Ebbbbbbbb' })),
    ).toBeUndefined()
    expect(pvuvVisitorFromHeaders(new Headers())).toBeUndefined()
    expect(pvuvVisitorFromHeaders(undefined)).toBeUndefined()
  })
})

describe('sendPvuvServerEvent', () => {
  const target = { site: 'wtm9aiLj', token: 'ingest-token' }
  const event = {
    name: 'purchase',
    id: 'purchase:stripe:pi_1',
    props: { plan: 'pack', amount: 900, currency: 'USD' },
    revenue: 9,
    currency: 'USD',
  } as const

  it('按 pvuv 服务端事件格式发送：只带访客 id，不带 user_id', async () => {
    const send = vi.fn(async () => new Response('{}', { status: 200 }))
    expect(await sendPvuvServerEvent(target, 'v_abc12345', event, send)).toBe(true)
    expect(send).toHaveBeenCalledTimes(1)
    const [url, init] = send.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://api.pvuv.ai/v1/sites/wtm9aiLj/events')
    expect(init.headers).toMatchObject({ authorization: 'Bearer ingest-token' })
    expect(init.signal).toBeInstanceOf(AbortSignal)
    expect(JSON.parse(String(init.body))).toEqual({
      events: [
        {
          name: 'purchase',
          visitor_id: 'v_abc12345',
          id: 'purchase:stripe:pi_1',
          props: { plan: 'pack', amount: 900, currency: 'USD' },
          revenue: 9,
          currency: 'USD',
        },
      ],
    })
  })

  it('失败、超时都返回 false，不抛错', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const rejected = vi.fn(async () => {
      throw new Error('timeout')
    })
    expect(await sendPvuvServerEvent(target, 'v_abc12345', event, rejected)).toBe(false)
    const refused = vi.fn(async () => new Response('bad', { status: 403 }))
    expect(await sendPvuvServerEvent(target, 'v_abc12345', event, refused)).toBe(false)
  })
})
