// pvuv 服务端事件的 web 端入口（规则见 packages/shared/src/pvuv-events.ts）。
// 业务提交之后调用：确认访客与账号、生成事件 id，放进 jobs 的事件队列；发送、重试与死信由 jobs 的消费者负责。
// 这里从不抛错，入队失败只记日志，不影响业务结果。
import { pvuvSite, resolvePlausibleSite } from '@headbopcreator/config'
import { type Database, plan, planPrice, pvuvCountedUser } from '@headbopcreator/db'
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
}

/** pvuv 已配置：有 site 与只写令牌（本地、测试与 staging 都不配，什么都不发） */
function pvuvConfigured(env: PvuvServerEnv) {
  const configured = pvuvSite(templateConfig.features.analytics, env)
  return configured && env.PVUV_INGEST_TOKEN?.trim() ? configured : null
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
  readonly props: PvuvProps
  /**
   * 页面为这次操作生成的随机键（结账的幂等键）：同一操作的重试得到同一事件 id。
   * 不传时事件 id 随机生成，只用于每次业务提交只调用一次的事件。规则见 pvuvEventId。
   */
  readonly onceKey?: string
}

async function pvuvMessage(
  target: { site: string; visitorId: string },
  draft: PvuvDraft,
): Promise<PvuvQueueMessage> {
  const delivery: PvuvDelivery = {
    site: target.site,
    visitorId: target.visitorId,
    event: {
      name: draft.name,
      id: await pvuvEventId(draft.name, draft.onceKey),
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
  /** 触发事件的浏览器请求头（可传函数，读取出错时同样不影响业务） */
  readonly headers: Headers | (() => Headers) | undefined
  /** 事件的主人：测试账号、管理员、已注销账号不发 */
  readonly userId: string
  /** 在后台查库得出事件；返回 null 不发 */
  readonly draft: (db: Database) => Promise<PvuvDraft | null>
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
    const queue = runtime.eventsQueue
    if (!target || !queue.available) return
    const task = (async () => {
      try {
        if (!(await pvuvCountedUser(runtime.db, report.userId))) return
        const draft = await report.draft(runtime.db)
        if (!draft) return
        await queue.value.send(await pvuvMessage(target, draft))
      } catch (error) {
        log.warn('analytics.pvuv_enqueue_failed', { error })
      }
    })()
    if (runtime.background) runtime.background.waitUntil(task)
  } catch (error) {
    log.warn('analytics.pvuv_enqueue_failed', { error })
  }
}

/** sign_up：Better Auth 创建用户之后只调用一次（packages/auth/src/auth.ts 的 create.after），事件 id 随机 */
export function signUpDraft(props: {
  entry?: string | undefined
  hasReferral: boolean
}): PvuvDraft {
  return {
    name: 'sign_up',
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
    // 同一次购买操作的重试沿用页面生成的同一个幂等键（随机 UUID），pvuv 只记一次
    onceKey: input.idempotencyKey,
    props: { plan: price.plan, amount: price.amount, currency: price.currency.toUpperCase() },
  }
}
