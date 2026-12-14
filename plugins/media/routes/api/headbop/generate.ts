import { createFileRoute } from '@tanstack/react-router'
import { reportPvuvEvent } from '@web/features/analytics/pvuv-server.ts'
import { requireFileStorage } from '@web/features/files/runtime.ts'
import { getWebRuntime } from '@web/server/runtime.ts'
import { handleHeadbopSubmit } from '../../../src/web/media-tasks.ts'
import { getFileMediaHttpDeps } from '../../../src/web/runtime.ts'

// 站内 AI 生成的提交入口：照片校验、条款版本与幂等键见 handleHeadbopSubmit。
export const Route = createFileRoute('/api/headbop/generate')({
  server: {
    handlers: {
      POST: ({ request }) => {
        const runtime = getWebRuntime()
        const ai = runtime.ai?.available ? runtime.ai.value.workersAi : undefined
        return handleHeadbopSubmit(request, {
          ...getFileMediaHttpDeps(),
          storage: requireFileStorage(runtime),
          review: {
            prompt: runtime.config.MODERATION_PROMPT,
            config: runtime.config.MODERATION_CONFIG,
            // 绑定不接受中止信号；超时由审核自己的计时结束等待
            run: ai?.available ? (model, input) => ai.value.run(model, input) : undefined,
          },
          // 生成在 jobs 里结算、没有浏览器请求：提交时记下 pvuv 访客，ai_generate_done 才接得上漏斗
          onSubmitted: ({ userId }) =>
            reportPvuvEvent({ headers: request.headers, resolve: async () => ({ userId }) }),
        })
      },
    },
  },
})
