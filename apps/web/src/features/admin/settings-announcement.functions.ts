import { log } from '@headbopcreator/shared/log'
import { createServerFn } from '@tanstack/react-start'
import { publicRead } from '../../server/public-read.ts'
import { getWebRuntime } from '../../server/runtime.ts'
import { readPublicAnnouncement } from './public-announcement.ts'

// 公开入口只返回公告，不暴露后台其余设置。根布局和前台横幅都经这里读，访客也会调用：
// 只读共享缓存里的公告副本（后台保存时写入，public-announcement.ts），不查数据库，
// 冷缓存时不会为访客唤醒数据库（docs/runbooks/production-neon.md §4）。
// 返回值：字符串是确认的公告（'' 为没有公告或副本缺失，横幅隐藏）；null 是缓存读取出错，横幅保留当前显示并在之后补读。
// 构建期预渲染没有请求 runtime，按无公告写进静态 HTML。共享缓存里只有这一条全站公告，不放任何登录用户的状态。
export const getAnnouncement = createServerFn({ method: 'GET' })
  .middleware([publicRead])
  .handler(async (): Promise<string | null> => {
    let runtime: ReturnType<typeof getWebRuntime>
    try {
      runtime = getWebRuntime()
    } catch (error) {
      log.warn('site.announcement_read_failed', { error })
      return ''
    }
    try {
      return await readPublicAnnouncement(runtime.cache)
    } catch (error) {
      log.warn('site.announcement_read_failed', { error })
      return null
    }
  })
