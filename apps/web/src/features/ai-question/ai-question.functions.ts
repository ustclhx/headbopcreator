import { AppError, safeErrorSummary } from '@headbopcreator/shared'
import { log } from '@headbopcreator/shared/log'
import { createServerFn } from '@tanstack/react-start'
import { setResponseStatus } from '@tanstack/react-start/server'
import { getWebRuntime } from '../../server/runtime.ts'
import { saveAiQuestion } from './save.server.ts'
import { aiQuestionSchema } from './schema.ts'

export type AiQuestionResult =
  | { ok: true }
  | { ok: false; error: 'RATE_LIMITED' | 'AI_QUESTION_UNAVAILABLE' }

/**
 * 不需要登录：只写一行匿名记录。
 * 异常不能抛出边界：框架会把 message 发回浏览器，而数据库异常的 message 带 SQL 与访客写的原文。
 * 回包只有固定错误码，日志只记错误类型与 SQLSTATE。
 */
export const submitAiQuestion = createServerFn({ method: 'POST' })
  .inputValidator(aiQuestionSchema)
  .handler(async ({ data }): Promise<AiQuestionResult> => {
    try {
      const { db, rateLimiter, requestMeta } = getWebRuntime()
      await saveAiQuestion({ db, rateLimiter, clientIp: requestMeta.clientIp }, data)
      return { ok: true }
    } catch (error) {
      if (error instanceof AppError && error.code === 'RATE_LIMITED') {
        setResponseStatus(429)
        return { ok: false, error: 'RATE_LIMITED' }
      }
      log.error('ai_question.save_failed', safeErrorSummary(error))
      setResponseStatus(500)
      return { ok: false, error: 'AI_QUESTION_UNAVAILABLE' }
    }
  })
