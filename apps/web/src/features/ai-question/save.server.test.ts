import { aiReferralPrompt, type Database } from '@headbopcreator/db'
import { describe, expect, it, vi } from 'vitest'
import { AI_QUESTION_DAILY_CAP, saveAiQuestion } from './save.server.ts'
import { aiQuestionSchema } from './schema.ts'

const valid = { source: 'chatgpt', prompt: 'free headbop gif maker', landing: '/presets' } as const

describe('aiQuestionSchema', () => {
  it('去首尾空白', () => {
    expect(aiQuestionSchema.parse({ ...valid, prompt: '  hi \n' }).prompt).toBe('hi')
    expect(aiQuestionSchema.safeParse({ ...valid, prompt: 'x'.repeat(500) }).success).toBe(true)
  })
  it.each([
    { source: 'google' },
    { prompt: '   ' },
    { prompt: 'x'.repeat(501) },
    { landing: 'presets' },
    { landing: 'https://example.com/' },
    { landing: '/?token=1' },
    { landing: '/#a' },
    { landing: `/${'x'.repeat(200)}` },
    { userId: 'extra' },
  ])('拒绝 %j', (patch) => {
    expect(aiQuestionSchema.safeParse({ ...valid, ...patch }).success).toBe(false)
  })
})

function deps(success = true, today = 0) {
  const values = vi.fn().mockResolvedValue(undefined)
  const insert = vi.fn(() => ({ values }))
  const where = vi.fn().mockResolvedValue([{ n: today }])
  const select = vi.fn(() => ({ from: () => ({ where }) }))
  const limit = vi.fn().mockResolvedValue({ success })
  return {
    values,
    insert,
    limit,
    deps: {
      db: { insert, select } as unknown as Database,
      rateLimiter: { limit },
      clientIp: '192.0.2.1',
    },
  }
}

describe('saveAiQuestion', () => {
  it('只写来源、文字与落地路径，IP 只作限流键', async () => {
    const t = deps()
    await saveAiQuestion(t.deps, valid)
    expect(t.limit).toHaveBeenCalledWith('auth', 'ai-question:ip:192.0.2.1')
    expect(t.insert).toHaveBeenCalledWith(aiReferralPrompt)
    expect(t.values).toHaveBeenCalledWith({
      source: 'chatgpt',
      prompt: valid.prompt,
      landingPath: '/presets',
    })
  })

  it('去掉密钥与邮箱，脱敏后不超过 500 字符；绕过页面直接提交的落地路径也脱敏', async () => {
    const t = deps()
    await saveAiQuestion(t.deps, {
      ...valid,
      prompt: `mail me at jane@example.com, password=hunter2 ${'token=a '.repeat(55)}`,
      landing: '/s/sample/FakeShare-Token_00000001',
    })
    const row = t.values.mock.calls[0]?.[0]
    expect(row.prompt).not.toMatch(/jane|example\.com|hunter2|token=/)
    expect(row.prompt.length).toBeLessThanOrEqual(500)
    expect(row.landingPath).toBe('/s/:token')
  })

  it('超过限流时返回 429，不写库', async () => {
    const t = deps(false)
    await expect(saveAiQuestion(t.deps, valid)).rejects.toMatchObject({
      code: 'RATE_LIMITED',
      status: 429,
    })
    expect(t.insert).not.toHaveBeenCalled()
  })

  it('全站当天已满上限时返回 429，不写库；差一条时仍可写', async () => {
    const full = deps(true, AI_QUESTION_DAILY_CAP)
    await expect(saveAiQuestion(full.deps, valid)).rejects.toMatchObject({
      code: 'RATE_LIMITED',
      status: 429,
    })
    expect(full.insert).not.toHaveBeenCalled()
    const almost = deps(true, AI_QUESTION_DAILY_CAP - 1)
    await saveAiQuestion(almost.deps, valid)
    expect(almost.insert).toHaveBeenCalledOnce()
  })
})
