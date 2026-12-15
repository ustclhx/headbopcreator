// pvuv 服务端事件的 jobs 端（规则见 packages/shared/src/pvuv-events.ts；web 端入队见 apps/web/src/features/analytics/pvuv-server.ts）：
// 事件队列的消费者（queues/billing.ts）用只写令牌发送，按结果确认、重试或进死信。
import type { DeadLetterSink, QueueMessage } from '@headbopcreator/platform'
import { log } from '@headbopcreator/shared/log'
import { type PvuvDelivery, sendPvuvServerEvent } from '@headbopcreator/shared/pvuv-events'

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
