import { Button } from '@headbopcreator/ui'
import { createFileRoute, Link } from '@tanstack/react-router'
import { usePageAccount } from '../../features/auth/page-account.ts'
import { SignupBonusSection } from '../../features/billing/signup-section.tsx'
import { DeletionSection } from '../../features/deletion/deletion-section.tsx'
import { useSignedInHint } from '../../features/i18n/signed-in.ts'
import { ShareEarnSection } from '../../features/referral/share-earn.tsx'
import { compactSearch, optionalString } from '../../features/routing/search.ts'
import { getAccount } from '../../features/settings/account.functions.ts'
import {
  EmailVerificationSection,
  PasswordSection,
  PreferencesSection,
  ProfileSection,
  TwoFactorSection,
} from '../../features/settings/account-sections.tsx'
import { ACCOUNT_COPY } from '../../features/settings/copy.ts'
import { m } from '../../paraglide/messages.js'
import { templateConfig } from '../../server/template-config.ts'

// 用户设置页（tasks.md 5.2）：不在 /app/$slug 下，属于用户本人而非某个空间
export const Route = createFileRoute('/account/')({
  // 邮箱验证链接失败时 Better Auth 重定向回 callbackURL 并带上 ?error=
  validateSearch: (search: Record<string, unknown>) =>
    compactSearch({
      error: optionalString(search.error),
    }),
  loader: () => getAccount(),
  head: () => ({ meta: [{ title: ACCOUNT_COPY.title }] }),
  component: AccountPage,
})

function AccountPage() {
  useSignedInHint()
  const account = Route.useLoaderData()
  const { error } = Route.useSearch()
  const { user } = account
  // 全局语言菜单写账号设置时带上本页加载的账号（page-account.ts）
  usePageAccount(user.id)
  return (
    <main className="mx-auto grid max-w-2xl gap-6 px-4 py-12">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="font-semibold text-heading-lg">{ACCOUNT_COPY.heading}</h1>
        <Button asChild variant="ghost" size="sm">
          <Link to="/app">{m.marketing_not_found_home()}</Link>
        </Button>
      </div>
      <ProfileSection user={user} />
      <PreferencesSection user={user} locales={account.locales} />
      <EmailVerificationSection user={user} callbackError={error} />
      <SignupBonusSection
        userId={user.id}
        email={user.email}
        verified={user.emailVerified}
        credits={account.signupBonusCredits}
      />
      {templateConfig.credits.enabled && (
        <ShareEarnSection text="Make free headbop animations with Headbop Creator" />
      )}
      <PasswordSection user={user} hasPassword={account.hasPassword} />
      {account.twoFactorAvailable && (
        <TwoFactorSection user={user} hasPassword={account.hasPassword} />
      )}
      <DeletionSection
        accountUserId={user.id}
        supportEmail={account.supportEmail}
        refundReminder={account.deletionRefunds}
      />
    </main>
  )
}
