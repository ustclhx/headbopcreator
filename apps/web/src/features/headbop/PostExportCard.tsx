import { Button } from '@headbopcreator/ui'
import { useEffect, useId, useState } from 'react'
import { m } from '../../paraglide/messages.js'
import { templateConfig } from '../../server/template-config.ts'
import { trackPvuvEvent } from '../analytics/track.ts'
import { usePageLocale } from '../i18n/page-locale.ts'
import { startGoogleSignIn } from './google-sign-in.ts'

/** guest：明确是访客；member：明确已登录；其余（查询中、失败、被拒）都不显示提示 */
type Identity = 'checking' | 'guest' | 'member' | 'unknown'

/**
 * 免费导出成功（文件已下载）之后的轻量提示：登录试 AI，或直达 AI 工作室。
 * 只在导出成功后才挂载，身份也在这时才查（动态导入，首页首屏不多一个请求）；
 * 分享只留下方已有的 ShareEarn，这里不重复。
 */
export function PostExportCard({
  aiOpen,
  title,
  onDismiss,
}: {
  aiOpen: boolean
  /** 按交付路线的标题（ExportFeedback 的 deliverExport 给出）；还没给出时按下载说 */
  title?: string | undefined
  onDismiss: () => void
}) {
  const locale = usePageLocale()
  const titleId = useId()
  const [identity, setIdentity] = useState<Identity>('checking')
  const [pending, setPending] = useState(false)
  useEffect(() => {
    if (!aiOpen) return
    let alive = true
    import('./ai/identity.functions.ts')
      .then(({ getHeadbopIdentity }) => getHeadbopIdentity())
      .then((result) => {
        // 只接受服务端声明的两种身份，其他返回值一律不显示卡片
        if (alive)
          setIdentity(
            result.identity === 'guest' || result.identity === 'member'
              ? result.identity
              : 'unknown',
          )
      })
      .catch(() => alive && setIdentity('unknown'))
    return () => {
      alive = false
    }
  }, [aiOpen])

  if (!aiOpen || (identity !== 'guest' && identity !== 'member')) return null

  const credits = templateConfig.credits.enabled ? templateConfig.billing.signupBonusCredits : 0

  async function signIn() {
    trackPvuvEvent('post_export_cta_click', { action: 'sign_in' })
    setPending(true)
    await startGoogleSignIn('/create')
  }

  return (
    <section
      data-testid="post-export-card"
      aria-labelledby={titleId}
      className="grid gap-2 rounded-xl border bg-background p-3"
    >
      <div className="flex items-start justify-between gap-2">
        <p id={titleId} className="font-semibold">
          {title ?? m.headbop_export_bridge_title({}, { locale })}
        </p>
        <Button
          type="button"
          variant="ghost"
          size="compact"
          data-testid="post-export-dismiss"
          aria-label={m.headbop_export_bridge_close_label({}, { locale })}
          onClick={onDismiss}
        >
          {m.headbop_export_bridge_close({}, { locale })}
        </Button>
      </div>
      {identity === 'guest' ? (
        <div className="grid gap-1">
          <Button
            type="button"
            variant="outline"
            className="h-auto min-h-9 whitespace-normal py-2 text-center"
            data-testid="post-export-sign-in"
            disabled={pending}
            aria-busy={pending}
            onClick={() => void signIn()}
          >
            {m.headbop_export_bridge_sign_in({}, { locale })}
          </Button>
          {credits > 0 && (
            <span className="text-caption text-muted-foreground">
              {m.headbop_export_bridge_sign_in_note({ credits }, { locale })}
            </span>
          )}
        </div>
      ) : (
        <Button variant="outline" asChild>
          <a
            href="/create"
            data-testid="post-export-ai"
            onClick={() => trackPvuvEvent('post_export_cta_click', { action: 'ai' })}
          >
            {m.headbop_export_bridge_open_ai({}, { locale })}
          </a>
        </Button>
      )}
    </section>
  )
}
