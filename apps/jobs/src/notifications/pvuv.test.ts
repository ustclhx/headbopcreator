import type { Database } from '@headbopcreator/db'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const visitorFor = vi.hoisted(() => vi.fn())
vi.mock('@headbopcreator/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@headbopcreator/db')>()),
  pvuvVisitorFor: visitorFor,
}))

import { reportAiGenerateDone } from './pvuv.ts'

const env = { PVUV_SITE: 'wtm9aiLj', PVUV_INGEST_TOKEN: 'ingest-token' }
const db = {} as Database
const task = {
  id: '0190a000-0000-7000-8000-000000000001',
  userId: '0190a000-0000-7000-8000-0000000000aa',
  modelKey: 'headbop-video',
  creditsCharged: 30,
  status: 'succeeded' as const,
}

beforeEach(() => {
  visitorFor.mockReset()
  visitorFor.mockResolvedValue('v_visitor01')
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => vi.restoreAllMocks())

describe('reportAiGenerateDone', () => {
  it('生成成功结算后发一次：mode 与本次扣的积分，按任务 id 去重，不带用户 id', async () => {
    const send = vi.fn(async (_url: string, _init?: RequestInit) => new Response('{}'))
    await reportAiGenerateDone(env, db, task, send as unknown as typeof fetch)
    expect(send).toHaveBeenCalledTimes(1)
    const body = JSON.parse(String(send.mock.calls[0]?.[1]?.body))
    expect(body).toEqual({
      events: [
        {
          name: 'ai_generate_done',
          visitor_id: 'v_visitor01',
          id: `ai_generate_done:${task.id}`,
          props: { mode: 'video', credits: 30 },
        },
      ],
    })
    expect(JSON.stringify(body)).not.toContain(task.userId)
    expect(visitorFor).toHaveBeenCalledWith(db, task.userId)
  })

  it('未成功、不是首页 AI 模型、未配置令牌或拿不到访客时不发', async () => {
    const send = vi.fn(async () => new Response('{}'))
    await reportAiGenerateDone(env, db, { ...task, status: 'failed' }, send)
    await reportAiGenerateDone(env, db, { ...task, modelKey: 'other-image' }, send)
    await reportAiGenerateDone({ PVUV_SITE: 'wtm9aiLj' }, db, task, send)
    await reportAiGenerateDone({ PVUV_INGEST_TOKEN: 'ingest-token' }, db, task, send)
    visitorFor.mockResolvedValueOnce(null)
    await reportAiGenerateDone(env, db, task, send as unknown as typeof fetch)
    expect(send).not.toHaveBeenCalled()
  })

  it('发送失败不抛错', async () => {
    const send = vi.fn(async () => {
      throw new Error('timeout')
    })
    await expect(
      reportAiGenerateDone(env, db, task, send as unknown as typeof fetch),
    ).resolves.toBeUndefined()
  })
})
