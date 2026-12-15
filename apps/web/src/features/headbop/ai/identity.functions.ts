import { createServerFn } from '@tanstack/react-start'
import { withBilling } from '@web/server/feature-gates.ts'
import { withSession } from '@web/server/middleware.ts'

/**
 * 导出成功后的转化提示只需要知道「是不是已登录」：不读余额也不查空间。
 * 未登录时 withSession 抛出到 /login 的跳转（页面按访客处理）；封禁、门禁关闭与其他失败都不是访客，页面不显示提示。
 */
export const getHeadbopIdentity = createServerFn({ method: 'GET' })
  .middleware([withBilling, withSession])
  .handler(() => ({ signedIn: true as const }))
