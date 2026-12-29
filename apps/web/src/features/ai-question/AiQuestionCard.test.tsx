// @vitest-environment happy-dom

import {
  captureFirstTouch,
  encodeFirstTouch,
  FIRST_TOUCH_COOKIE,
} from '@headbopcreator/shared/analytics'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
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

function pendingReply() {
  let resolve: (value: unknown) => void = () => {}
  let reject: (error: Error) => void = () => {}
  const promise = new Promise<unknown>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}
type Reply = ReturnType<typeof pendingReply>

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

  it('服务端回 ok: false 也按失败处理', async () => {
    submitAiQuestion.mockResolvedValue({ ok: false, error: 'RATE_LIMITED' })
    render(<AiQuestionCard />)
    send('headbop maker')
    expect((await screen.findByRole('alert')).textContent).toBe(m.ai_question_error())
    expect(stored.has(AI_QUESTION_DONE_KEY)).toBe(false)
  })

  it.each([
    ['回包 ok 为真', (r: Reply) => r.resolve({ ok: true })],
    ['失败回包', (r: Reply) => r.resolve({ ok: false, error: 'AI_QUESTION_UNAVAILABLE' })],
    ['断网', (r: Reply) => r.reject(new Error('network'))],
  ])('发送中关闭后，迟到的%s不再改界面', async (_name, settle) => {
    const reply = pendingReply()
    submitAiQuestion.mockReturnValue(reply.promise)
    const view = render(<AiQuestionCard />)
    send('headbop maker')
    await waitFor(() => expect(submitAiQuestion).toHaveBeenCalled())
    fireEvent.click(screen.getByTestId('ai-question-close'))
    expect(view.container.innerHTML).toBe('')
    await act(async () => {
      settle(reply)
      await reply.promise.catch(() => {})
    })
    expect(view.container.innerHTML).toBe('')
    expect(stored.has(AI_QUESTION_DONE_KEY)).toBe(true)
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
