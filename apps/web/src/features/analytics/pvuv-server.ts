// pvuv 服务端事件的 web 端入口（规则见 packages/shared/src/pvuv-events.ts）。
// 业务提交之后调用：确认访客与账号、派生事件 id，放进 jobs 的事件队列；发送、重试与死信由 jobs 的消费者负责。
// 这里从不抛错，入队失败只记日志，不影响业务结果。
import { pvuvSite, resolvePlausibleSite } from '@headbopcreator/config'
import {
  type Database,
  plan,
  planPrice,
  pvuvCountedUser,
  pvuvPaymentOf,
  pvuvVisitorOf,
  rememberPvuvVisitor,
} from '@headbopcreator/db'
import type { QueueProducer } from '@headbopcreator/platform'
import { log, withRequestId } from '@headbopcreator/shared/log'
import {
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

export interface PvuvServerEnv {
  readonly PVUV_SITE?: string | undefined
  readonly PVUV_SITES?: string | undefined
  readonly PVUV_INGEST_TOKEN?: string | undefined
  readonly BETTER_AUTH_SECRET?: string | undefined
}

type PvuvQueue = Pick<QueueProducer<unknown>, 'send'>

/** pvuv 已配置：有 site、只写令牌与派生事件 id 的密钥（本地、测试与 staging 都不配，什么都不发） */
function pvuvConfigured(env: PvuvServerEnv) {
  const configured = pvuvSite(templateConfig.features.analytics, env)
  return configured && env.PVUV_INGEST_TOKEN?.trim() && env.BETTER_AUTH_SECRET ? configured : null
}

/**
 * 本请求能关联到的 site 与访客。site 与页面统计、爬虫上报同一规则：PVUV_SITES 按访问域名选，
 * 未登记的域名用 PVUV_SITE（docs/analytics.md §8），都没有就不发。访客只用这次请求的有效 `_pv_id`，
 * 没有就不关联（不回落到历史关联）。
 */
export function pvuvRequestContext(
  env: PvuvServerEnv,
  headers: Headers | undefined,
): { site: string; visitorId: string } | null {
  const configured = pvuvConfigured(env)
  const host = headers?.get('host')
  if (!configured || !headers || !host) return null
  const site = resolvePlausibleSite(configured.sites, configured.fallback, host)
  const visitorId = pvuvVisitorFromHeaders(headers)
  return site && visitorId ? { site, visitorId } : null
}

export interface PvuvDraft {
  readonly name: PvuvServerEventName
  /** 本库内部标识（订单、任务、奖励流水、用户 id），只用来派生事件 id，不外发 */
  readonly internalId: string
  readonly props: PvuvProps
  readonly revenue?: number
  readonly currency?: string
}

async function pvuvDelivery(
  secret: string,
  target: { site: string; visitorId: string },
  draft: PvuvDraft,
): Promise<PvuvDelivery> {
  return {
    site: target.site,
    visitorId: target.visitorId,
    event: {
      name: draft.name,
      id: await pvuvEventId(secret, draft.name, draft.internalId),
      props: draft.props,
      ...(draft.revenue === undefined ? {} : { revenue: draft.revenue, currency: draft.currency }),
      ts: Date.now(),
    },
  }
}

async function enqueue(queue: PvuvQueue, delivery: PvuvDelivery) {
  await queue.send(withRequestId({ v: 1, pvuv: delivery } satisfies PvuvQueueMessage))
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
  /** 触发事件的浏览器请求头（可传函数，读取出错时同样不影响业务） */
  readonly headers: Headers | (() => Headers) | undefined
  /** 事件的主人：测试账号、管理员、已注销账号不发 */
  readonly userId: string
  /** 在后台查库得出事件；返回 null 不发 */
  readonly draft: (db: Database) => Promise<PvuvDraft | null>
  /** 同时记下本请求的 site 与访客，供之后没有浏览器的付款回调关联（只有结账用） */
  readonly remember?: boolean
}

/**
 * 有浏览器请求的服务端事件（sign_up、share_credit_granted、checkout_start）：业务已提交后调用。
 * 查库与入队放进本请求的后台任务，不占响应时间；从不抛错。
 */
export function reportPvuvEvent(report: PvuvReport): void {
  const runtime = runtimeOrNull()
  if (!runtime) return
  try {
    const headers = typeof report.headers === 'function' ? report.headers() : report.headers
    const target = pvuvRequestContext(runtime.config, headers)
    const secret = runtime.config.BETTER_AUTH_SECRET
    const queue = runtime.eventsQueue
    if (!target || !secret || !queue.available) return
    const task = (async () => {
      try {
        if (!(await pvuvCountedUser(runtime.db, report.userId))) return
        if (report.remember)
          await rememberPvuvVisitor(runtime.db, report.userId, target.site, target.visitorId)
        const draft = await report.draft(runtime.db)
        if (!draft) return
        await enqueue(queue.value, await pvuvDelivery(secret, target, draft))
      } catch (error) {
        log.warn('analytics.pvuv_enqueue_failed', { error })
      }
    })()
    if (runtime.background) runtime.background.waitUntil(task)
  } catch (error) {
    log.warn('analytics.pvuv_enqueue_failed', { error })
  }
}

/** sign_up：用户 id 只用来派生事件 id，同一账号无论重试几次都只记一次 */
export function signUpDraft(props: {
  userId: string
  entry?: string | undefined
  hasReferral: boolean
}): PvuvDraft {
  return {
    name: 'sign_up',
    internalId: props.userId,
    props: { ...(props.entry ? { entry: props.entry } : {}), has_referral: props.hasReferral },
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
    name: 'checkout_start',
    // 同一次购买操作的重试沿用同一个幂等键，pvuv 只记一次
    internalId: input.idempotencyKey,
    props: { plan: price.plan, amount: price.amount, currency: price.currency.toUpperCase() },
  }
}

/**
 * purchase：付款入账事务提交之后调用（回调与后台重放共用），直接入队、不等后台任务。
 * 付款回调没有浏览器请求：site 与访客取结账时记下的（pvuv_visitor），没有就不发。
 * 事件 id 由本库付款行 id 派生：重复回调、后台重放与队列重试都是同一个 id，由 pvuv 去重。
 * 从不抛错，调用方不需要再包一层。
 */
export async function enqueuePvuvPurchase(
  queue: PvuvQueue,
  provider: string,
  providerPaymentId: string,
): Promise<void> {
  const runtime = runtimeOrNull()
  if (!runtime) return
  try {
    const secret = runtime.config.BETTER_AUTH_SECRET
    if (!secret || !pvuvConfigured(runtime.config)) return
    const payment = await pvuvPaymentOf(runtime.db, provider, providerPaymentId)
    if (!payment) return
    const target = await pvuvVisitorOf(runtime.db, payment.userId)
    if (!target) return
    const currency = payment.currency.toUpperCase()
    await enqueue(
      queue,
      await pvuvDelivery(secret, target, {
        name: 'purchase',
        internalId: payment.id,
        props: {
          ...(payment.plan ? { plan: payment.plan } : {}),
          amount: payment.amount,
          currency,
        },
        // 与 Plausible 付款事件同一换算（apps/jobs/src/notifications/analytics.ts）
        revenue: payment.amount / 100,
        currency,
      }),
    )
  } catch (error) {
    log.warn('analytics.pvuv_enqueue_failed', { event: 'purchase', error })
  }
}

/** AI 生成随任务带进 Workflow 的关联：提交请求的 site、访客与派生好的事件 id */
export interface PvuvTaskContext {
  readonly site: string
  readonly visitorId: string
  readonly eventId: string
}

/**
 * AI 提交时调用：生成在 jobs 里结算、没有浏览器请求，ai_generate_done 用提交这次请求的访客，
 * 随 Workflow 参数保存（不读用户最近的访客）。不计入统计或没有有效访客时返回 undefined。从不抛错。
 */
export async function pvuvTaskContext(
  headers: Headers,
  userId: string,
  taskId: string,
): Promise<PvuvTaskContext | undefined> {
  const runtime = runtimeOrNull()
  if (!runtime) return undefined
  try {
    const target = pvuvRequestContext(runtime.config, headers)
    const secret = runtime.config.BETTER_AUTH_SECRET
    if (!target || !secret || !(await pvuvCountedUser(runtime.db, userId))) return undefined
    return { ...target, eventId: await pvuvEventId(secret, 'ai_generate_done', taskId) }
  } catch (error) {
    log.warn('analytics.pvuv_enqueue_failed', { event: 'ai_generate_done', error })
    return undefined
  }
}
