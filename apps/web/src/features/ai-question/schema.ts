import { z } from 'zod'
import { AI_SOURCES, PROMPT_MAX_LENGTH } from './source.ts'

export const aiQuestionSchema = z.strictObject({
  source: z.enum(AI_SOURCES),
  prompt: z.string().trim().min(1).max(PROMPT_MAX_LENGTH),
  /** 只收站内路径，不带查询串与 hash */
  landing: z
    .string()
    .max(200)
    .regex(/^\/[^?#]*$/),
})
export type AiQuestionInput = z.infer<typeof aiQuestionSchema>
