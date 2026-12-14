// pvuv 服务端事件的 web 端入口（发送规则见 packages/shared/src/pvuv-events.ts）。
// 业务提交之后调用：解析与发送都放进本请求的后台任务（waitUntil），不阻塞响应，失败只记日志。
import { pvuvSite, resolvePlausibleSite } from '@headbopcreator/config'
import {
  analyticsDelivery,
  type Database,
  plan,
  planPrice,
  pvuvPaymentOf,
  pvuvVisitorFor,
} from '@headbopcreator/db'
import { log } from '@headbopcreator/shared/log'
import {
  type PvuvEventTarget,
  type PvuvServerEvent,
  pvuvVisitorFromHeaders,
  sendPvuvServerEvent,
} from '@headbopcreator/shared/pvuv-events'
import { eq } from 'drizzle-orm'
import { getWebRuntime, type WebRuntime } from '../../server/runtime.ts'
import { templateConfig } from '../../server/template-config.ts'

export interface PvuvServerEnv {
  readonly PVUV_SITE?: string | undefined
  readonly PVUV_SITES?: string | undefined
  readonly PVUV_INGEST_TOKEN?: string | undefined
}

/**
 * 与页面统计、爬虫上报同一个 site：PVUV_SITES 按访问域名选，未登记的域名用 PVUV_SITE；没有请求（付款回调）时用 PVUV_SITE。
 * 未配置 site 或只写令牌（本地、测试与 staging 都没有）时返回 null，什么都不发。
 */
export function pvuvEventTarget(
  env: PvuvServerEnv,
  host: string | null | undefined,
): PvuvEventTarget | null {
  const token = env.PVUV_INGEST_TOKEN?.trim()
  const configured = pvuvSite(templateConfig.features.analytics, env)
  if (!token || !configured) return null
  const site = host
    ? resolvePlausibleSite(configured.sites, configured.fallback, host)
    : configured.fallback
  return site ? { site, token } : null
}

export interface PvuvReport {
  /**
   * 触发事件的请求头：带来访客 Cookie 与访问域名；付款回调等没有浏览器的请求不传。
   * 可传函数（如 `() => getRequest().headers`），读取出错时同样不影响业务。
   */
  readonly headers?: Headers | (() => Headers) | undefined
  /**
   * 在后台解析出事件的主人与事件本身（查库在这里做，不占响应时间）；返回 null 不发。
   * event 省略时只记下访客 id（如 AI 提交时，供稍后的生成结算事件关联）。
   */
  readonly resolve: (db: Database) => Promise<PvuvResolved | null>
  readonly send?: typeof fetch
}

export interface PvuvResolved {
  readonly userId: string
  readonly event?: PvuvServerEvent
  /**
   * 同一事件 id 只发一次：发送前在 analytics_delivery 占位（与 Plausible 付款事件同一张表、不同前缀），
   * 发送失败时释放。同一笔付款可能经多个回调事件到达（apps/jobs/src/notifications/analytics.ts）。
   */
  readonly once?: boolean
}

/** 业务已提交后调用；从不抛错（运行时缺失、读请求头出错都静默跳过），也不等待发送完成。 */
export function reportPvuvEvent(report: PvuvReport): void {
  let runtime: WebRuntime
  try {
    runtime = getWebRuntime()
  } catch {
    // 没有请求运行时（预渲染、单元测试）：不统计
    return
  }
  try {
    startPvuvReport(runtime, report)
  } catch (error) {
    log.warn('analytics.pvuv_event_failed', { error })
  }
}

function startPvuvReport(runtime: WebRuntime, report: PvuvReport) {
  const headers = typeof report.headers === 'function' ? report.headers() : report.headers
  const target = pvuvEventTarget(runtime.config, headers?.get('host'))
  if (!target) return
  // 开了 DNT / GPC 的访客不进分析系统；回调类请求没有请求头，按已记下的访客关联
  if (headers && hasPrivacySignal(headers)) return
  const fromRequest = pvuvVisitorFromHeaders(headers)
  const task = (async () => {
    try {
      const resolved = await report.resolve(runtime.db)
      if (!resolved) return
      const visitorId = await pvuvVisitorFor(runtime.db, resolved.userId, fromRequest)
      const event = resolved.event
      if (!visitorId || !event) return
      const claim = resolved.once ? `pvuv:${event.id}` : null
      if (claim) {
        const claimed = await runtime.db
          .insert(analyticsDelivery)
          .values({ eventKey: claim })
          .onConflictDoNothing()
          .returning({ eventKey: analyticsDelivery.eventKey })
        if (!claimed.length) return
      }
      const sent = await sendPvuvServerEvent(target, visitorId, event, report.send)
      if (!sent && claim)
        await runtime.db.delete(analyticsDelivery).where(eq(analyticsDelivery.eventKey, claim))
    } catch (error) {
      log.warn('analytics.pvuv_event_failed', { error })
    }
  })()
  if (runtime.background) runtime.background.waitUntil(task)
}

function hasPrivacySignal(headers: Headers) {
  return headers.get('sec-gpc') === '1' || headers.get('dnt') === '1'
}

/** checkout_start：结账会话已建好；套餐键与金额（最小单位整数）从价格行读，不信任页面传值 */
export async function checkoutStartEvent(
  db: Database,
  input: { userId: string; planPriceId: string; idempotencyKey: string },
) {
  const [price] = await db
    .select({ plan: plan.key, amount: planPrice.amount, currency: planPrice.currency })
    .from(planPrice)
    .innerJoin(plan, eq(plan.id, planPrice.planId))
    .where(eq(planPrice.id, input.planPriceId))
    .limit(1)
  if (!price) return null
  return {
    userId: input.userId,
    event: {
      name: 'checkout_start',
      // 同一次购买操作的重试沿用同一个幂等键，pvuv 只记一次
      id: `checkout_start:${input.idempotencyKey}`,
      props: { plan: price.plan, amount: price.amount, currency: price.currency.toUpperCase() },
    },
  } satisfies PvuvResolved
}

/**
 * purchase：付款回调验签、去重并入账提交之后。按支付单读金额与套餐，退款或查不到不发；
 * 一次性购买归下单人，订阅续费归空间的代表所有者。id 用支付单号，重复回调与后台重放在 pvuv 也只记一次。
 */
export async function purchaseEvent(db: Database, provider: string, providerPaymentId: string) {
  const row = await pvuvPaymentOf(db, provider, providerPaymentId)
  if (!row) return null
  const currency = row.currency.toUpperCase()
  return {
    userId: row.userId,
    event: {
      name: 'purchase',
      id: `purchase:${provider}:${providerPaymentId}`,
      props: { ...(row.plan ? { plan: row.plan } : {}), amount: row.amount, currency },
      // 与 Plausible 付款事件同一换算（apps/jobs/src/notifications/analytics.ts）
      revenue: row.amount / 100,
      currency,
    },
    once: true,
  } satisfies PvuvResolved
}

/** 付款成功入账后（回调与后台重放共用）：同一支付单只算一次，见 purchaseEvent */
export function reportPvuvPurchase(provider: string, providerPaymentId: string) {
  reportPvuvEvent({ resolve: (db) => purchaseEvent(db, provider, providerPaymentId) })
}
