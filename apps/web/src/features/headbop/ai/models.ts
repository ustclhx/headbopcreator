// AI 模式的单一来源：模型 key、积分价、固定提示词与首页功能表都从这里取。
// 模型行（ai_model）由 scripts/seed-ai-models.ts 写入，提示词写在 params_schema 的 enum 里，用户改不了。

import { AI_CREDITS } from '../content.ts'

/**
 * AI 生成是否开放（服务端照片审核已上线并通过复核）。关上时首页 AI 卡与 /create 只显示暂不可用，
 * 生成接口返回 503，seed:headbop 也会把两个模型写成停用。
 */
export const AI_OPEN = true

/** 积分数的英文单复数 */
export function creditsText(count: number) {
  return count === 1 ? '1 credit' : `${count} credits`
}

/** 生成照片规则（条款「AI photos」一节）的版本；改规则时换新日期，旧页面提交会被要求重新同意 */
/** 照片每边最多的像素：浏览器上传前按它缩小（photo-prepare.ts），服务端解码时按它拒收（photo-decode.ts） */
export const HEADBOP_PHOTO_MAX_SIDE = 2048

export const HEADBOP_TERMS_VERSION = '2026-12-14'

export { AI_CONSENT } from '../content.ts'

export const AI_PHOTO_KEY = 'headbop:ai-photo'

export const AI_MODES = {
  avatar: {
    modelKey: 'headbop-avatar',
    credits: AI_CREDITS.avatar,
    name: 'AI 2D Avatar',
    short: '2D Avatar',
    line: 'Turn a photo into a flat 2D avatar, then make it headbop.',
    provider: 'fal',
    providerModelId: 'fal-ai/flux-pro/kontext',
    prompt:
      'Redraw this photo as a clean flat 2D cartoon avatar: bold dark outlines, simple flat colors, head and shoulders, facing forward, plain light background. Keep the hairstyle, face shape, glasses and clothing colors recognizable.',
  },
  video: {
    modelKey: 'headbop-video',
    credits: AI_CREDITS.video,
    name: 'AI Headbop Video',
    short: 'Headbop Video',
    line: 'Turn a photo into a 6-second silent headbop video (MP4).',
    provider: 'fal',
    providerModelId: 'fal-ai/minimax/hailuo-02-fast/image-to-video',
    prompt:
      'The person or character nods their head to a steady beat, bobbing up and down in a smooth rhythmic loop with a relaxed happy expression. The body stays mostly still, the camera does not move, and the background does not change. No text, no extra people.',
  },
} as const

export type AiMode = keyof typeof AI_MODES
