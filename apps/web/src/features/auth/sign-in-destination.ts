// 登录后回跳地址的校验：纯函数单独成文件，公开页页头算 Sign in 链接时只引入这里，不把 Better Auth 客户端打进首页脚本

/** 登录成功后的去处；/app 再重定向到当前空间（docs/04-auth-and-tenancy.md §3） */
export const AFTER_SIGN_IN_PATH = '/app'

const REDIRECT_ORIGIN = 'https://redirect.invalid'
const INVITATION_REDIRECT =
  /^\/accept-invitation\?id=[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
/** 路径段里百分号编码的分隔符与控制字符（与 Better Auth trusted-origins 一致，避免客户端放行后登录服务拒收） */
const ENCODED_AMBIGUOUS_PATH = /%2f|%5c|%0[0-9a-f]|%1[0-9a-f]|%7f/i

export function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i)
    if (code < 0x20 || (code >= 0x7f && code <= 0x9f)) return true
  }
  return false
}

/** 校验回跳路径：只允许 /account、/app 或 /app/...（可带查询串），拒绝协议、//、\、控制字符、编码分隔符与片段 */
function safeAppDestination(redirect: string): string | null {
  if (!redirect.startsWith('/') || redirect.startsWith('//')) return null
  if (redirect.includes('\\') || redirect.includes('#') || hasControlChar(redirect)) return null
  const pathPart = redirect.split('?')[0] ?? ''
  if (ENCODED_AMBIGUOUS_PATH.test(pathPart)) return null
  let url: URL
  try {
    url = new URL(redirect, REDIRECT_ORIGIN)
  } catch {
    return null
  }
  if (url.origin !== REDIRECT_ORIGIN) return null
  if (ENCODED_AMBIGUOUS_PATH.test(url.pathname)) return null
  if (url.pathname !== '/account' && url.pathname !== '/app' && !url.pathname.startsWith('/app/'))
    return null
  return `${url.pathname}${url.search}`
}

/** Only these local destinations may be resumed after authentication. */
const PUBLIC_RETURN =
  /^\/(?:create(?:\?mode=(?:avatar|video))?|pricing|buy(?:\?plan=[a-z0-9][a-z0-9_-]{0,63})?)$/

export function signInDestination(search: string): string {
  const redirect = new URLSearchParams(search).get('redirect')
  if (!redirect) return AFTER_SIGN_IN_PATH
  if (INVITATION_REDIRECT.test(redirect)) return redirect
  // headbopcreator：登录前在 AI 生成页、定价页或购买入口的，登录后回到原页
  if (PUBLIC_RETURN.test(redirect)) return redirect
  return safeAppDestination(redirect) ?? AFTER_SIGN_IN_PATH
}
