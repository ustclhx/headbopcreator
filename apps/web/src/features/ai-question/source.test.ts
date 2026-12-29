import { captureFirstTouch, encodeFirstTouch } from '@headbopcreator/shared/analytics'
import { describe, expect, it } from 'vitest'
import { aiReferral } from './source.ts'

const visit = (url: string, referrer = '') =>
  aiReferral(
    encodeFirstTouch(
      captureFirstTouch({ url: new URL(url, 'https://headbopcreator.com'), referrer }),
    ),
  )

describe('aiReferral', () => {
  it.each([
    ['https://chatgpt.com/', 'chatgpt'],
    ['https://chat.openai.com/c/1', 'chatgpt'],
    ['https://perplexity.ai/search', 'perplexity'],
    ['https://www.perplexity.ai/search', 'perplexity'],
    ['https://claude.ai/', 'claude'],
  ])('来源页 %s → %s', (referrer, source) => {
    expect(visit('/presets', referrer)).toEqual({ source, landing: '/presets' })
  })

  it.each([
    ['chatgpt.com', 'chatgpt'],
    ['ChatGPT', 'chatgpt'],
    ['perplexity', 'perplexity'],
    ['Perplexity.ai', 'perplexity'],
    ['CLAUDE', 'claude'],
    ['claude.ai', 'claude'],
  ])('utm_source=%s → %s', (utm, source) => {
    expect(visit(`/?utm_source=${utm}`)).toEqual({ source, landing: '/' })
  })

  it('utm 是别的值但来源页是助手时仍算', () => {
    expect(visit('/?utm_source=newsletter', 'https://claude.ai/')?.source).toBe('claude')
  })

  it.each([
    ['/', ''],
    ['/', 'https://www.google.com/'],
    ['/', 'https://chatgpt.com.example.net/'],
    ['/', 'https://notclaude.ai/'],
    ['/', 'https://openai.com/'],
    ['/?utm_source=google', ''],
    ['/?utm_source=constructor', ''],
  ])('非目标来源不算：%s 来自「%s」', (url, referrer) => {
    expect(visit(url, referrer)).toBeNull()
  })

  it('没有首触 Cookie 或内容损坏时不算', () => {
    for (const value of [null, undefined, '', 'broken']) expect(aiReferral(value)).toBeNull()
  })

  it('落地路径不带查询串，分享令牌已脱敏', () => {
    expect(visit('/s/sample/FakeShare-Token_00000001?x=1', 'https://chatgpt.com/')?.landing).toBe(
      '/s/:token',
    )
  })
})
