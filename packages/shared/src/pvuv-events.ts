// pvuv.ai 服务端事件（https://api.pvuv.ai/docs/server-events.md，2026-12-15 核对）。
// 注册、AI 生成、分享奖励、结账与付款在业务提交后由 web 放进 jobs 的事件队列，jobs 的消费者发送；
// 失败按队列重试，超过次数进死信。访客只用 pvuv 自己的 `_pv_id` Cookie 关联（不调用 identify、
// 不发 user_id、邮箱或 IP）；拿不到就不发。事件 id 由内部标识经 HMAC 派生，原始单号不外发。
import { readCookie } from './analytics.ts'
import { log } from './log.ts'

export const PVUV_EVENTS_ORIGIN = 'https://api.pvuv.ai'
/** f.js 写在本站的一方 Cookie（未设置 data-ns 时的默认名） */
export const PVUV_VISITOR_COOKIE = '_pv_id'
/** 单次发送的超时；超时按网络错误交给队列重试 */
export const PVUV_EVENT_TIMEOUT_MS = 5000

/**
 * f.js 生成访客 id 的格式：crypto.randomUUID()，不支持时按 RFC 4122 v4 自行生成，都是小写 UUID v4
 * （https://www.pvuv.ai/f.js，2026-12-15 核对）。Cookie 可被改写，其他值（含 IP 原文）一律丢弃。
 */
const VISITOR_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
/** pvuv 的 site id：公开值，只含字母数字 */
const SITE_ID = /^[A-Za-z0-9_-]{1,64}$/
const EVENT_ID = /^[0-9a-f]{64}$/
const CURRENCY = /^[A-Z]{3}$/

export const PVUV_SERVER_EVENTS = [
  'sign_up',
  'ai_generate_done',
  'share_credit_granted',
  'checkout_start',
  'purchase',
] as const
export type PvuvServerEventName = (typeof PVUV_SERVER_EVENTS)[number]

export type PvuvProps = Readonly<Record<string, string | number | boolean>>

export interface PvuvServerEvent {
  readonly name: PvuvServerEventName
  /** pvuvEventId 派生的 64 位十六进制：同一业务事件固定不变，pvuv 丢弃同 id 的重复 */
  readonly id: string
  /** 只放事件约定的字段，不放个人信息 */
  readonly props: PvuvProps
  /** 主单位金额（29.00 而不是 2900），只有 purchase 带 */
  readonly revenue?: number
  readonly currency?: string
  /** 业务发生时间（Unix 毫秒）：队列重试晚到时仍记在发生的时刻 */
  readonly ts: number
}

/** 事件随 site 与访客一起进队列；令牌只在 jobs 的消费者里 */
export interface PvuvDelivery {
  readonly site: string
  readonly visitorId: string
  readonly event: PvuvServerEvent
}

export interface PvuvQueueMessage {
  readonly v: 1
  readonly pvuv: PvuvDelivery
  readonly requestId?: string
}

export function isPvuvVisitorId(value: unknown): value is string {
  return typeof value === 'string' && VISITOR_ID.test(value)
}

export function isPvuvSiteId(value: unknown): value is string {
  return typeof value === 'string' && SITE_ID.test(value)
}

/**
 * 请求带来的 pvuv 访客 id。访客开了 DNT / GPC 时不关联（与浏览器端不加载 f.js、注册归因同一条隐私边界）；
 * 欧洲未同意的访客没有这个 Cookie，同样返回 undefined。
 */
export function pvuvVisitorFromHeaders(headers: Headers | null | undefined): string | undefined {
  if (!headers || headers.get('sec-gpc') === '1' || headers.get('dnt') === '1') return undefined
  const value = readCookie(headers.get('cookie'), PVUV_VISITOR_COOKIE)
  return isPvuvVisitorId(value) ? value : undefined
}

/**
 * 事件 id：HMAC-SHA256(服务端密钥, `事件名:内部标识`) 的十六进制。内部标识是订单、任务、奖励流水等本库的 id；
 * 回调重放、后台重放、队列重试得到同一个值，由 pvuv 去重；不可逆，外部拿不到原始单号与用户 id。
 */
export async function pvuvEventId(
  secret: string,
  name: PvuvServerEventName,
  internalId: string,
): Promise<string> {
  const encoder = new TextEncoder()
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const mac = await crypto.subtle.sign('HMAC', key, encoder.encode(`pvuv:${name}:${internalId}`))
  return Array.from(new Uint8Array(mac), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

/** 队列消息的边界校验：只放行约定字段，其他消息返回 null */
export function parsePvuvQueueMessage(
  value: unknown,
): { pvuv: PvuvDelivery; requestId?: string } | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const message = value as Record<string, unknown>
  if (message.v !== 1 || !message.pvuv || typeof message.pvuv !== 'object') return null
  const input = message.pvuv as Record<string, unknown>
  const event = input.event as Record<string, unknown> | null | undefined
  if (!isPvuvSiteId(input.site) || !isPvuvVisitorId(input.visitorId) || !event) return null
  if (
    !PVUV_SERVER_EVENTS.includes(event.name as PvuvServerEventName) ||
    typeof event.id !== 'string' ||
    !EVENT_ID.test(event.id) ||
    typeof event.ts !== 'number' ||
    !Number.isSafeInteger(event.ts) ||
    !event.props ||
    typeof event.props !== 'object' ||
    Array.isArray(event.props)
  )
    return null
  const props: Record<string, string | number | boolean> = {}
  for (const [key, prop] of Object.entries(event.props)) {
    if (typeof prop !== 'string' && typeof prop !== 'number' && typeof prop !== 'boolean')
      return null
    props[key] = prop
  }
  const revenue =
    typeof event.revenue === 'number' &&
    Number.isFinite(event.revenue) &&
    typeof event.currency === 'string' &&
    CURRENCY.test(event.currency)
      ? { revenue: event.revenue, currency: event.currency }
      : {}
  return {
    pvuv: {
      site: input.site,
      visitorId: input.visitorId,
      event: {
        name: event.name as PvuvServerEventName,
        id: event.id,
        props,
        ts: event.ts,
        ...revenue,
      },
    },
    ...(typeof message.requestId === 'string' && /^[\w-]{1,64}$/.test(message.requestId)
      ? { requestId: message.requestId }
      : {}),
  }
}

/**
 * delivered：pvuv 接收或按 id 判为重复；rejected：pvuv 拒收（逐条 rejected、或 4xx 如令牌、格式错误），
 * 重发也不会成功，不重试；retry：网络错误、超时、429、5xx 或无法读懂的应答，交给队列重试。
 */
export type PvuvSendResult = 'delivered' | 'rejected' | 'retry'

/** 发送一条服务端事件，按 pvuv 应答正文判断结果。从不抛错。 */
export async function sendPvuvServerEvent(
  token: string,
  delivery: PvuvDelivery,
  send: typeof fetch = fetch,
): Promise<PvuvSendResult> {
  const { event } = delivery
  let response: Response
  try {
    response = await send(
      `${PVUV_EVENTS_ORIGIN}/v1/sites/${encodeURIComponent(delivery.site)}/events`,
      {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          events: [
            {
              name: event.name,
              visitor_id: delivery.visitorId,
              id: event.id,
              props: event.props,
              ts: event.ts,
              ...(event.revenue === undefined
                ? {}
                : { revenue: event.revenue, currency: event.currency }),
            },
          ],
        }),
        signal: AbortSignal.timeout(PVUV_EVENT_TIMEOUT_MS),
      },
    )
  } catch {
    // 不透传异常文本（可能含地址），只记事件名
    log.warn('analytics.pvuv_event_retry', { event: event.name, reason: 'network' })
    return 'retry'
  }
  if (!response.ok) {
    await response.body?.cancel()
    const retry = response.status >= 500 || response.status === 408 || response.status === 429
    log.warn(retry ? 'analytics.pvuv_event_retry' : 'analytics.pvuv_event_rejected', {
      event: event.name,
      status: response.status,
    })
    return retry ? 'retry' : 'rejected'
  }
  let body: { accepted?: unknown; duplicate?: unknown; rejected?: unknown }
  try {
    body = (await response.json()) as typeof body
  } catch {
    log.warn('analytics.pvuv_event_retry', { event: event.name, reason: 'unreadable_response' })
    return 'retry'
  }
  if (Number(body?.accepted) > 0 || Number(body?.duplicate) > 0) return 'delivered'
  if (Array.isArray(body?.rejected) && body.rejected.length > 0) {
    const [first] = body.rejected as { error?: unknown }[]
    log.warn('analytics.pvuv_event_rejected', {
      event: event.name,
      error: typeof first?.error === 'string' ? first.error.slice(0, 200) : 'unknown',
    })
    return 'rejected'
  }
  log.warn('analytics.pvuv_event_retry', { event: event.name, reason: 'unconfirmed' })
  return 'retry'
}
