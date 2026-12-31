// /create 的漏斗事件（docs/analytics.md §8）：从上传、提交到余额不足，看用户停在哪一步。
// 只发有限取值的阶段、原因码与模式；错误原文、文件与任务标识都不进属性。
import type { CreateFunnelEvents, GenerateFailReason } from '@headbopcreator/shared/analytics'
import { trackPvuvEvent } from '../../analytics/track.ts'
import { AiNetworkError, AiRequestError } from './client.ts'
import type { AiMode } from './models.ts'

/** 页面上显示为「积分不足」的服务端错误码（create-page.tsx 的 errorText） */
const PAYWALL_CODES: ReadonlySet<string> = new Set(['INSUFFICIENT_CREDITS', 'CREDIT_DEBT'])

const REASONS: Readonly<Record<string, GenerateFailReason>> = {
  FILE_TOO_LARGE: 'photo_invalid',
  FILE_TYPE_NOT_ALLOWED: 'photo_invalid',
  IMAGE_DIMENSIONS_TOO_LARGE: 'photo_invalid',
  FILE_NOT_READY: 'photo_invalid',
  RATE_LIMITED: 'rate_limited',
  STORAGE_QUOTA_EXCEEDED: 'storage_full',
  WORKSPACE_READ_ONLY: 'read_only',
  TERMS_NOT_ACCEPTED: 'terms_outdated',
  AI_UNAVAILABLE: 'ai_unavailable',
}

export function generateFailReason(error: unknown): GenerateFailReason {
  if (error instanceof AiNetworkError) return 'network'
  if (error instanceof AiRequestError) {
    // 审核拦截与审核服务不可用共用错误码，靠 422 / 503 区分（submit.server.ts 的 reviewHeadbopPhoto）
    if (error.code === 'PHOTO_BLOCKED')
      return error.status >= 500 ? 'moderation_unavailable' : 'moderation_rejected'
    const known = REASONS[error.code]
    if (known) return known
    if (error.status === 401) return 'signed_out'
    return error.status >= 500 ? 'server_error' : 'rejected'
  }
  // client.ts 对没有错误码的失败答复抛 AI_*_FAILED
  return error instanceof Error && error.message.startsWith('AI_') ? 'server_error' : 'unknown'
}

/** 服务端以余额不足拒收：页面重读余额后按结果记 paywall，不算生成失败 */
export function isPaywallError(error: unknown): boolean {
  return error instanceof AiRequestError && PAYWALL_CODES.has(error.code)
}

/** 断网时统计请求同样发不出去（f.js 只在 4 秒后重试一次），等恢复联网再发，否则断网的失败永远看不到 */
function whenOnline(send: () => void) {
  if (navigator.onLine === false) window.addEventListener('online', send, { once: true })
  else send()
}

/** 每次打开页面一份：余额不足只记一次，切换模式或服务端再次拒绝都不重复 */
export function createFunnel() {
  let paywalled = false
  /** bonusPending：验证邮箱就能领到赠送积分，与真正要付费的余额不足分开记 */
  function paywall(mode: AiMode, bonusPending: boolean) {
    if (paywalled) return
    paywalled = true
    trackPvuvEvent('paywall_view', {
      mode,
      reason: bonusPending ? 'unverified' : 'insufficient_credits',
    })
  }
  return {
    paywall,
    fail(mode: AiMode, stage: CreateFunnelEvents['generate_fail']['stage'], error: unknown) {
      const reason = generateFailReason(error)
      whenOnline(() => trackPvuvEvent('generate_fail', { mode, stage, reason }))
    },
  }
}
