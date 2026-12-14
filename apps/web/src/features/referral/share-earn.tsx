import { Button, cn } from '@headbopcreator/ui'
import { useEffect, useState } from 'react'
import { SHARE_EARN } from '../headbop/content.ts'
import { startGoogleSignIn } from '../headbop/google-sign-in.ts'
import { withRef } from './ref-link.ts'

type ReferralStatus = { code: string; shareClaimed: boolean; invited: number }
/** undefined：还在读；null：未登录（或积分未开放） */
type State = ReferralStatus | null | undefined

const CLAIM_FAILED = 'Couldn’t add your share credits. Try sharing again.'

/** 读分享与邀请状态；服务端函数按需动态导入，首页首屏不带这段请求代码 */
function useReferralStatus() {
  const [state, setState] = useState<State>(undefined)
  useEffect(() => {
    let alive = true
    import('./referral.functions.ts')
      .then(({ getShareEarn }) => getShareEarn())
      .then((status) => alive && setState(status))
      .catch(() => alive && setState(null))
    return () => {
      alive = false
    }
  }, [])
  return [state, setState] as const
}

function openShare(href: string) {
  window.open(href, '_blank', 'noopener,noreferrer')
}

/**
 * 分享按钮组（Share to X / Share to Reddit / Copy share link）与积分状态。
 * 已登录时分享链接带上自己的邀请码，第一次点任一按钮后领分享积分；访客照常分享，提示登录可得积分。
 * link 返回不带邀请码的地址（可带预设参数），点击时才取，拿到的是当前设置。
 */
export function ShareEarn({
  text,
  link,
  copiedMessage = () => 'Link copied',
  showInviteLink = false,
  className,
}: {
  /** 预填到 X 与 Reddit 的作品文案 */
  text: string
  link: () => string
  /** 复制成功后的提示，可说明链接里不含哪些内容 */
  copiedMessage?: () => string
  /** 在按钮上方显示带邀请码的完整链接（个人页） */
  showInviteLink?: boolean
  className?: string
}) {
  const [state, setState] = useReferralStatus()
  const [message, setMessage] = useState('')
  const [pending, setPending] = useState(false)

  async function claim() {
    if (!state || state.shareClaimed) return
    try {
      const { claimShareCredits } = await import('./referral.functions.ts')
      const result = await claimShareCredits()
      if (result.status === 'granted' || result.status === 'already_claimed')
        setState({ ...state, shareClaimed: true })
      // 复制链接时接在「Link copied」后面
      if (result.status === 'granted')
        setMessage((m) => `${m ? `${m} · ` : ''}+${result.credits} credits added`)
      if (result.status === 'blacklisted' || result.status === 'unverified')
        setMessage('This account can’t earn share credits.')
    } catch {
      setMessage(CLAIM_FAILED)
    }
  }

  function url() {
    return withRef(link(), state?.code)
  }

  function shareX() {
    setMessage('')
    const target = url()
    openShare(
      `https://x.com/intent/post?text=${encodeURIComponent(text)}&url=${encodeURIComponent(target)}`,
    )
    void claim()
  }

  function shareReddit() {
    setMessage('')
    const target = url()
    openShare(
      `https://www.reddit.com/submit?url=${encodeURIComponent(target)}&title=${encodeURIComponent(text)}`,
    )
    void claim()
  }

  async function copy() {
    const target = url()
    try {
      await navigator.clipboard.writeText(target)
      setMessage(copiedMessage())
    } catch {
      setMessage(`Copy this link: ${target}`)
    }
    void claim()
  }

  async function signIn() {
    setPending(true)
    await startGoogleSignIn(`${window.location.pathname}${window.location.search}`)
  }

  return (
    <div className={cn('grid gap-2', className)}>
      {showInviteLink && state && (
        <div className="grid gap-1">
          <span className="font-semibold">Your invite link</span>
          <code className="truncate rounded-lg border bg-muted px-3 py-2 text-body">{url()}</code>
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="outline" onClick={shareX}>
          Share to X
        </Button>
        <Button type="button" variant="outline" onClick={shareReddit}>
          Share to Reddit
        </Button>
        <Button type="button" variant="outline" className="col-span-2" onClick={() => void copy()}>
          Copy share link
        </Button>
      </div>
      <ShareEarnStatus state={state} pending={pending} onSignIn={() => void signIn()} />
      <p aria-live="polite" className="min-h-5 break-all text-caption text-muted-foreground">
        {message}
      </p>
    </div>
  )
}

/** 一行积分状态：访客提示登录；已登录显示分享奖励是否已领与邀请人数 */
function ShareEarnStatus({
  state,
  pending,
  onSignIn,
}: {
  state: State
  pending: boolean
  onSignIn: () => void
}) {
  // 读取中留出同样高度，状态出来时按钮不跳动
  if (state === undefined) return <p className="min-h-5" />
  if (state === null)
    return (
      <p className="min-h-5 text-caption text-muted-foreground">
        <button
          type="button"
          disabled={pending}
          aria-busy={pending}
          onClick={onSignIn}
          className="font-semibold text-foreground underline underline-offset-2 disabled:opacity-60"
        >
          Sign in with Google
        </button>{' '}
        to earn +{SHARE_EARN.share} credits
      </p>
    )
  return (
    <p className="min-h-5 text-caption text-muted-foreground">
      {state.shareClaimed
        ? `Earned +${SHARE_EARN.share} · Invite friends for +${SHARE_EARN.inviter} each`
        : `Share to earn +${SHARE_EARN.share} credits`}{' '}
      · <InviteCount invited={state.invited} />
    </p>
  )
}

function InviteCount({ invited }: { invited: number }) {
  return (
    <span className="whitespace-nowrap tabular-nums">
      {Math.min(invited, SHARE_EARN.maxInvites)} / {SHARE_EARN.maxInvites} friends
    </span>
  )
}

/** 个人页的「Share & Earn」：规则说明、专属邀请链接、邀请人数与分享按钮 */
export function ShareEarnSection({ text }: { text: string }) {
  return (
    <section data-testid="share-earn" className="grid gap-3 rounded-xl border p-6">
      <div className="grid gap-1">
        <h2 className="font-semibold">Share &amp; Earn</h2>
        <p className="text-muted-foreground">
          Share once for +{SHARE_EARN.share} credits. Each friend who signs up with your link earns
          you +{SHARE_EARN.inviter}, up to {SHARE_EARN.maxInvites} friends. They get +
          {SHARE_EARN.invitee} extra.
        </p>
      </div>
      <ShareEarn text={text} link={() => `${window.location.origin}/`} showInviteLink />
    </section>
  )
}
