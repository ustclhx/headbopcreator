import { getLocale } from '../../paraglide/runtime.js'
import { loginReturnHref } from '../auth/login-href.ts'
import { inviteSignInData } from '../referral/ref-link.ts'

/**
 * 公开页上直接发起 Google 登录（不先去 /login），登录后回到 callbackURL；带上本标签页暂存的邀请码。
 * 接口没给跳转地址或请求失败时退回登录页，回跳地址不变。
 */
export async function startGoogleSignIn(callbackURL: string) {
  // 登录失败或接口打不开时去的登录页，带着原来的去处，重试成功后仍回到那里
  const errorCallbackURL = loginReturnHref(getLocale(), callbackURL)
  try {
    const res = await fetch('/api/auth/sign-in/social', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: 'google',
        callbackURL,
        errorCallbackURL,
        ...inviteSignInData(),
      }),
    })
    const body = (await res.json()) as { url?: string }
    if (body.url) {
      window.location.assign(body.url)
      return
    }
  } catch {}
  window.location.assign(errorCallbackURL)
}
