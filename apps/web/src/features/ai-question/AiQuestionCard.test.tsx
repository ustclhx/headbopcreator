// @vitest-environment happy-dom

import {
  captureFirstTouch,
  encodeFirstTouch,
  FIRST_TOUCH_COOKIE,
} from '@headbopcreator/shared/analytics'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { m } from '../../paraglide/messages.js'
import AiQuestionCard, { AI_QUESTION_DONE_KEY } from './AiQuestionCard.tsx'

const submitAiQuestion = vi.fn()
vi.mock('./ai-question.functions.ts', () => ({
  submitAiQuestion: (input: unknown) => submitAiQuestion(input),
}))

// Node 自带的 localStorage 未启用时会盖掉 happy-dom 的，这里用内存替身
const stored = new Map<string, string>()
const storage = {
  getItem: vi.fn((key: string) => stored.get(key) ?? null),
  setItem: (key: string, value: string) => void stored.set(key, value),
}
vi.stubGlobal('localStorage', storage)

function arriveFrom(referrer: string) {
  const touch = captureFirstTouch({ url: new URL('https://example.com/presets'), referrer })
  // biome-ignore lint/suspicious/noDocumentCookie: 测试直接写首触 Cookie
  document.cookie = `${FIRST_TOUCH_COOKIE}=${encodeFirstTouch(touch)}; path=/`
}

const card = () => screen.queryByTestId('ai-question')
const send = (text: string) => {
  fireEvent.change(screen.getByRole('textbox'), { target: { value: text } })
  fireEvent.click(screen.getByTestId('ai-question-submit'))
}

beforeEach(() => {
  stored.clear()
  submitAiQuestion.mockReset()
  arriveFrom('https://chatgpt.com/')
})
afterEach(cleanup)

describe('AiQuestionCard', () => {
  it('提交后感谢并记住，再挂载不再出现', async () => {
    submitAiQuestion.mockResolvedValue({ ok: true })
    const view = render(<AiQuestionCard />)
    expect(card()?.textContent).toContain(m.ai_question_title({ assistant: 'ChatGPT' }))
    expect(document.activeElement).toBe(document.body)
    send('headbop maker')
    expect((await screen.findByRole('status')).textContent).toBe(m.ai_question_thanks())
    expect(submitAiQuestion).toHaveBeenCalledWith({
      data: { source: 'chatgpt', landing: '/presets', prompt: 'headbop maker' },
    })
    expect(stored.has(AI_QUESTION_DONE_KEY)).toBe(true)
    view.unmount()
    render(<AiQuestionCard />)
    expect(card()).toBeNull()
  })

  it('关闭后不提交、不再出现', () => {
    const view = render(<AiQuestionCard />)
    fireEvent.click(screen.getByTestId('ai-question-close'))
    expect(card()).toBeNull()
    view.unmount()
    render(<AiQuestionCard />)
    expect(card()).toBeNull()
    expect(submitAiQuestion).not.toHaveBeenCalled()
  })

  it('提交失败保留文字，不记为已答', async () => {
    submitAiQuestion.mockRejectedValue(new Error('network'))
    render(<AiQuestionCard />)
    send('headbop maker')
    expect((await screen.findByRole('alert')).textContent).toBe(m.ai_question_error())
    expect((screen.getByRole('textbox') as HTMLTextAreaElement).value).toBe('headbop maker')
    expect(stored.has(AI_QUESTION_DONE_KEY)).toBe(false)
  })

  it('其他来源、或浏览器禁用存储时不出现', () => {
    arriveFrom('https://www.google.com/')
    const view = render(<AiQuestionCard />)
    expect(card()).toBeNull()
    view.unmount()
    arriveFrom('https://chatgpt.com/')
    storage.getItem.mockImplementationOnce(() => {
      throw new Error('blocked')
    })
    render(<AiQuestionCard />)
    expect(card()).toBeNull()
  })
})
