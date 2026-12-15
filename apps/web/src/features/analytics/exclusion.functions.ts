import { pvuvCountedUser } from '@headbopcreator/db'
import { createServerFn } from '@tanstack/react-start'
import { getRequest } from '@tanstack/react-start/server'
import { getWebRuntime } from '../../server/runtime.ts'
import { readRequestSession } from '../i18n/session.server.ts'

/**
 * 公开页漏斗事件的排除标记（track.ts 的 trackPvuvEvent）：只回答「当前登录账号是否不计入统计」，
 * 判定与服务端事件同一规则（测试账号、管理员、封禁，packages/db/src/pvuv-visitor.ts），管理员模拟登录同样排除。
 * 没有会话时不查库，直接按访客处理。
 */
export const getPvuvExclusion = createServerFn({ method: 'GET' }).handler(async () => {
  const { db, auth } = getWebRuntime()
  try {
    const { user, session } = await readRequestSession({ auth, db, headers: getRequest().headers })
    if (session.impersonatedBy) return { excluded: true }
    return { excluded: !(await pvuvCountedUser(db, user.id)) }
  } catch {
    return { excluded: false }
  }
})
