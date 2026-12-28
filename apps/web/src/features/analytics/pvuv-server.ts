// pvuv 服务端事件的 web 端入口（规则见 packages/shared/src/pvuv-events.ts）。
// 业务提交之后调用：确认访客与账号、生成事件 id，放进 jobs 的事件队列；发送、重试与死信由 jobs 的消费者负责。
// 这里从不抛错，入队失败只记日志，不影响业务结果。
import { normalizeSiteHost, pvuvSite, resolvePlausibleSite } from '@headbopcreator/config'
import { type Database, plan, planPrice, pvuvCountedUser } from '@headbopcreator/db'
import { type CheckoutFailReason, readCookie } from '@headbopcreator/shared/analytics'
import { log, withRequestId } from '@headbopcreator/shared/log'
import {
  isPvuvSiteId,
  PVUV_VISITOR_COOKIE,
  type PvuvDelivery,
  type PvuvProps,
  type PvuvQueueMessage,
  type PvuvServerEventName,
  pvuvEventId,
  pvuvVisitorFromHeaders,
} from '@headbopcreator/shared/pvuv-events'
import { eq } from 'drizzle-orm'
import { getWebRuntime, type WebRuntime } from '../../server/runtime.ts'
import { templateConfig } from '../../server/template-config.ts'

/**
 * 注册时的访问域名，多站部署据此把 sign_up / 付款归到对应 site（docs/analytics.md §4）。
 * 按映射同一规则规范化；Host 可被伪造，jobs 只认映射中登记过的域名，这里只拒绝非域名值。
 */
export function signupHost(headers: Headers | undefined): string | undefined {
  const raw = headers?.get('host')
  if (!raw) return undefined
  const host = normalizeSiteHost(raw)
  return host.length <= 253 && /^[a-z0-9-]+(?:\.[a-z0-9-]+)*$/.test(host) ? host : undefined
}

// 欧盟最外围地区中法属六地使用独立代码，西葡岛屿由 ES、PT 覆盖。另含芬兰奥兰群岛 AX。
// https://oceans-and-fisheries.ec.europa.eu/coastal-communities/europes-outermost-regions_en （2026-12-18 核对）
// Cloudflare 的 XX、T1 均没有可用地区，按需明确同意处理。
// https://developers.cloudflare.com/fundamentals/reference/http-headers/#cf-ipcountry （2026-12-18 核对）
const optInCountries = new Set(
  'AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE IS LI NO GB CH GP GF MQ MF RE YT AX'.split(
    ' ',
  ),
)

export function pvuvAllowed(headers: Headers, meta: WebRuntime['requestMeta']): boolean {
  if (
    templateConfig.features.analytics === false ||
    headers.get('dnt') === '1' ||
    headers.get('sec-gpc') === '1'
  )
    return false
  const consent = readCookie(headers.get('cookie'), '_pv_c')
  if (consent !== null) return consent === '1'
  const { country, isEUCountry } = meta
  if (isEUCountry || !country || country === 'XX' || !/^[A-Z]{2}$/.test(country)) return false
  return !optInCountries.has(country)
}

type SkipReason =
  | 'invalid_host'
  | 'not_configured'
  | 'queue_unavailable'
  | 'ineligible'
  | 'visitor_missing'
  | 'visitor_deferred'
  | 'invalid_marker'
  | 'invalid_session'

// 鉴权中间件可能在日志上下文中附带身份；此处只统计固定分类。
export function pvuvSkipped(eventName: PvuvServerEventName, reason: SkipReason) {
  log.info('analytics.pvuv_skipped', {
    eventName,
    reason,
    userId: undefined,
    workspaceId: undefined,
  })
}

export interface PvuvDraft {
  readonly props: PvuvProps
  /**
   * 为这次操作生成的随机键（结账幂等键或注册补报键）：同一操作的重试得到同一事件 id。
   * 不传时事件 id 随机生成，只用于每次业务提交只调用一次的事件。规则见 pvuvEventId。
   */
  readonly onceKey?: string
}

async function pvuvMessage(
  target: { site: string; visitorId: string },
  name: PvuvServerEventName,
  draft: PvuvDraft,
): Promise<PvuvQueueMessage> {
  const delivery: PvuvDelivery = {
    site: target.site,
    visitorId: target.visitorId,
    event: {
      name,
      id: await pvuvEventId(name, draft.onceKey),
      props: draft.props,
      ts: Date.now(),
    },
  }
  return withRequestId({ v: 1, pvuv: delivery })
}

function runtimeOrNull(): WebRuntime | null {
  try {
    return getWebRuntime()
  } catch {
    // 没有请求运行时（预渲染、单元测试）：不统计
    return null
  }
}

export interface PvuvReport {
  readonly eventName: PvuvServerEventName
  readonly resumingSignUp?: boolean
  /** 触发事件的浏览器请求头（可传函数，读取出错时同样不影响业务） */
  readonly headers: Headers | (() => Headers) | undefined
  /** 事件的主人：测试账号、管理员、已注销账号不发 */
  readonly userId: string
  /** 在后台查库得出事件；返回 null 不发 */
  readonly draft: (db: Database) => Promise<PvuvDraft | null>
}

/**
 * 普通事件仍在后台查库并入队。登记和补报必须在响应前决定是否写入或清除 Cookie。
 * 只有签名与账号均有效、仍缺访客标识的补报才返回 waiting。
 */
export async function reportPvuvEvent(report: PvuvReport): Promise<'done' | 'waiting'> {
  const runtime = runtimeOrNull()
  if (!runtime) return 'done'
  const { eventName, resumingSignUp } = report
  const skip = (reason: SkipReason) => {
    pvuvSkipped(eventName, reason)
    return 'done' as const
  }
  const failed = () =>
    log.warn('analytics.pvuv_enqueue_failed', {
      eventName,
      userId: undefined,
      workspaceId: undefined,
    })
  try {
    const headers = typeof report.headers === 'function' ? report.headers() : report.headers
    if (!headers || !pvuvAllowed(headers, runtime.requestMeta)) return 'done'
    const visitorId = pvuvVisitorFromHeaders(headers)
    const host = signupHost(headers)
    if (!host) return skip('invalid_host')
    const configured = pvuvSite(templateConfig.features.analytics, runtime.config)
    const site = configured && resolvePlausibleSite(configured.sites, configured.fallback, host)
    if (!isPvuvSiteId(site) || !runtime.config.PVUV_INGEST_TOKEN?.trim())
      return skip('not_configured')
    const queue = runtime.eventsQueue
    if (!queue.available) return skip('queue_unavailable')
    if (!visitorId && eventName !== 'sign_up') return skip('visitor_missing')

    const task = (async () => {
      if (!(await pvuvCountedUser(runtime.db, report.userId))) return skip('ineligible')
      if (!visitorId) {
        if (resumingSignUp) {
          pvuvSkipped(eventName, 'visitor_missing')
          return readCookie(headers.get('cookie'), PVUV_VISITOR_COOKIE) === null
            ? ('waiting' as const)
            : ('done' as const)
        }
        // 共用队列入口也在没有 TanStack 路由的环境运行，只在注册写 Cookie 时加载请求上下文。
        const { deferSignUp } = await import('./pvuv-signup.server.ts')
        await deferSignUp(runtime.config.BETTER_AUTH_SECRET, report.userId)
        return skip('visitor_deferred')
      }
      const draft = await report.draft(runtime.db)
      if (draft) await queue.value.send(await pvuvMessage({ site, visitorId }, eventName, draft))
      return 'done' as const
    })()
    if (!visitorId || resumingSignUp) return await task
    const enqueue = task.catch(failed)
    runtime.background?.waitUntil(enqueue)
  } catch {
    failed()
  }
  return 'done'
}

/** 补报 Cookie 不保存入口或邀请码，不猜测这些属性。 */
export function signUpDraft(props?: {
  entry?: string | undefined
  hasReferral: boolean
}): PvuvDraft {
  return {
    props: props
      ? { ...(props.entry ? { entry: props.entry } : {}), has_referral: props.hasReferral }
      : {},
  }
}

/** checkout_start：结账会话已建好；套餐键与金额（最小单位整数）从价格行读，不信任页面传值 */
export async function checkoutStartDraft(
  db: Database,
  input: { planPriceId: string; idempotencyKey: string },
): Promise<PvuvDraft | null> {
  const [price] = await db
    .select({ plan: plan.key, amount: planPrice.amount, currency: planPrice.currency })
    .from(planPrice)
    .innerJoin(plan, eq(plan.id, planPrice.planId))
    .where(eq(planPrice.id, input.planPriceId))
    .limit(1)
  if (!price) return null
  return {
    // 同一次购买操作的重试沿用页面生成的同一个幂等键（随机 UUID），pvuv 只记一次
    onceKey: input.idempotencyKey,
    props: { plan: price.plan, amount: price.amount, currency: price.currency.toUpperCase() },
  }
}

const CHECKOUT_FAIL_BY_CODE: Readonly<Record<string, CheckoutFailReason>> = {
  BILLING_PRICE_UNAVAILABLE: 'price_unavailable',
  BILLING_PROVIDER_DISABLED: 'provider_unavailable',
  BILLING_PROVIDER_UNAVAILABLE: 'provider_unavailable',
  WORKSPACE_READ_ONLY: 'account_restricted',
  BILLING_OWNER_REQUIRED: 'account_restricted',
}

/** checkout_fail：结账会话没建成。套餐键从价格行读，错误码归成有限的原因码，不外发错误码与原文 */
export async function checkoutFailDraft(
  db: Database,
  input: { planPriceId: string; idempotencyKey: string; code: string },
): Promise<PvuvDraft> {
  const price = await checkoutStartDraft(db, input)
  return {
    onceKey: input.idempotencyKey,
    props: {
      reason: CHECKOUT_FAIL_BY_CODE[input.code] ?? 'session_failed',
      ...(price?.props.plan ? { plan: price.props.plan } : {}),
    },
  }
}

/** /buy 在结账之前失败：套餐键来自地址栏，只有库里真有这一档才带上 */
export async function buyFailDraft(
  db: Database,
  input: { plan: string; reason: CheckoutFailReason },
): Promise<PvuvDraft> {
  const [known] = await db
    .select({ plan: plan.key })
    .from(plan)
    .where(eq(plan.key, input.plan))
    .limit(1)
  return { props: { reason: input.reason, ...(known ? { plan: known.plan } : {}) } }
}
