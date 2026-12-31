import { clearSignInPending, markSignedIn, signedInHint } from '../i18n/home-locale.ts'
import { authClient } from './auth-client.ts'

/**
 * 从第三方登录回到公开页后确认一次是否已登录。只在本标签页有「待确认」标记时由页头按需加载，
 * 普通访客不会发出这个请求（公开页不读会话）。请求失败时保留标记，本标签页下次打开页面再试。
 */
export async function confirmSignIn(): Promise<void> {
  // 需要登录的页面（/create）挂载时已经写好登录信号，不必再问
  if (!signedInHint()) {
    const { data, error } = await authClient().getSession()
    if (error) return
    if (data) markSignedIn()
  }
  clearSignInPending()
}
