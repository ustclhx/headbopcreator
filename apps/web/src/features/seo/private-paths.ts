/** 不给搜索与 AI 抓取器收录的路径：登录后页面、后台、接口、购买跳转与需要登录才有内容的页面。robots 的两处生成都读这一份。 */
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

/** 页面 meta 与响应头都输出 noindex 的路径（含子路径）；页面头由根路由统一输出，不在各路由重复写 */
export function isNoindexPath(pathname: string): boolean {
  return PRIVATE_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`))
}

export const NOINDEX_VALUE = 'noindex, nofollow'

/** 给不收录的路径补 X-Robots-Tag（上游已设置的不覆盖）；Cloudflare 与 Node 入口共用 */
export function markNoindex(headers: Headers, pathname: string): void {
  if (isNoindexPath(pathname) && !headers.has('X-Robots-Tag'))
    headers.set('X-Robots-Tag', NOINDEX_VALUE)
}
