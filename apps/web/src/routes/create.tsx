import { createFileRoute, isRedirect, redirect } from '@tanstack/react-router'
import { getHeadbopCreate } from '../features/headbop/ai/create.functions.ts'
import { HeadbopCreatePage } from '../features/headbop/ai/create-page.tsx'
import { useSignedInHint } from '../features/i18n/signed-in.ts'
import { MarketingShell } from '../features/marketing/marketing-shell.tsx'
import { compactSearch, optionalEnum, optionalString } from '../features/routing/search.ts'

// AI 生成页需要登录：未登录时去 /login，登录后回到本页（含所选模式）
export const Route = createFileRoute('/create')({
  validateSearch: (search: Record<string, unknown>) =>
    compactSearch({
      mode: optionalEnum(search.mode, ['avatar', 'video'] as const),
      // 验证邮件里的链接失效时 Better Auth 回到本页并带上 ?error=
      error: optionalString(search.error),
    }),
  loaderDeps: ({ search }) => ({ mode: search.mode }),
  loader: async ({ deps }) => {
    try {
      return await getHeadbopCreate({ data: {} })
    } catch (error) {
      if (isRedirect(error)) {
        const back = deps.mode ? `/create?mode=${deps.mode}` : '/create'
        throw redirect({ href: `/login?redirect=${encodeURIComponent(back)}` })
      }
      throw error
    }
  },
  staleTime: 0,
  head: () => ({
    meta: [{ title: 'AI Studio | Headbop Creator' }],
  }),
  component: CreateRoute,
})

function CreateRoute() {
  // 本页需要登录：记下客户端登录标记，页头据此显示 Account 而不是 Sign in
  useSignedInHint()
  const page = Route.useLoaderData()
  const { mode, error } = Route.useSearch()
  return (
    <MarketingShell>
      <HeadbopCreatePage page={page} initialMode={mode ?? 'avatar'} verifyError={error} />
    </MarketingShell>
  )
}
