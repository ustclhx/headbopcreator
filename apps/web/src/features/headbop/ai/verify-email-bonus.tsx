import { Button } from '@headbopcreator/ui'
import { useState } from 'react'
import { templateConfig } from '../../../server/template-config.ts'
import { accountAuthClient } from '../../auth/auth-client.ts'
import { loginHref } from '../../auth/login-href.ts'
import { sessionEndMessage } from '../../auth/session-end.ts'
import { useMountedRef } from '../../auth/use-mounted.ts'
import { usePageLocale } from '../../i18n/page-locale.ts'
import { knownErrorMessage } from '../../settings/copy.ts'
import type { AiMode } from './models.ts'

const CREDITS = templateConfig.billing.signupBonusCredits
const LINK_FAILED = 'That link expired or no longer works. Send a new one.'
const SEND_FAILED = "We couldn't send the email. Try again."

/** 余额不够、但验证邮箱就能领到注册赠送积分时，代替购买提示：发验证邮件，点开链接后回到本页 */
export function VerifyEmailBonus({
  userId,
  email,
  mode,
  linkFailed,
  onAlreadyVerified,
}: {
  /** 页面加载时的用户：另一标签页换了账号时服务端拒绝（@headbopcreator/auth/account-user） */
  userId: string
  email: string
  mode: AiMode
  linkFailed: boolean
  /** 已在别的标签页验证过：重读余额，本提示随之消失 */
  onAlreadyVerified: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(linkFailed ? LINK_FAILED : '')
  const locale = usePageLocale()
  const mounted = useMountedRef()

  async function send() {
    setBusy(true)
    setMessage('')
    try {
      const { error } = await accountAuthClient(userId).sendVerificationEmail({
        email,
        callbackURL: loginHref(locale, `/create?mode=${mode}`),
      })
      if (!mounted.current) return
      if (error?.code === 'EMAIL_ALREADY_VERIFIED') return onAlreadyVerified()
      setMessage(
        error
          ? (knownErrorMessage(error.code, locale) ?? SEND_FAILED)
          : `Verification email sent to ${email}. Check your inbox and open the link to get your ${CREDITS} credits.`,
      )
    } catch (error) {
      if (mounted.current) setMessage(sessionEndMessage(error, locale) ?? SEND_FAILED)
    } finally {
      if (mounted.current) setBusy(false)
    }
  }

  return (
    <div className="grid gap-3">
      <p>Verify your email to get {CREDITS} free credits.</p>
      <Button
        className="w-full sm:w-auto sm:justify-self-start"
        disabled={busy}
        aria-busy={busy}
        onClick={() => void send()}
      >
        {busy ? 'Sending…' : 'Send verification email'}
      </Button>
      <p role="status" className="break-words empty:hidden">
        {message}
      </p>
    </div>
  )
}
