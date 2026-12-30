import { env } from 'cloudflare:workers'
import { createDb } from '@headbopcreator/db'
import { createCloudflareBackgroundTasks } from '@headbopcreator/platform/cloudflare'
import { registerAiChatSuite } from './fixtures/ai-chat.suite.ts'

registerAiChatSuite(createDb(env.HYPERDRIVE), {
  rateLimiter: { limit: async () => ({ success: true }) },
  background: () => {
    const promises: Promise<unknown>[] = []
    return {
      ...createCloudflareBackgroundTasks({
        waitUntil: (promise) => {
          promises.push(promise)
        },
      }),
      settled: () => Promise.all(promises),
    }
  },
})
