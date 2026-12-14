/** 浏览器里暂存邀请码的键（sessionStorage，只在本标签页内，不写 Cookie） */
export const REF_STORAGE_KEY = 'headbop:ref'

/** 邀请码的形状，与服务端 REFERRAL_CODE_PATTERN 一致（8 位，去掉易混的 i、l、o、0、1） */
export const REF_CODE = /^[a-hjkmnp-z2-9]{8}$/

/** 给分享链接加上 ref 参数，保留已有的预设参数；没有邀请码时原样返回 */
export function withRef(link: string, code: string | null | undefined): string {
  if (!code) return link
  const url = new URL(link)
  url.searchParams.set('ref', code)
  return url.toString()
}

/** 带着邀请码去 Google 登录的标记：回跳后据此读一次归因结果，平时页面加载不请求 */
export const REF_SIGNIN_KEY = 'headbop:ref-signin'

/**
 * 发起 Google 登录时随请求带上本标签页暂存的邀请码（Better Auth 的 additionalData，随登录状态回到服务端）。
 * 服务端只在这次登录首次实际创建用户时归因；已有账号登录时邀请码被忽略。
 */
export function inviteSignInData(): { additionalData?: { ref: string } } {
  try {
    const ref = sessionStorage.getItem(REF_STORAGE_KEY)
    if (!ref || !REF_CODE.test(ref)) return {}
    sessionStorage.setItem(REF_SIGNIN_KEY, '1')
    return { additionalData: { ref } }
  } catch {
    return {}
  }
}
