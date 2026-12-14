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
        // 要 PNG 时 fal 仍把结果标成 image/jpeg，实际文件是 PNG，转存按类型不符拒收；改要 JPEG，标注与文件一致
        output_format: { enum: ['jpeg'], type: 'string', title: 'Format', default: 'jpeg' },
        // fal 安全检查固定为默认档，用户与浏览器改不了（submit.server.ts 的 prepareHeadbopParams）
        safety_tolerance: { enum: ['2'], type: 'string', title: 'Safety tolerance', default: '2' },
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
        // fal 安全检查固定开启
        enable_safety_checker: {
          enum: [true],
          type: 'boolean',
          title: 'Safety checker',
          default: true,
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
