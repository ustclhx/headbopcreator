// pvuv 服务端事件的 jobs 端（规则见 packages/shared/src/pvuv-events.ts；web 端入队见 apps/web/src/features/analytics/pvuv-server.ts）。
// 1. 媒体 Workflow 结算成功后，把 ai_generate_done 放进事件队列：site、访客与事件 id 是提交请求时随参数带来的。
// 2. 事件队列的消费者（queues/billing.ts）用只写令牌发送，按结果确认、重试或进死信。
import type { AiTask } from '@headbopcreator/db'
import type { DeadLetterSink, QueueMessage, QueueProducer } from '@headbopcreator/platform'
import { log, withRequestId } from '@headbopcreator/shared/log'
import {
  type PvuvDelivery,
  type PvuvQueueMessage,
  sendPvuvServerEvent,
} from '@headbopcreator/shared/pvuv-events'

/**
 * 首页 AI 模式与模型键（apps/web/src/features/headbop/ai/models.ts 的 AI_MODES，jobs 不能导入 web）；
 * 其他媒体模型不属于这个漏斗，不发。
 */
const HEADBOP_AI_MODES: Readonly<Record<string, 'avatar' | 'video'>> = {
  'headbop-avatar': 'avatar',
  'headbop-video': 'video',
}

/** Workflow 参数里提交时带来的关联（plugins/media/src/web/media-tasks.ts 的 MediaWorkflowPvuv） */
export interface AiTaskPvuv {
  readonly site: string
  readonly visitorId: string
  readonly eventId: string
}

/** ai_generate_done：只有成功的 headbop 模式、提交时带了关联才发；积分取本次实际结算的数额 */
export function aiGenerateDoneDelivery(
  task: Pick<AiTask, 'modelKey' | 'creditsCharged' | 'status' | 'finishedAt'>,
  pvuv: AiTaskPvuv | undefined,
): PvuvDelivery | null {
  const mode = HEADBOP_AI_MODES[task.modelKey]
  if (task.status !== 'succeeded' || !mode || !pvuv) return null
  return {
    site: pvuv.site,
    visitorId: pvuv.visitorId,
    event: {
      name: 'ai_generate_done',
      id: pvuv.eventId,
      props: { mode, credits: task.creditsCharged },
      ts: new Date(task.finishedAt ?? Date.now()).getTime(),
    },
  }
}

interface MediaSucceededEnv {
  PVUV_INGEST_TOKEN?: string
  EVENTS_QUEUE?: Pick<QueueProducer<unknown>, 'send'>
}

/**
 * 注入媒体 Workflow：结算之外的独立步骤里调用，只入队、不等外部网络；入队抛错由该步骤重试。
 * 没有只写令牌（本地、测试与 staging）时什么都不做。
 */
export async function mediaSucceeded(
  env: unknown,
  task: AiTask,
  params: { pvuv?: AiTaskPvuv | undefined },
): Promise<void> {
  const { PVUV_INGEST_TOKEN, EVENTS_QUEUE } = (env ?? {}) as MediaSucceededEnv
  if (!PVUV_INGEST_TOKEN?.trim() || !EVENTS_QUEUE) return
  const delivery = aiGenerateDoneDelivery(task, params.pvuv)
  if (!delivery) return
  await EVENTS_QUEUE.send(withRequestId({ v: 1, pvuv: delivery } satisfies PvuvQueueMessage))
}

/** 与事件队列其他消息同一上限（queues/billing.ts，wrangler max_retries 5 = 首次 + 5 次） */
export const PVUV_MAX_ATTEMPTS = 6

/**
 * 事件队列的 pvuv 消息：delivered 与 rejected 都确认（拒收重发也不会成功，只记日志）；
 * retry 按队列退避重试，用尽后进死信（events-dead-letter.ts 落库并告警）。没有令牌时确认丢弃。
 */
export async function deliverPvuv(
  message: QueueMessage<unknown>,
  delivery: PvuvDelivery,
  token: string | undefined,
  deadLetters: DeadLetterSink<unknown> | undefined,
  send: typeof fetch = fetch,
): Promise<void> {
  if (!token) {
    log.info('analytics.pvuv_skipped', { id: message.id, event: delivery.event.name })
    message.ack()
    return
  }
  const result = await sendPvuvServerEvent(token, delivery, send)
  if (result !== 'retry') {
    log.info(`analytics.pvuv_${result}`, { id: message.id, event: delivery.event.name })
    message.ack()
    return
  }
  if (message.attempts < PVUV_MAX_ATTEMPTS) {
    message.retry({ delaySeconds: Math.min(30 * 2 ** Math.max(0, message.attempts - 1), 900) })
    return
  }
  log.warn('analytics.pvuv_failed', {
    id: message.id,
    event: delivery.event.name,
    attempts: message.attempts,
  })
  if (deadLetters)
    await deadLetters.failed(message, { code: 'PVUV_DELIVERY_FAILED', retryable: true })
  else message.ack()
}
