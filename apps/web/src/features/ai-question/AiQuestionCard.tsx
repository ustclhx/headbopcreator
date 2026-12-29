import { FIRST_TOUCH_COOKIE, readCookie } from '@headbopcreator/shared/analytics'
import { Button, Textarea } from '@headbopcreator/ui'
import { type FormEvent, useEffect, useId, useState } from 'react'
import { m } from '../../paraglide/messages.js'
import { usePageLocale } from '../i18n/page-locale.ts'
import { ASSISTANT_NAME, aiReferral, PROMPT_MAX_LENGTH } from './source.ts'

export const AI_QUESTION_DONE_KEY = 'headbop-ai-question'
const THANKS_MS = 5000

/** 关闭或提交过就不再问；存储不可用时记不住，干脆不问 */
function pendingReferral() {
  try {
    if (localStorage.getItem(AI_QUESTION_DONE_KEY)) return null
  } catch {
    return null
  }
  return aiReferral(readCookie(document.cookie, FIRST_TOUCH_COOKIE))
}

function markDone() {
  try {
    localStorage.setItem(AI_QUESTION_DONE_KEY, '1')
  } catch {
    // 存储写满或被禁用：本页照常收起
  }
}

/**
 * 从 ChatGPT / Perplexity / Claude 来的访客做出结果后，选填一句当时怎么问的（免费导出与 /create 结果区共用）。
 * 只经 lazy.tsx 加载，内联显示，不弹窗、不抢焦点。
 */
export default function AiQuestionCard() {
  const locale = usePageLocale()
  const id = useId()
  const [referral] = useState(pendingReferral)
  const [prompt, setPrompt] = useState('')
  const [state, setState] = useState<'open' | 'sending' | 'failed' | 'thanks' | 'closed'>('open')
  useEffect(() => {
    if (state !== 'thanks') return
    const timer = setTimeout(() => setState('closed'), THANKS_MS)
    return () => clearTimeout(timer)
  }, [state])

  if (!referral || state === 'closed') return null
  if (state === 'thanks')
    return (
      <p role="status" className="rounded-xl border bg-background p-3 text-body">
        {m.ai_question_thanks({}, { locale })}
      </p>
    )

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!referral || !prompt.trim() || state === 'sending') return
    setState('sending')
    // 发送中可以关闭；关闭是终态，迟到的回包只能改「发送中」，不会让卡片重新出现
    const settle = (next: 'thanks' | 'failed') =>
      setState((current) => (current === 'sending' ? next : current))
    try {
      const { submitAiQuestion } = await import('./ai-question.functions.ts')
      const result = await submitAiQuestion({ data: { ...referral, prompt } })
      if (!result.ok) return settle('failed')
      markDone()
      settle('thanks')
    } catch {
      settle('failed')
    }
  }

  return (
    <form
      data-testid="ai-question"
      aria-labelledby={`${id}-title`}
      className="grid gap-2 rounded-xl border bg-background p-3"
      onSubmit={(event) => void submit(event)}
    >
      <div className="flex items-start justify-between gap-2">
        <label id={`${id}-title`} htmlFor={`${id}-prompt`} className="font-semibold">
          {m.ai_question_title({ assistant: ASSISTANT_NAME[referral.source] }, { locale })}
        </label>
        <Button
          type="button"
          variant="ghost"
          size="compact"
          data-testid="ai-question-close"
          aria-label={m.ai_question_close_label({}, { locale })}
          onClick={() => {
            markDone()
            setState('closed')
          }}
        >
          {m.ai_question_close({}, { locale })}
        </Button>
      </div>
      <p id={`${id}-note`} className="text-caption text-muted-foreground">
        {m.ai_question_note({}, { locale })}
      </p>
      <Textarea
        id={`${id}-prompt`}
        aria-describedby={`${id}-note`}
        placeholder={m.ai_question_placeholder({}, { locale })}
        maxLength={PROMPT_MAX_LENGTH}
        value={prompt}
        onChange={(event) => setPrompt(event.target.value)}
      />
      {state === 'failed' && (
        <p role="alert" className="text-caption text-destructive">
          {m.ai_question_error({}, { locale })}
        </p>
      )}
      <div className="flex items-center justify-between gap-2">
        <span className="text-caption text-muted-foreground tabular-nums">
          {m.ai_question_remaining({ count: PROMPT_MAX_LENGTH - prompt.length }, { locale })}
        </span>
        <Button
          type="submit"
          variant="outline"
          data-testid="ai-question-submit"
          disabled={!prompt.trim() || state === 'sending'}
          loading={state === 'sending'}
        >
          {m.ai_question_submit({}, { locale })}
        </Button>
      </div>
    </form>
  )
}
