import { createServerFn } from '@tanstack/react-start'
import { getWebRuntime } from '../../server/runtime.ts'
import { saveAiQuestion } from './save.server.ts'
import { aiQuestionSchema } from './schema.ts'

/** 不需要登录：只写一行匿名记录，不返回任何数据 */
export const submitAiQuestion = createServerFn({ method: 'POST' })
  .inputValidator(aiQuestionSchema)
  .handler(async ({ data }) => {
    const { db, rateLimiter, requestMeta } = getWebRuntime()
    await saveAiQuestion({ db, rateLimiter, clientIp: requestMeta.clientIp }, data)
    return { ok: true }
  })
