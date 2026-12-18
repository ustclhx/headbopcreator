import type { QueueMessage } from '@headbopcreator/platform'
import type { PvuvDelivery } from '@headbopcreator/shared/pvuv-events'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { deliverPvuv, PVUV_MAX_ATTEMPTS } from './pvuv.ts'

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => vi.restoreAllMocks())

describe('deliverPvuv（事件队列消费者）', () => {
  const delivery: PvuvDelivery = {
    site: 'wtm9aiLj',
    visitorId: '2a9d93d6-29ac-4987-867d-876a44fe433f',
    event: { name: 'sign_up', id: 'e'.repeat(64), props: { has_referral: false }, ts: 1 },
  }
  const message = (attempts: number) => ({
    id: 'm1',
    attempts,
    timestamp: new Date(),
    body: { v: 1, pvuv: delivery },
    ack: vi.fn(),
    retry: vi.fn(),
  })
  const reply = (status: number, body?: unknown) =>
    vi.fn(async () =>
      body === undefined ? new Response(null, { status }) : Response.json(body, { status }),
    ) as unknown as typeof fetch
  const deadLetters = () => ({ failed: vi.fn(async (m: QueueMessage<unknown>) => m.ack()) })

  it('接收或重复：确认', async () => {
    for (const body of [{ accepted: 1 }, { duplicate: 1 }]) {
      const m = message(1)
      await deliverPvuv(
        m as unknown as QueueMessage<unknown>,
        delivery,
        't',
        undefined,
        reply(200, body),
      )
      expect(m.ack).toHaveBeenCalledOnce()
      expect(m.retry).not.toHaveBeenCalled()
    }
  })

  it('保留日志动作与事件名，不记录访客、令牌、队列标识或拒收原文', async () => {
    for (const [name, status] of [
      ['sign_up', 200],
      ['checkout_start', 401],
      ['share_credit_granted', 503],
    ] as const) {
      const m = message(1)
      await deliverPvuv(
        m as unknown as QueueMessage<unknown>,
        { ...delivery, event: { ...delivery.event, name } },
        'private',
        undefined,
        reply(status, { rejected: [{ error: 'private' }] }),
      )
      const line = JSON.parse(vi.mocked(console.warn).mock.calls.at(-1)?.[0])
      expect(line).toEqual({
        level: 'warn',
        event: status === 503 ? 'analytics.pvuv_event_retry' : 'analytics.pvuv_event_rejected',
        eventName: name,
        ...(status === 200 ? { reason: 'rejected' } : { status }),
      })
    }
    await deliverPvuv(
      message(1) as unknown as QueueMessage<unknown>,
      delivery,
      'private',
      undefined,
      reply(200, { duplicate: 1 }),
    )
    expect(JSON.parse(vi.mocked(console.log).mock.calls.at(-1)?.[0])).toEqual({
      level: 'info',
      event: 'analytics.pvuv_delivered',
      eventName: 'sign_up',
    })
  })

  it('拒收（逐条 rejected 或 401）：确认、不重试、不进死信', async () => {
    for (const send of [
      reply(200, { accepted: 0, rejected: [{ index: 0, error: 'x' }] }),
      reply(401),
    ]) {
      const m = message(1)
      const dlq = deadLetters()
      await deliverPvuv(m as unknown as QueueMessage<unknown>, delivery, 't', dlq, send)
      expect(m.ack).toHaveBeenCalledOnce()
      expect(m.retry).not.toHaveBeenCalled()
      expect(dlq.failed).not.toHaveBeenCalled()
    }
  })

  it('5xx 与网络错误按队列退避重试，用尽后进死信', async () => {
    const m = message(1)
    await deliverPvuv(
      m as unknown as QueueMessage<unknown>,
      delivery,
      't',
      deadLetters(),
      reply(503),
    )
    expect(m.retry).toHaveBeenCalledWith({ delaySeconds: 30 })
    expect(m.ack).not.toHaveBeenCalled()
    const last = message(PVUV_MAX_ATTEMPTS)
    const dlq = deadLetters()
    const down = vi.fn(async () => {
      throw new TypeError('fetch failed')
    }) as unknown as typeof fetch
    await deliverPvuv(last as unknown as QueueMessage<unknown>, delivery, 't', dlq, down)
    expect(last.retry).not.toHaveBeenCalled()
    expect(dlq.failed).toHaveBeenCalledWith(last, {
      code: 'PVUV_DELIVERY_FAILED',
      retryable: true,
    })
  })

  it('没有令牌：确认丢弃，不发网络', async () => {
    const m = message(1)
    const send = reply(200, { accepted: 1 })
    await deliverPvuv(m as unknown as QueueMessage<unknown>, delivery, undefined, undefined, send)
    expect(send).not.toHaveBeenCalled()
    expect(m.ack).toHaveBeenCalledOnce()
  })
})
