// 两款 AI 模型的 ai_model 行：上线初始化脚本（scripts/seed-headbop.ts）与集成测试共用。
// 提示词写在 params_schema 的 enum 里，用户改不了。
import { AI_MODES, AI_OPEN } from './models.ts'

const imageParam = {
  type: 'string',
  title: 'Image',
  format: 'file',
  'x-standard': { param: 'image' },
}
const promptParam = (prompt: string) => ({
  type: 'string',
  title: 'Prompt',
  enum: [prompt],
  default: prompt,
  'x-standard': { param: 'prompt' },
})

export const HEADBOP_MODEL_ROWS = [
  {
    ...base('avatar'),
    kind: 'image' as const,
    paramsSchema: {
      type: 'object',
      required: ['prompt', 'image_url'],
      additionalProperties: false,
      description:
        'Reference: https://fal.ai/models/fal-ai/flux-pro/kontext/api (checked 2026-12-14)',
      properties: {
        prompt: promptParam(AI_MODES.avatar.prompt),
        image_url: imageParam,
        output_format: { enum: ['png'], type: 'string', title: 'Format', default: 'png' },
      },
    },
  },
  {
    ...base('video'),
    kind: 'video' as const,
    paramsSchema: {
      type: 'object',
      required: ['prompt', 'image_url', 'duration'],
      additionalProperties: false,
      description:
        'Reference: https://fal.ai/models/fal-ai/minimax/hailuo-02-fast/image-to-video/api (checked 2026-12-14)',
      properties: {
        prompt: promptParam(AI_MODES.video.prompt),
        image_url: imageParam,
        duration: {
          enum: ['6'],
          type: 'string',
          title: 'Duration',
          default: '6',
          'x-standard': { param: 'duration' },
        },
        prompt_optimizer: {
          enum: [false],
          type: 'boolean',
          title: 'Prompt optimizer',
          default: false,
        },
      },
    },
  },
]

function base(mode: keyof typeof AI_MODES) {
  const item = AI_MODES[mode]
  return {
    key: item.modelKey,
    displayName: item.name,
    provider: item.provider,
    providerModelId: item.providerModelId,
    pricing: { mode: 'per_call', credits: item.credits, chargeOn: 'success' } as never,
    // AI 未开放时模型保持停用，重跑脚本不会把它打开
    enabled: AI_OPEN,
    sort: mode === 'avatar' ? 10 : 20,
  }
}
