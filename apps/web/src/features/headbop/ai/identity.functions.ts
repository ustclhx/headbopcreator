import { SESSION_REQUIRED } from '@headbopcreator/auth'
import { AppError } from '@headbopcreator/shared'
import { createServerFn } from '@tanstack/react-start'
import { getRequest } from '@tanstack/react-start/server'
import { withBilling } from '@web/server/feature-gates.ts'
import { getWebRuntime } from '../../../server/runtime.ts'
import { readRequestSession } from '../../i18n/session.server.ts'

/** 导出成功后的提示卡认的身份：只有这两种明确结果才显示卡片 */
export type HeadbopIdentity = { identity: 'guest' } | { identity: 'member' }

/**
 * 导出成功后的转化提示只需要知道「是不是已登录」：不读余额也不查空间。
 * 只有明确没有有效会话（SESSION_REQUIRED）才回 guest；封禁、数据库等其他异常照常抛出，页面不显示提示。
 * 不用 withSession：它把缺会话与封禁都转成同一个 /login 跳转，无法区分（做法同 analytics/exclusion.functions.ts）。
 */
export const getHeadbopIdentity = createServerFn({ method: 'GET' })
  .middleware([withBilling])
  .handler(async (): Promise<HeadbopIdentity> => {
    const { db, auth } = getWebRuntime()
    try {
      await readRequestSession({ auth, db, headers: getRequest().headers })
      return { identity: 'member' }
    } catch (error) {
      if (error instanceof AppError && error.code === SESSION_REQUIRED) return { identity: 'guest' }
      throw error
    }
  })
