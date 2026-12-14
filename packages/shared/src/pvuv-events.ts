// pvuv.ai 服务端事件（https://api.pvuv.ai/docs/server-events.md，2026-12-15 核对）。
// 注册、AI 生成、分享奖励、结账与付款在服务端提交后上报，与浏览器事件进同一个漏斗。
// 访客只用 pvuv 自己的 `_pv_id` Cookie 关联（不调用 identify、不发 user_id、邮箱或 IP）；拿不到就不发，
// pvuv 对两者都没有的事件会拒收。发送失败、超时只记日志，不影响业务。
import { readCookie } from './analytics.ts'
import { log } from './log.ts'

export const PVUV_EVENTS_ORIGIN = 'https://api.pvuv.ai'
/** f.js 写在本站的一方 Cookie（未设置 data-ns 时的默认名） */
export const PVUV_VISITOR_COOKIE = '_pv_id'
/** 上报只占后台时间：超时短，pvuv 慢时宁可丢一条 */
export const PVUV_EVENT_TIMEOUT_MS = 3000

/** 只收看起来是 pvuv 访客 id 的值：Cookie 可被改写，不把任意文本转发出去 */
const VISITOR_ID = /^[A-Za-z0-9_.-]{8,128}$/

export type PvuvServerEventName =
  | 'sign_up'
  | 'ai_generate_done'
  | 'share_credit_granted'
  | 'checkout_start'
  | 'purchase'

export interface PvuvServerEvent {
  readonly name: PvuvServerEventName
  /** 8–64 字符，同一真实事件固定不变：pvuv 丢弃同 id 的重复，重试与重复回调都安全 */
  readonly id: string
  /** 只放事件约定的字段，不放个人信息 */
  readonly props: Readonly<Record<string, string | number | boolean>>
  /** 主单位金额（29.00 而不是 2900），只有 purchase 带 */
  readonly revenue?: number
  readonly currency?: string
}

export interface PvuvEventTarget {
  readonly site: string
  readonly token: string
}

/**
 * 请求带来的 pvuv 访客 id。访客开了 DNT / GPC 时不关联（与浏览器端不加载 f.js、注册归因同一条隐私边界）；
 * 欧洲未同意的访客没有这个 Cookie，同样返回 undefined。
 */
export function pvuvVisitorFromHeaders(headers: Headers | null | undefined): string | undefined {
  if (!headers || headers.get('sec-gpc') === '1' || headers.get('dnt') === '1') return undefined
  const value = readCookie(headers.get('cookie'), PVUV_VISITOR_COOKIE)
  if (!value) return undefined
  let decoded: string
  try {
    decoded = decodeURIComponent(value)
  } catch {
    return undefined
  }
  return VISITOR_ID.test(decoded) ? decoded : undefined
}

/** 发送一条服务端事件，返回是否被 pvuv 接受（2xx）。从不抛错。 */
export async function sendPvuvServerEvent(
  target: PvuvEventTarget,
  visitorId: string,
  event: PvuvServerEvent,
  send: typeof fetch = fetch,
): Promise<boolean> {
  try {
    const response = await send(
      `${PVUV_EVENTS_ORIGIN}/v1/sites/${encodeURIComponent(target.site)}/events`,
      {
        method: 'POST',
        headers: { authorization: `Bearer ${target.token}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          events: [
            {
              name: event.name,
              visitor_id: visitorId,
              id: event.id.slice(0, 64),
              props: event.props,
              ...(event.revenue === undefined
                ? {}
                : { revenue: event.revenue, currency: event.currency }),
            },
          ],
        }),
        signal: AbortSignal.timeout(PVUV_EVENT_TIMEOUT_MS),
      },
    )
    await response.body?.cancel()
    if (response.ok) return true
    log.warn('analytics.pvuv_event_failed', { event: event.name, status: response.status })
    return false
  } catch {
    // 不透传异常文本（可能含地址），只记事件名
    log.warn('analytics.pvuv_event_failed', { event: event.name })
    return false
  }
}
