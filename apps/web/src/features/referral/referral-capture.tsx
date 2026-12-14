import { Button } from '@headbopcreator/ui'
import { useEffect, useState } from 'react'
import { REF_CODE, REF_SIGNIN_KEY, REF_STORAGE_KEY } from './ref-link.ts'

/**
 * 邀请链接 `?ref=<code>` 进站：把邀请码暂存在本标签页的 sessionStorage（不写 Cookie）。
 * 发起 Google 登录时随请求带上（ref-link.ts 的 inviteSignInData），服务端只在这次登录首次创建用户时归因。
 * 带码登录回跳后读一次结果：到账就提示，然后删掉邀请码；登录没完成时留着邀请码，下次登录再带。
 */
export function ReferralCapture() {
  const [bonus, setBonus] = useState<number | null>(null)
  useEffect(() => {
    try {
      const ref = new URLSearchParams(window.location.search).get('ref')?.trim().toLowerCase()
      if (ref && REF_CODE.test(ref)) sessionStorage.setItem(REF_STORAGE_KEY, ref)
      if (!sessionStorage.getItem(REF_SIGNIN_KEY)) return
      sessionStorage.removeItem(REF_SIGNIN_KEY)
    } catch {
      // 浏览器禁用存储时不提示
      return
    }
    let alive = true
    import('./referral.functions.ts')
      .then(({ getInviteWelcome }) => getInviteWelcome())
      .then(({ credits }) => {
        // 已经登录：这次登录的归因已有结论（到账或不符合条件），邀请码不再需要
        sessionStorage.removeItem(REF_STORAGE_KEY)
        if (alive && credits) setBonus(credits)
      })
      // 没登录成功（取消登录、登录跳转）或网络问题：留着邀请码
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [])
  useEffect(() => {
    if (bonus === null) return
    const id = setTimeout(() => setBonus(null), 8000)
    return () => clearTimeout(id)
  }, [bonus])
  if (bonus === null) return null
  return (
    <div
      role="status"
      className="fixed inset-x-4 bottom-4 z-50 mx-auto flex max-w-md items-center justify-between gap-3 rounded-xl border bg-background p-3 shadow-lg"
    >
      <span>You got {bonus} bonus credits from your friend’s invite.</span>
      <Button type="button" variant="ghost" size="sm" onClick={() => setBonus(null)}>
        Close
      </Button>
    </div>
  )
}
