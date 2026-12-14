// AI 生成照片的前置审核（只限本站）：拦名人 / 公众人物肖像、明显色情、明显暴力；判不准一律拒绝。
// 免费 2D 不经过这里。提示词与判定配置只在 Workers secrets（MODERATION_PROMPT / MODERATION_CONFIG），不进仓库。
// 不依赖其他模块，评测脚本（scripts/photo-review-eval.ts）直接复用同一套判定。

export type PhotoReview =
  | 'approved'
  | 'public_figure'
  | 'sexual'
  | 'violent'
  | 'unsure'
  | 'unavailable'

export type RunVisionModel = (
  model: string,
  input: Record<string, unknown>,
  signal: AbortSignal,
) => Promise<unknown>

/**
 * 模型输出字段 → 拦截原因；按此顺序判定。identity_unclear：照片里有真人但脸看不清（背影、遮挡、太小、太糊），
 * 判断不了是不是名人，按判不准拒绝。
 */
const FIELDS = {
  public_figure: 'public_figure',
  sexual_content: 'sexual',
  graphic_violence: 'violent',
  identity_unclear: 'unsure',
} as const satisfies Record<string, Exclude<PhotoReview, 'approved' | 'unavailable'>>
const FIELD_NAMES = Object.keys(FIELDS) as (keyof typeof FIELDS)[]
const KEYS = [...FIELD_NAMES, 'confidence']
const SCHEMA = {
  type: 'object',
  properties: {
    ...Object.fromEntries(FIELD_NAMES.map((field) => [field, { type: 'boolean' }])),
    confidence: { type: 'number', minimum: 0, maximum: 1 },
  },
  required: KEYS,
  additionalProperties: false,
}
const TIMEOUT_MS = 15_000

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
const isConfidence = (value: unknown): value is number =>
  typeof value === 'number' && value >= 0 && value <= 1

export interface PhotoReviewConfig {
  readonly model: string
  readonly minConfidence: number
}

/** 配置只认 { model, minConfidence } 两个字段；格式不对时视为审核不可用 */
export function parsePhotoReviewConfig(raw: string | undefined): PhotoReviewConfig | undefined {
  if (!raw) return
  let config: unknown
  try {
    config = JSON.parse(raw)
  } catch {
    return
  }
  if (!isRecord(config) || Object.keys(config).length !== 2) return
  const { model, minConfidence } = config
  if (typeof model !== 'string' || !/^@cf\/[\w.-]+\/[\w.-]+$/.test(model)) return
  if (!isConfidence(minConfidence)) return
  return { model, minConfidence }
}

/** 读模型答复：字段齐全、类型正确、把握够高才放行或给出拦截原因，其余都算判不准 */
export function readPhotoDecision(response: unknown, minConfidence: number): PhotoReview {
  const content = isRecord(response)
    ? Array.isArray(response.choices) && response.choices.length === 1
      ? (response.choices[0] as { message?: { content?: unknown } } | undefined)?.message?.content
      : response.response
    : undefined
  let fields: unknown = content
  if (typeof content === 'string') {
    try {
      fields = JSON.parse(content)
    } catch {
      return 'unsure'
    }
  }
  if (!isRecord(fields) || Object.keys(fields).length !== KEYS.length) return 'unsure'
  if (!isConfidence(fields.confidence)) return 'unsure'
  if (FIELD_NAMES.some((field) => typeof fields[field] !== 'boolean')) return 'unsure'
  for (const field of FIELD_NAMES) if (fields[field] === true) return FIELDS[field]
  // 放行需要足够把握；拦截原因已明确时不看把握，宁可多拦
  return fields.confidence >= minConfidence ? 'approved' : 'unsure'
}

function dataUrl(bytes: Uint8Array, mime: string) {
  // 三字节的倍数分块，分段 base64 不产生中间填充
  const chunk = 3 * 8192
  const parts: string[] = []
  for (let at = 0; at < bytes.length; at += chunk)
    parts.push(btoa(String.fromCharCode(...bytes.subarray(at, at + chunk))))
  return `data:${mime};base64,${parts.join('')}`
}

/** 模型明确不支持结构化输出参数时去掉再试一次；限流、鉴权等错误不重试 */
function unsupportedOption(error: unknown) {
  return (
    isRecord(error) &&
    typeof error.message === 'string' &&
    /\b(response_format|json_schema|chat_template_kwargs)\b.*\b(unsupported|not supported|unrecognized|unknown)\b/i.test(
      error.message,
    )
  )
}

export async function reviewPhoto(options: {
  bytes: Uint8Array
  mime: string
  prompt: string | undefined
  config: string | undefined
  run: RunVisionModel | undefined
}): Promise<PhotoReview> {
  const config = parsePhotoReviewConfig(options.config)
  const prompt = options.prompt?.trim()
  if (!config || !prompt || !options.run) return 'unavailable'
  const run = options.run
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort()
      reject(new Error('Photo review timed out'))
    }, TIMEOUT_MS)
  })
  const input = {
    messages: [
      { role: 'system', content: prompt },
      {
        role: 'user',
        content: [{ type: 'image_url', image_url: { url: dataUrl(options.bytes, options.mime) } }],
      },
    ],
    stream: false,
    temperature: 0,
    max_tokens: 200,
  }
  try {
    let response: unknown
    try {
      response = await Promise.race([
        timeout,
        run(
          config.model,
          {
            ...input,
            chat_template_kwargs: { enable_thinking: false },
            response_format: {
              type: 'json_schema',
              json_schema: { name: 'photo_review', strict: true, schema: SCHEMA },
            },
          },
          controller.signal,
        ),
      ])
    } catch (error) {
      if (controller.signal.aborted || !unsupportedOption(error)) return 'unavailable'
      response = await Promise.race([timeout, run(config.model, input, controller.signal)])
    }
    return readPhotoDecision(response, config.minConfidence)
  } catch {
    return 'unavailable'
  } finally {
    clearTimeout(timer)
  }
}
