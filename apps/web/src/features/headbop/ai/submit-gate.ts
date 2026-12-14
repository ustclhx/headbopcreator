import { AiRequestError } from './client.ts'
import type { AiMode } from './models.ts'

export interface SubmitAttempt {
  mode: AiMode
  fileId: string
  requestId: string
}

/** 确认拒收：服务端 4xx 答复，没建任务、没预扣积分，下次换新请求键 */
export function isConfirmedRejection(error: unknown): error is AiRequestError {
  return error instanceof AiRequestError && error.status >= 400 && error.status < 500
}

/**
 * 「生成」操作的提交闸：
 * - 同一时间只放行一次操作（同步加锁，React 状态还没更新时的连点也挡住），被挡的调用返回 undefined；
 * - 结果不确定（断网、超时、5xx）时保留请求键，同一模式和文件重试沿用它，服务端按键只建一个任务；
 * - 拿到任务 id 或服务端确认拒收（4xx）才换新键。
 */
export function createSubmitGate(newId: () => string = () => crypto.randomUUID()) {
  let busy = false
  let pending: SubmitAttempt | null = null
  return {
    async run<T>(
      prepare: () => Promise<{ mode: AiMode; fileId: string }>,
      send: (attempt: SubmitAttempt) => Promise<T>,
    ): Promise<T | undefined> {
      if (busy) return undefined
      busy = true
      try {
        const { mode, fileId } = await prepare()
        const attempt =
          pending?.mode === mode && pending.fileId === fileId
            ? pending
            : { mode, fileId, requestId: newId() }
        pending = attempt
        try {
          const result = await send(attempt)
          pending = null
          return result
        } catch (error) {
          if (isConfirmedRejection(error)) pending = null
          throw error
        }
      } finally {
        busy = false
      }
    },
  }
}
