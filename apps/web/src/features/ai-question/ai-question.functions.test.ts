import { AppError } from '@headbopcreator/shared'
import { DrizzleQueryError } from 'drizzle-orm'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ values: vi.fn(), limit: vi.fn(), status: vi.fn() }))
vi.mock('../../server/runtime.ts', () => ({
  getWebRuntime: () => ({
    db: {
      insert: () => ({ values: mocks.values }),
      select: () => ({ from: () => ({ where: async () => [{ n: 0 }] }) }),
    },
    rateLimiter: { limit: mocks.limit },
    requestMeta: { clientIp: '192.0.2.1' },
  }),
}))
vi.mock('@tanstack/react-start/server', () => ({ setResponseStatus: mocks.status }))
vi.mock('@tanstack/react-start', () => ({
  createServerFn: () => ({
    inputValidator: () => ({ handler: (handler: unknown) => handler }),
  }),
}))

const { submitAiQuestion } = await import('./ai-question.functions.ts')
const PROMPT = 'my very private question'
const submit = () =>
  (submitAiQuestion as unknown as (input: { data: unknown }) => Promise<unknown>)({
    data: { source: 'chatgpt', prompt: PROMPT, landing: '/' },
  })
const errorLog = vi.spyOn(console, 'error').mockImplementation(() => {})

beforeEach(() => {
  mocks.values.mockReset().mockResolvedValue(undefined)
  mocks.limit.mockReset().mockResolvedValue({ success: true })
  mocks.status.mockReset()
})
afterEach(() => errorLog.mockClear())

describe('submitAiQuestion 回包', () => {
  it('成功只回 ok', async () => {
    expect(await submit()).toEqual({ ok: true })
    expect(mocks.status).not.toHaveBeenCalled()
  })

  it('写库失败：500 与固定错误码，回包和日志都不含提问原文与 SQL', async () => {
    const cause = Object.assign(new Error(`bad value ${PROMPT}`), { code: '23514' })
    mocks.values.mockRejectedValue(
      new DrizzleQueryError('insert into "ai_referral_prompt" ...', [PROMPT], cause),
    )
    const result = await submit()
    expect(result).toEqual({ ok: false, error: 'AI_QUESTION_UNAVAILABLE' })
    expect(mocks.status).toHaveBeenCalledWith(500)
    const logged = errorLog.mock.calls.flat().join('\n')
    expect(JSON.parse(logged)).toMatchObject({
      event: 'ai_question.save_failed',
      errorType: 'database_error',
      dbCode: '23514',
    })
    for (const output of [JSON.stringify(result), logged])
      expect(output).not.toMatch(/private question|insert into/i)
  })

  it('超过限流：429 与 RATE_LIMITED，不当作故障记日志', async () => {
    mocks.limit.mockResolvedValue({ success: false })
    expect(await submit()).toEqual({ ok: false, error: 'RATE_LIMITED' })
    expect(mocks.status).toHaveBeenCalledWith(429)
    expect(mocks.values).not.toHaveBeenCalled()
    expect(errorLog).not.toHaveBeenCalled()
  })

  it('限流能力不可用等其他业务异常同样只回固定错误码', async () => {
    mocks.limit.mockRejectedValue(
      new AppError('CAPABILITY_UNAVAILABLE', 'internal detail', { status: 503 }),
    )
    expect(await submit()).toEqual({ ok: false, error: 'AI_QUESTION_UNAVAILABLE' })
  })
})
