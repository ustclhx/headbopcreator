import { SESSION_REQUIRED, USER_BANNED } from '@headbopcreator/auth'
import { pvuvCountedUser } from '@headbopcreator/db'
import { AppError } from '@headbopcreator/shared'
import { createServerFn } from '@tanstack/react-start'
import { getRequest } from '@tanstack/react-start/server'
import { getWebRuntime } from '../../server/runtime.ts'
import { readRequestSession } from '../i18n/session.server.ts'

/**
 * 公开页漏斗事件的排除标记（track.ts 的 trackPvuvEvent）：只回答「当前登录账号是否不计入统计」，
 * 判定与服务端事件同一规则（测试账号、管理员、封禁，packages/db/src/metrics.ts 的 pvuvCountedUser），
 * 管理员模拟登录同样排除。只有明确没有有效会话才按访客处理；封禁明确排除；
 * 其他错误（数据库、网络）照常抛出，由页面按「结果未知」处理：这次不发、下次再查。
 */
export const getPvuvExclusion = createServerFn({ method: 'GET' }).handler(async () => {
  const { db, auth } = getWebRuntime()
  const current = await readRequestSession({ auth, db, headers: getRequest().headers }).catch(
    (error: unknown) => {
      if (error instanceof AppError && error.code === SESSION_REQUIRED) return 'visitor' as const
      if (error instanceof AppError && error.code === USER_BANNED) return 'banned' as const
      throw error
    },
  )
  if (current === 'visitor') return { excluded: false }
  if (current === 'banned' || current.session.impersonatedBy) return { excluded: true }
  return { excluded: !(await pvuvCountedUser(db, current.user.id)) }
})
