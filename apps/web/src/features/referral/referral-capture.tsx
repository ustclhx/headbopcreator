import { Button } from '@headbopcreator/ui'
import { useEffect, useState } from 'react'
import { REF_CODE, REF_STORAGE_KEY } from './ref-link.ts'

/**
 * 邀请链接 `?ref=<code>` 进站：把邀请码暂存在本标签页的 sessionStorage（不写 Cookie），
 * 之后每次整页加载时尝试归因。未登录时服务端拒绝、邀请码留着；Google 登录回跳后再次加载即完成归因。
 * 服务端给出结论（成功、老用户、自己的链接、已归因等）后删除，不再请求。
 */
export function ReferralCapture() {
  const [bonus, setBonus] = useState<number | null>(null)
  useEffect(() => {
    let stored: string | null
    try {
      const ref = new URLSearchParams(window.location.search).get('ref')?.trim().toLowerCase()
      if (ref && REF_CODE.test(ref)) sessionStorage.setItem(REF_STORAGE_KEY, ref)
      stored = sessionStorage.getItem(REF_STORAGE_KEY)
    } catch {
      // 浏览器禁用存储时不归因
      return
    }
    const code = stored
    if (!code) return
    let alive = true
    import('./referral.functions.ts')
      .then(({ claimReferralCode }) => claimReferralCode({ data: { code } }))
      .then((result) => {
        sessionStorage.removeItem(REF_STORAGE_KEY)
        if (alive && result.status === 'granted') setBonus(result.credits)
      })
      // 未登录（登录跳转）或网络问题：留着邀请码，下次加载再试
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
      <span>Your friend’s invite added +{bonus} bonus credits.</span>
      <Button type="button" variant="ghost" size="sm" onClick={() => setBonus(null)}>
        Close
      </Button>
    </div>
  )
}
