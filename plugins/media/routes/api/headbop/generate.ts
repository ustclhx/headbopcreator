import { createFileRoute } from '@tanstack/react-router'
import { requireFileStorage } from '@web/features/files/runtime.ts'
import { getWebRuntime } from '@web/server/runtime.ts'
import { handleHeadbopSubmit } from '../../../src/web/media-tasks.ts'
import { getFileMediaHttpDeps } from '../../../src/web/runtime.ts'

// 站内 AI 生成的提交入口：照片校验、条款版本与幂等键见 handleHeadbopSubmit。
export const Route = createFileRoute('/api/headbop/generate')({
  server: {
    handlers: {
      POST: ({ request }) =>
        handleHeadbopSubmit(request, {
          ...getFileMediaHttpDeps(),
          storage: requireFileStorage(getWebRuntime()),
        }),
    },
  },
})
