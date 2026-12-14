import { createFileRoute, isRedirect, redirect } from '@tanstack/react-router'
import { z } from 'zod'
import { getHeadbopCreate } from '../features/headbop/ai/create.functions.ts'
import { HeadbopCreatePage } from '../features/headbop/ai/create-page.tsx'
import { MarketingShell } from '../features/marketing/marketing-shell.tsx'

const search = z.object({ mode: z.enum(['avatar', 'video']).optional().catch(undefined) })

// AI 生成页需要登录：未登录时去 /login，登录后回到本页（含所选模式）
export const Route = createFileRoute('/create')({
  validateSearch: search,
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
    meta: [
      { title: 'AI Headbop Creator | Headbop Creator' },
      { name: 'robots', content: 'noindex' },
    ],
  }),
  component: CreateRoute,
})

function CreateRoute() {
  const page = Route.useLoaderData()
  const { mode } = Route.useSearch()
  return (
    <MarketingShell>
      <HeadbopCreatePage page={page} initialMode={mode ?? 'avatar'} />
    </MarketingShell>
  )
}
