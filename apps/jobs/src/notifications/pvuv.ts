// pvuv 服务端事件的 jobs 端：AI 生成在媒体 Workflow 里结算，没有浏览器请求，访客取用户提交时记下的 _pv_id
// （packages/db/src/pvuv-visitor.ts）。发送规则见 packages/shared/src/pvuv-events.ts；web 端见 apps/web/src/features/analytics/pvuv-server.ts。
import { pvuvSite } from '@headbopcreator/config'
import { type AiTask, type Database, pvuvVisitorFor } from '@headbopcreator/db'
import { sendPvuvServerEvent } from '@headbopcreator/shared/pvuv-events'
import templateConfig from '../../../../template.config.ts'

/**
 * 首页 AI 模式与模型键（apps/web/src/features/headbop/ai/models.ts 的 AI_MODES，jobs 不能导入 web）；
 * 其他媒体模型不属于这个漏斗，不发。
 */
const HEADBOP_AI_MODES: Readonly<Record<string, 'avatar' | 'video'>> = {
  'headbop-avatar': 'avatar',
  'headbop-video': 'video',
}

export interface PvuvJobsEnv {
  PVUV_SITE?: string | undefined
  PVUV_INGEST_TOKEN?: string | undefined
}

/**
 * ai_generate_done：生成成功、积分已结算之后。没有请求域名，只发往 PVUV_SITE；本地、测试与 staging 不配置令牌，什么都不发。
 * 步骤重试会重复调用，事件 id 固定为任务 id，pvuv 只记一次。
 */
export async function reportAiGenerateDone(
  env: PvuvJobsEnv,
  db: Database,
  task: Pick<AiTask, 'id' | 'userId' | 'modelKey' | 'creditsCharged' | 'status'>,
  send: typeof fetch = fetch,
): Promise<void> {
  const mode = HEADBOP_AI_MODES[task.modelKey]
  const token = env.PVUV_INGEST_TOKEN?.trim()
  const site = pvuvSite(templateConfig.features.analytics, env)?.fallback
  if (task.status !== 'succeeded' || !mode || !token || !site) return
  const visitorId = await pvuvVisitorFor(db, task.userId)
  if (!visitorId) return
  await sendPvuvServerEvent(
    { site, token },
    visitorId,
    {
      name: 'ai_generate_done',
      id: `ai_generate_done:${task.id}`,
      props: { mode, credits: task.creditsCharged },
    },
    send,
  )
}

/** 注入媒体 Workflow 的入口（env 是 Workflow 自己的绑定，只取 pvuv 两项） */
export function mediaSucceeded(env: unknown, db: Database, task: AiTask): Promise<void> {
  const { PVUV_SITE, PVUV_INGEST_TOKEN } = (env ?? {}) as PvuvJobsEnv
  return reportAiGenerateDone({ PVUV_SITE, PVUV_INGEST_TOKEN }, db, task)
}
