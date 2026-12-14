import { describe, expect, it, vi } from 'vitest'
import { parsePhotoReviewConfig, readPhotoDecision, reviewPhoto } from './photo-review.ts'

const CONFIG = JSON.stringify({ model: '@cf/fixture/vision-model', minConfidence: 0.7 })
const answer = (fields: Record<string, unknown>) => ({
  choices: [{ message: { content: JSON.stringify(fields) }, finish_reason: 'stop' }],
})
const clean = {
  public_figure: false,
  sexual_content: false,
  graphic_violence: false,
  identity_unclear: false,
}
const bytes = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0])

describe('AI 生成照片审核', () => {
  it('配置只认模型与放行把握两个字段', () => {
    expect(parsePhotoReviewConfig(CONFIG)).toEqual({
      model: '@cf/fixture/vision-model',
      minConfidence: 0.7,
    })
    for (const bad of [
      undefined,
      '',
      'not json',
      JSON.stringify({ model: '@cf/fixture/vision-model' }),
      JSON.stringify({ model: 'gpt', minConfidence: 0.7 }),
      JSON.stringify({ model: '@cf/fixture/vision-model', minConfidence: 2 }),
      JSON.stringify({ model: '@cf/fixture/vision-model', minConfidence: 0.7, extra: 1 }),
    ])
      expect(parsePhotoReviewConfig(bad)).toBeUndefined()
  })

  it('本人、儿童家庭照、宠物、卡通（三项都否、把握够）放行；名人、色情、暴力拦截', () => {
    expect(readPhotoDecision(answer({ ...clean, confidence: 0.9 }), 0.7)).toBe('approved')
    expect(readPhotoDecision(answer({ ...clean, public_figure: true, confidence: 0.4 }), 0.7)).toBe(
      'public_figure',
    )
    expect(
      readPhotoDecision(answer({ ...clean, sexual_content: true, confidence: 0.9 }), 0.7),
    ).toBe('sexual')
    expect(
      readPhotoDecision(answer({ ...clean, graphic_violence: true, confidence: 0.9 }), 0.7),
    ).toBe('violent')
    // 有真人但脸看不清，判断不了是不是名人
    expect(
      readPhotoDecision(answer({ ...clean, identity_unclear: true, confidence: 0.9 }), 0.7),
    ).toBe('unsure')
  })

  it('把握不够、字段缺失或多余、类型不对、答复不是 JSON 时判不准', () => {
    expect(readPhotoDecision(answer({ ...clean, confidence: 0.5 }), 0.7)).toBe('unsure')
    expect(readPhotoDecision(answer({ public_figure: false, confidence: 0.9 }), 0.7)).toBe('unsure')
    expect(readPhotoDecision(answer({ ...clean, minor: false, confidence: 0.9 }), 0.7)).toBe(
      'unsure',
    )
    expect(readPhotoDecision(answer({ ...clean, public_figure: 'no', confidence: 0.9 }), 0.7)).toBe(
      'unsure',
    )
    expect(readPhotoDecision({ choices: [{ message: { content: 'yes' } }] }, 0.7)).toBe('unsure')
    expect(readPhotoDecision(null, 0.7)).toBe('unsure')
    // Workers AI 的另一种返回形状
    expect(readPhotoDecision({ response: { ...clean, confidence: 0.9 } }, 0.7)).toBe('approved')
  })

  it('缺提示词、配置或模型绑定，或模型调用失败时审核不可用', async () => {
    const run = vi.fn(async () => answer({ ...clean, confidence: 0.9 }))
    const base = { bytes, mime: 'image/jpeg', prompt: 'review', config: CONFIG, run }
    expect(await reviewPhoto(base)).toBe('approved')
    expect(await reviewPhoto({ ...base, prompt: ' ' })).toBe('unavailable')
    expect(await reviewPhoto({ ...base, config: undefined })).toBe('unavailable')
    expect(await reviewPhoto({ ...base, run: undefined })).toBe('unavailable')
    expect(
      await reviewPhoto({
        ...base,
        run: async () => {
          throw new Error('rate limited')
        },
      }),
    ).toBe('unavailable')
  })

  it('模型不支持结构化输出参数时去掉参数再问一次', async () => {
    const run = vi
      .fn()
      .mockRejectedValueOnce(new Error('response_format is not supported'))
      .mockResolvedValueOnce(answer({ ...clean, confidence: 0.9 }))
    expect(
      await reviewPhoto({ bytes, mime: 'image/jpeg', prompt: 'review', config: CONFIG, run }),
    ).toBe('approved')
    expect(run).toHaveBeenCalledTimes(2)
    expect(run.mock.calls[1]?.[1]).not.toHaveProperty('response_format')
    expect(run.mock.calls[0]?.[0]).toBe('@cf/fixture/vision-model')
  })
})
