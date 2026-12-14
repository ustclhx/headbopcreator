import { createFileRoute, isRedirect, redirect } from '@tanstack/react-router'
import { getHeadbopCreate } from '../features/headbop/ai/create.functions.ts'

// 定价页「Buy」：登录后进当前账户的账单页结账；未登录先去 Google 登录再回来
export const Route = createFileRoute('/buy')({
  loader: async () => {
    let slug: string
    try {
      slug = (await getHeadbopCreate({ data: {} })).workspaceSlug
    } catch (error) {
      if (isRedirect(error)) throw redirect({ href: '/login?redirect=%2Fbuy' })
      throw error
    }
    throw redirect({ to: '/app/$slug/billing', params: { slug } })
  },
})
