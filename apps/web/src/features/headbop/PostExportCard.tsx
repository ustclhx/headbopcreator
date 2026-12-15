import { Button } from '@headbopcreator/ui'
import { useEffect, useState } from 'react'
import { templateConfig } from '../../server/template-config.ts'
import { trackPvuvEvent } from '../analytics/track.ts'
import { SHARE_EARN } from './content.ts'
import { startGoogleSignIn } from './google-sign-in.ts'

/** 窄屏上长文字折行，不撑破卡片 */
const WRAP = 'h-auto min-h-9 whitespace-normal py-2 text-center'

/**
 * 免费导出成功（文件已下载）之后的轻量提示：登录试 AI、分享领积分。
 * 只在导出成功后才挂载，登录状态也在这时才查（动态导入，首页首屏不多一个请求）；
 * 分享不另做按钮，只把视线引到下方已有的 ShareEarn（onShare 负责滚动与聚焦）。
 */
export function PostExportCard({
  aiOpen,
  onShare,
  onDismiss,
}: {
  aiOpen: boolean
  onShare: () => void
  onDismiss: () => void
}) {
  // undefined：还在查；null：未登录或查不到；对象：已登录
  const [account, setAccount] = useState<{ credits: number } | null | undefined>(undefined)
  const [pending, setPending] = useState(false)
  useEffect(() => {
    if (!aiOpen) return
    let alive = true
    import('./ai/create.functions.ts')
      .then(({ getHeadbopCreate }) => getHeadbopCreate({ data: {} }))
      .then((page) => alive && setAccount({ credits: page.credits }))
      .catch(() => alive && setAccount(null))
    return () => {
      alive = false
    }
  }, [aiOpen])

  const signupCredits = templateConfig.billing.signupBonusCredits

  async function signIn() {
    trackPvuvEvent('post_export_cta_click', { action: 'sign_in' })
    setPending(true)
    await startGoogleSignIn('/create')
  }

  return (
    <section
      data-testid="post-export-card"
      className="grid gap-2 rounded-xl border bg-background p-3"
      aria-label="Next steps"
    >
      <div className="flex items-start justify-between gap-2">
        <p className="font-semibold">Downloaded! What’s next?</p>
        <Button
          type="button"
          variant="ghost"
          size="compact"
          data-testid="post-export-dismiss"
          onClick={onDismiss}
        >
          Dismiss
        </Button>
      </div>
      <div className="grid gap-2">
        {aiOpen && account === null && (
          <Button
            type="button"
            variant="outline"
            className={WRAP}
            data-testid="post-export-sign-in"
            disabled={pending}
            aria-busy={pending}
            onClick={() => void signIn()}
          >
            {signupCredits > 0
              ? `Sign in with Google for ${signupCredits} free AI credits`
              : 'Sign in with Google to try AI'}
          </Button>
        )}
        {aiOpen && account && (
          <Button variant="outline" className={WRAP} asChild>
            <a
              href="/create"
              data-testid="post-export-ai"
              onClick={() => trackPvuvEvent('post_export_cta_click', { action: 'ai' })}
            >
              Try AI avatar or video
            </a>
          </Button>
        )}
        <Button
          type="button"
          variant="outline"
          className={WRAP}
          data-testid="post-export-share"
          onClick={() => {
            trackPvuvEvent('post_export_cta_click', { action: 'share' })
            onShare()
          }}
        >
          {`Share it, earn +${SHARE_EARN.share} credits`}
        </Button>
      </div>
    </section>
  )
}
