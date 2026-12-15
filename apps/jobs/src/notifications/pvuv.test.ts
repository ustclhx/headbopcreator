import type { AiTask } from '@headbopcreator/db'
import type { QueueMessage } from '@headbopcreator/platform'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { aiGenerateDoneDelivery, deliverPvuv, mediaSucceeded, PVUV_MAX_ATTEMPTS } from './pvuv.ts'

const pvuv = {
  site: 'wtm9aiLj',
  visitorId: '2a9d93d6-29ac-4987-867d-876a44fe433f',
  eventId: 'e'.repeat(64),
}
const task = {
  id: '019a0000-0000-7000-8000-000000000001',
  userId: '019a0000-0000-7000-8000-0000000000aa',
  modelKey: 'headbop-video',
  creditsCharged: 40,
  status: 'succeeded',
  finishedAt: new Date('2026-12-15T00:00:00Z'),
} as AiTask

beforeEach(() => {
  vi.spyOn(console, 'info').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => vi.restoreAllMocks())

describe('ai_generate_done', () => {
  it('成功的 headbop 任务：用提交时带来的 site、访客与事件 id，属性只有 mode 与本次积分', () => {
    expect(aiGenerateDoneDelivery(task, pvuv)).toEqual({
      site: 'wtm9aiLj',
      visitorId: pvuv.visitorId,
      event: {
        name: 'ai_generate_done',
        id: pvuv.eventId,
        props: { mode: 'video', credits: 40 },
        ts: Date.parse('2026-12-15T00:00:00Z'),
      },
    })
  })

  it('失败、非 headbop 模型或提交时没有关联都不发', () => {
    expect(aiGenerateDoneDelivery({ ...task, status: 'failed' }, pvuv)).toBeNull()
    expect(aiGenerateDoneDelivery({ ...task, modelKey: 'other-image' }, pvuv)).toBeNull()
    expect(aiGenerateDoneDelivery(task, undefined)).toBeNull()
  })

  it('mediaSucceeded 只入队、不发网络；没有令牌时什么都不做', async () => {
    const send = vi.fn(async () => {})
    await mediaSucceeded({ PVUV_INGEST_TOKEN: 't', EVENTS_QUEUE: { send } }, task, { pvuv })
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({ v: 1, pvuv: aiGenerateDoneDelivery(task, pvuv) }),
    )
    send.mockClear()
    await mediaSucceeded({ EVENTS_QUEUE: { send } }, task, { pvuv })
    expect(send).not.toHaveBeenCalled()
  })

  it('入队抛错交给调用它的 Workflow 步骤重试', async () => {
    const send = vi.fn(async () => {
      throw new Error('queue down')
    })
    await expect(
      mediaSucceeded({ PVUV_INGEST_TOKEN: 't', EVENTS_QUEUE: { send } }, task, { pvuv }),
    ).rejects.toThrow('queue down')
  })
})

describe('deliverPvuv（事件队列消费者）', () => {
  const delivery = aiGenerateDoneDelivery(task, pvuv) as NonNullable<
    ReturnType<typeof aiGenerateDoneDelivery>
  >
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
