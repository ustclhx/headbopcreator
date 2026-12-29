import { parseFirstTouch } from '@headbopcreator/shared/analytics'

export const AI_SOURCES = ['chatgpt', 'perplexity', 'claude'] as const
export type AiSource = (typeof AI_SOURCES)[number]

export const ASSISTANT_NAME: Record<AiSource, string> = {
  chatgpt: 'ChatGPT',
  perplexity: 'Perplexity',
  claude: 'Claude',
}

export const PROMPT_MAX_LENGTH = 500

/** 首触 Cookie 里的 utm_source（已转小写）或来源主机名 → 助手 */
const SOURCE_BY_NAME: ReadonlyMap<string, AiSource> = new Map([
  ['chatgpt', 'chatgpt'],
  ['chatgpt.com', 'chatgpt'],
  ['chat.openai.com', 'chatgpt'],
  ['perplexity', 'perplexity'],
  ['perplexity.ai', 'perplexity'],
  ['claude', 'claude'],
  ['claude.ai', 'claude'],
])

const lookup = (name: string | null) => SOURCE_BY_NAME.get(name?.replace(/^www\./, '') ?? '')

/**
 * 首次来源取自全站已有的首触 Cookie（analytics/track.ts 的 ensureFirstTouch）：只记第一次来访、不覆盖、
 * 落地路径已脱敏，DNT / GPC 访客没有它，也就不会被问到。
 */
export function aiReferral(
  firstTouch: string | null | undefined,
): { source: AiSource; landing: string } | null {
  const touch = parseFirstTouch(firstTouch)
  const source = touch && (lookup(touch.source) ?? lookup(touch.referrerHost))
  return source ? { source, landing: touch.landingPath } : null
}
