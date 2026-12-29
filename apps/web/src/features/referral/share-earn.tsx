import { Button, cn } from '@headbopcreator/ui'
import { useEffect, useState } from 'react'
import { trackPvuvEvent } from '../analytics/track.ts'
import { isLoginRedirect } from '../auth/login-href.ts'
import { sessionEndMessage } from '../auth/session-end.ts'
import { SHARE_EARN } from '../headbop/content.ts'
import { startGoogleSignIn } from '../headbop/google-sign-in.ts'
import { usePageLocale } from '../i18n/page-locale.ts'
import { withRef } from './ref-link.ts'

/**
 * eligible：绑定了 Google 身份才能领分享与邀请奖励；只用邮箱验证码登录的账号为 false。
 * gmail：账号邮箱是 Gmail，用同一邮箱登 Google 会并入当前账号；其他邮箱不保证并入，不给这个承诺。
 */
type ReferralStatus = {
  code: string
  shareClaimed: boolean
  invited: number
  eligible: boolean
  gmail: boolean
}
/** loading：还在读；guest：未登录（或积分未开放）；error：读取失败，登录状态不明，按钮保持禁用直到重读成功 */
type State = ReferralStatus | 'loading' | 'guest' | 'error'

const CLAIM_FAILED = 'Couldn’t add your share credits. Try again.'
const CLAIM_FAILED_AFTER_COPY = 'Link copied, but we couldn’t add your share credits. Try again.'

/** 读分享与邀请状态；服务端函数按需动态导入，首页首屏不带这段请求代码 */
function useReferralStatus() {
  const [state, setState] = useState<State>('loading')
  const [attempt, setAttempt] = useState(0)
  // attempt 变化即重读（读取失败后的「Try again」）
  // biome-ignore lint/correctness/useExhaustiveDependencies: attempt 只用来触发重读
  useEffect(() => {
    let alive = true
    setState('loading')
    import('./referral.functions.ts')
      .then(({ getShareEarn }) => getShareEarn())
      .then((status) => alive && setState(status))
      .catch((error) => alive && setState(isLoginRedirect(error) ? 'guest' : 'error'))
    return () => {
      alive = false
    }
  }, [attempt])
  const retry = () => setAttempt((n) => n + 1)
  return [state, setState, retry] as const
}

function openShare(href: string) {
  window.open(href, '_blank', 'noopener,noreferrer')
}

/**
 * 分享按钮组（Share on X / Share on Reddit / 复制链接）与积分状态。
 * 有资格（绑定 Google）的账号分享链接带上自己的邀请码，第一次点任一按钮后领分享积分；没有资格的账号只有 X / Reddit 分享、不带邀请码；访客照常分享，提示登录后分享可得积分。
 * 状态读回之前按钮不可点：已登录用户不会分享出不带邀请码的链接、也不会漏领分享积分。
 * link 返回不带邀请码的地址（可带预设参数），点击时才取，拿到的是当前设置。
 */
export function ShareEarn({
  text,
  link,
  copyLabel = 'Copy share link',
  copiedMessage = () => 'Link copied',
  showInviteLink = false,
  onEarned,
  className,
}: {
  /** 预填到 X 与 Reddit 的作品文案 */
  text: string
  link: () => string
  /** 复制按钮的文字 */
  copyLabel?: string
  /** 复制成功后的提示，可说明链接里不含哪些内容 */
  copiedMessage?: () => string
  /** 在按钮上方显示带邀请码的完整链接，复制按钮紧接其后（个人页） */
  showInviteLink?: boolean
  /** 分享积分到账后通知页面更新余额 */
  onEarned?: (credits: number) => void
  className?: string
}) {
  const locale = usePageLocale()
  const [state, setState, retry] = useReferralStatus()
  const [message, setMessage] = useState('')
  const [manualLink, setManualLink] = useState('')
  const [pending, setPending] = useState(false)
  const status = typeof state === 'object' ? state : null

  async function claim(copied: boolean) {
    // 没有 Google 身份领不到，不发请求；状态区已说明怎样才能领
    if (!status || status.shareClaimed || !status.eligible) return
    try {
      const { claimShareCredits } = await import('./referral.functions.ts')
      const result = await claimShareCredits()
      if (result.status === 'granted' || result.status === 'already_claimed')
        setState({ ...status, shareClaimed: true })
      if (result.status === 'granted') {
        onEarned?.(result.credits)
        // 接在「Link copied」后面；手动复制时链接单独一行，奖励提示不贴在链接上
        setMessage((m) => `${m ? `${m} · ` : ''}+${result.credits} credits added`)
      }
      if (result.status === 'unverified') setMessage('Verify your email to earn share credits.')
      if (result.status === 'blacklisted' || result.status === 'ineligible')
        setMessage('This account can’t earn share credits.')
    } catch (error) {
      setMessage(
        sessionEndMessage(error, locale) ?? (copied ? CLAIM_FAILED_AFTER_COPY : CLAIM_FAILED),
      )
    }
  }

  /** 没有资格的账号不带邀请码：这种邀请码双方都领不到奖励（packages/billing/src/referral.ts），不做这个承诺 */
  function url() {
    return withRef(link(), status?.eligible ? status.code : undefined)
  }

  function reset() {
    setMessage('')
    setManualLink('')
  }

  function shareX() {
    reset()
    trackPvuvEvent('share_click', { channel: 'x' })
    openShare(
      `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(url())}`,
    )
    void claim(false)
  }

  function shareReddit() {
    reset()
    trackPvuvEvent('share_click', { channel: 'reddit' })
    openShare(
      `https://www.reddit.com/submit?url=${encodeURIComponent(url())}&title=${encodeURIComponent(text)}`,
    )
    void claim(false)
  }

  async function copy() {
    reset()
    trackPvuvEvent('share_click', { channel: 'copy' })
    const target = url()
    let copied = true
    try {
      await navigator.clipboard.writeText(target)
      // 有资格的账号复制的链接带自己的邀请码：真正复制成功才算复制邀请链接
      if (status?.eligible) trackPvuvEvent('referral_copy')
      setMessage(copiedMessage())
    } catch {
      copied = false
      setManualLink(target)
    }
    await claim(copied)
  }

  async function signIn() {
    setPending(true)
    await startGoogleSignIn(`${window.location.pathname}${window.location.search}`)
  }

  // 读取中或读取失败（登录状态与邀请码都不明）：三个按钮都不可点，免得已登录用户分享出不带邀请码的链接
  const loading = state === 'loading' || state === 'error'
  // 没有资格的账号不显示邀请链接与「复制邀请链接」，只保留 X / Reddit 分享和状态区的资格说明
  const ineligible = status !== null && !status.eligible
  const copyButton = (
    <Button
      type="button"
      variant="outline"
      className="col-span-2"
      data-testid="share-copy"
      disabled={loading}
      aria-busy={state === 'loading'}
      onClick={() => void copy()}
    >
      {copyLabel}
    </Button>
  )
  return (
    <div className={cn('grid gap-2', className)}>
      {showInviteLink && status?.eligible && (
        <div className="grid gap-2">
          <div className="grid gap-1">
            <span className="font-semibold">Your invite link</span>
            {/* 手机宽度折行显示完整链接，不截掉邀请码 */}
            <code className="block w-full break-all rounded-lg border bg-muted px-3 py-2 text-body">
              {url()}
            </code>
          </div>
          {copyButton}
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Button
          type="button"
          variant="outline"
          data-testid="share-x"
          disabled={loading}
          aria-busy={state === 'loading'}
          onClick={shareX}
        >
          Share on X
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={loading}
          aria-busy={state === 'loading'}
          onClick={shareReddit}
        >
          Share on Reddit
        </Button>
        {!ineligible && !(showInviteLink && status) && copyButton}
      </div>
      <ShareEarnStatus
        state={state}
        pending={pending}
        onSignIn={() => void signIn()}
        onRetry={retry}
      />
      <div aria-live="polite" className="grid min-h-5 gap-1 text-caption text-muted-foreground">
        {message && <p>{message}</p>}
        {manualLink && (
          <p>
            Copy this link: <span className="break-all text-foreground">{manualLink}</span>
          </p>
        )}
      </div>
    </div>
  )
}

/**
 * 积分状态：访客提示登录后分享；没有 Google 身份的账号说明领不到：Gmail 邮箱引导用同一邮箱的 Google 登录
 * （只有 Gmail 或 Workspace 托管域会按同邮箱并入当前账号，packages/auth/src/oauth-email.ts），
 * 其他邮箱只说明需要 Google 账号、不给登录入口；有资格时分两行显示分享奖励与邀请人数
 */
function ShareEarnStatus({
  state,
  pending,
  onSignIn,
  onRetry,
}: {
  state: State
  pending: boolean
  onSignIn: () => void
  onRetry: () => void
}) {
  // 读取中（或读取失败）留出同样高度，状态出来时按钮不跳动
  if (state === 'loading') return <p className="min-h-10" />
  if (state === 'error')
    return (
      <p className="min-h-10 text-caption text-muted-foreground">
        Couldn’t load your share status.{' '}
        <button
          type="button"
          onClick={onRetry}
          className="font-semibold text-foreground underline underline-offset-2"
        >
          Try again
        </button>
      </p>
    )
  if (state === 'guest')
    return (
      <p className="min-h-10 text-caption text-muted-foreground">
        <button
          type="button"
          disabled={pending}
          aria-busy={pending}
          onClick={onSignIn}
          className="font-semibold text-foreground underline underline-offset-2 disabled:opacity-60"
        >
          Sign in with Google
        </button>
        , then share once for +{SHARE_EARN.share} credits.
      </p>
    )
  if (!state.eligible && !state.gmail)
    return (
      <p className="min-h-10 text-caption text-muted-foreground">
        This account can’t earn share or invite credits because it uses email-code sign-in instead
        of Google.
      </p>
    )
  if (!state.eligible)
    return (
      <p className="min-h-10 text-caption text-muted-foreground">
        <button
          type="button"
          disabled={pending}
          aria-busy={pending}
          onClick={onSignIn}
          className="font-semibold text-foreground underline underline-offset-2 disabled:opacity-60"
        >
          Sign in with Google
        </button>{' '}
        using this account’s Gmail address to unlock share and invite credits.
      </p>
    )
  const invited = Math.min(state.invited, SHARE_EARN.maxInvites)
  return (
    <div className="grid min-h-10 text-caption text-muted-foreground">
      <p>
        {state.shareClaimed
          ? `Share bonus earned · +${SHARE_EARN.share} credits`
          : `First share +${SHARE_EARN.share} credits`}
      </p>
      <p className="tabular-nums">
        {invited >= SHARE_EARN.maxInvites
          ? `${SHARE_EARN.maxInvites}/${SHARE_EARN.maxInvites} friends · Invite limit reached`
          : `Friends joined ${invited}/${SHARE_EARN.maxInvites} · +${SHARE_EARN.inviter} credits each`}
      </p>
    </div>
  )
}

/** 个人页的「Share & Earn」：规则说明、专属邀请链接、邀请人数与分享按钮 */
export function ShareEarnSection({ text }: { text: string }) {
  return (
    <section data-testid="share-earn" className="grid gap-3 rounded-xl border p-6">
      <div className="grid gap-1">
        <h2 className="font-semibold">Share &amp; Earn</h2>
        <p className="text-muted-foreground">
          Share once for +{SHARE_EARN.share} credits. When a friend signs up with Google using your
          link, you get +{SHARE_EARN.inviter} and they get +{SHARE_EARN.invitee} (up to{' '}
          {SHARE_EARN.maxInvites} friends). Requires Google sign-in.
        </p>
      </div>
      <ShareEarn
        text={text}
        link={() => `${window.location.origin}/`}
        copyLabel="Copy invite link"
        copiedMessage={() => 'Invite link copied'}
        showInviteLink
      />
    </section>
  )
}
