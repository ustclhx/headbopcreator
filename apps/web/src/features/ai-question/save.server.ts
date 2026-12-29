import { aiReferralPrompt, type Database } from '@headbopcreator/db'
import type { RateLimiter } from '@headbopcreator/platform'
import { AppError } from '@headbopcreator/shared'
import { templateConfig } from '../../server/template-config.ts'
import { scrubSecrets } from '../ai/feedback.ts'
import { rewritePvuvPath } from '../analytics/pvuv-rewrite.ts'
import type { AiQuestionInput } from './schema.ts'
import { PROMPT_MAX_LENGTH } from './source.ts'

const EMAIL = /[^\s@<>()]+@[^\s@<>()]+\.[^\s@<>()]+/g

/** 匿名入库：IP 只用作限流键，不写库；文字去密钥与邮箱，落地路径再按服务端规则脱敏一次 */
export async function saveAiQuestion(
  deps: { db: Database; rateLimiter: RateLimiter; clientIp: string | null },
  input: AiQuestionInput,
) {
  const { success } = await deps.rateLimiter.limit(
    'auth',
    `ai-question:ip:${deps.clientIp ?? 'unknown'}`,
  )
  if (!success) throw new AppError('RATE_LIMITED', 'Try again later', { status: 429 })
  await deps.db.insert(aiReferralPrompt).values({
    source: input.source,
    prompt: scrubSecrets(input.prompt).replace(EMAIL, '[REDACTED]').slice(0, PROMPT_MAX_LENGTH),
    landingPath: rewritePvuvPath(input.landing, { locales: templateConfig.i18n.locales }),
  })
}
