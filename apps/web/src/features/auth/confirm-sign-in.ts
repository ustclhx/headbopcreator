import { forgetSignedIn, markSignedIn, signInPending } from '../i18n/home-locale.ts'
import { authClient } from './auth-client.ts'

/**
 * 从第三方登录回到公开页后确认一次是否已登录。只在登录信号为「待确认」时由页头按需加载，
 * 普通访客不会发出这个请求（公开页不读会话）。请求失败时保留「待确认」，下次打开页面再试。
 */
export async function confirmSignIn(): Promise<void> {
  // 需要登录的页面（/create）挂载时已经写好登录信号，不必再问
  if (!signInPending()) return
  const { data, error } = await authClient().getSession()
  if (error || !signInPending()) return
  if (data) markSignedIn()
  else forgetSignedIn()
}
