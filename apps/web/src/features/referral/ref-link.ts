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
