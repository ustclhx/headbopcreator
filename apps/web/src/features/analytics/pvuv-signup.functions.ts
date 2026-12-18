import { createServerFn } from '@tanstack/react-start'
import { getRequest } from '@tanstack/react-start/server'
import { getWebRuntime } from '../../server/runtime.ts'
import { readRequestSession } from '../i18n/session.server.ts'
import { pvuvAllowed, pvuvSkipped, reportPvuvEvent, signUpDraft } from './pvuv-server.ts'
import { clearPendingSignUp, readPendingSignUp } from './pvuv-signup.server.ts'

export const resumePvuvSignUp = createServerFn({ method: 'POST' }).handler(async () => {
  const { headers } = getRequest()
  let waiting = false
  try {
    const runtime = getWebRuntime()
    if (!pvuvAllowed(headers, runtime.requestMeta)) return { waiting }
    const { config } = runtime
    const marker = await readPendingSignUp(config.BETTER_AUTH_SECRET, headers)
    if (!marker) {
      pvuvSkipped('sign_up', 'invalid_marker')
      return { waiting }
    }
    const current = await readRequestSession({ auth: runtime.auth, db: runtime.db, headers })
    if (current.session.impersonatedBy || current.user.id !== marker.userId) {
      pvuvSkipped('sign_up', 'invalid_session')
      return { waiting }
    }
    waiting =
      (await reportPvuvEvent({
        headers,
        eventName: 'sign_up',
        resumingSignUp: true,
        userId: marker.userId,
        draft: async () => ({ ...signUpDraft(), onceKey: marker.key }),
      })) === 'waiting'
    return { waiting }
  } catch {
    pvuvSkipped('sign_up', 'invalid_session')
    return { waiting }
  } finally {
    if (!waiting) clearPendingSignUp()
  }
})
