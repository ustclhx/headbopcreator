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
 * - 待确认的请求键按 工作区 + 模式 + 文件 分别保留：结果不确定（断网、超时、5xx）时留着，
 *   中间做了别的操作再回来重试同一组合，仍沿用它，服务端按键只建一个任务；
 * - 只有这一组合拿到任务或服务端确认拒收（4xx）才清掉它的键。
 */
export function createSubmitGate(newId: () => string = () => crypto.randomUUID()) {
  let busy = false
  const pending = new Map<string, SubmitAttempt>()
  return {
    async run<T>(
      prepare: () => Promise<{ workspaceId: string; mode: AiMode; fileId: string }>,
      send: (attempt: SubmitAttempt) => Promise<T>,
    ): Promise<T | undefined> {
      if (busy) return undefined
      busy = true
      try {
        const { workspaceId, mode, fileId } = await prepare()
        const slot = JSON.stringify([workspaceId, mode, fileId])
        const attempt = pending.get(slot) ?? { mode, fileId, requestId: newId() }
        pending.set(slot, attempt)
        try {
          const result = await send(attempt)
          pending.delete(slot)
          return result
        } catch (error) {
          if (isConfirmedRejection(error)) pending.delete(slot)
          throw error
        }
      } finally {
        busy = false
      }
    },
  }
}
