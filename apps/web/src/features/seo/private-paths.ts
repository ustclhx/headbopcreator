/** 不给搜索与 AI 抓取器收录的路径：登录后页面、后台、接口、购买跳转与需要登录才有内容的页面。 */
export const PRIVATE_PATHS = [
  '/app',
  '/account',
  '/admin',
  '/api',
  '/buy',
  '/create',
  '/login',
  '/register',
  '/forgot-password',
  '/reset-password',
  '/verify-email',
  '/accept-invitation',
] as const

// 曾被收录的路径暂时允许抓取，让搜索引擎读到 noindex 后退库；GSC 确认退库后从这里移除即可恢复 Disallow。
// /create 已退库并恢复 Disallow，/login 待复查。
export const ROBOTS_CRAWLABLE_NOINDEX_PATHS = ['/login'] as const

export const ROBOTS_DISALLOW_PATHS = PRIVATE_PATHS.filter(
  (path) => !ROBOTS_CRAWLABLE_NOINDEX_PATHS.some((entry) => entry === path),
)

/** 页面 meta 与响应头都输出 noindex 的路径（含子路径）；页面头由根路由统一输出，不在各路由重复写 */
export function isNoindexPath(pathname: string): boolean {
  // 路由器不区分大小写、也会解码百分号编码（/Login、/%6Cogin 都落到登录页），这里先规范化再比对
  let path = pathname
  try {
    path = decodeURIComponent(pathname)
  } catch {
    // 非法编码保持原样
  }
  path = path.toLowerCase()
  return PRIVATE_PATHS.some((entry) => path === entry || path.startsWith(`${entry}/`))
}

export const NOINDEX_VALUE = 'noindex, nofollow'

/** 给不收录的路径补 X-Robots-Tag（上游已设置的不覆盖）；Cloudflare 与 Node 入口共用 */
export function markNoindex(headers: Headers, pathname: string): void {
  if (isNoindexPath(pathname) && !headers.has('X-Robots-Tag'))
    headers.set('X-Robots-Tag', NOINDEX_VALUE)
}
