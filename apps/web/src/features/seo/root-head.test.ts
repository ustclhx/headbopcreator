import { createMemoryHistory, createRouter } from '@tanstack/react-router'
import { describe, expect, it, vi } from 'vitest'

vi.mock('./origin.functions.ts', () => ({
  getSeoOrigin: vi.fn(),
  getAnalyticsSites: async () => ({}),
}))
// 这两项读当前请求，单元测试里没有
vi.mock('../theme/html-attributes.isomorphic.ts', () => ({ getHtmlAttributes: () => ({}) }))
vi.mock('../i18n/document-lang.isomorphic.ts', () => ({ getDocumentLang: () => undefined }))
vi.mock('../admin/settings-announcement.functions.ts', () => ({ getAnnouncement: vi.fn() }))

vi.mock('../app-shell/impersonation-banner.tsx', () => ({ ImpersonationBanner: () => null }))
vi.mock('../app-shell/announcement-banner.tsx', () => ({ AnnouncementBanner: () => null }))
vi.mock('../i18n/language-controls.tsx', () => ({ LanguageControls: () => null }))

import { m } from '../../paraglide/messages.js'
import { Route } from '../../routes/__root.tsx'

// 内容在构建期生成，单元测试里没有；和线上一样，找不到的文章抛 notFound
vi.mock('content-collections', () => ({
  allDocs: [],
  allGuides: [],
  allLegalPages: [],
  allPosts: [],
}))
vi.mock('../marketing/content.functions.ts', async () => {
  const { notFound } = await import('@tanstack/react-router')
  return {
    getBlogIndex: vi.fn(),
    getLegalPage: vi.fn(),
    getDocsPage: vi.fn(),
    getGuideIndex: vi.fn(),
    getGuide: vi.fn(),
    getBlogPost: async () => {
      throw notFound()
    },
  }
})

import { routeTree } from '../../routeTree.gen.ts'
import { templateConfig } from '../../server/template-config.ts'

describe('根布局页面 head', () => {
  it('应用、账号、后台与登录类页面输出 noindex，公开营销和内容页面可索引', async () => {
    const head = Route.options.head
    if (!head) throw new Error('Root head is missing')
    for (const pathname of [
      '/app',
      '/app/personal/chat',
      '/account',
      '/admin',
      '/login',
      '/create',
      '/register',
      '/reset-password',
      '/',
      '/blog/welcome',
      '/legal/terms',
      '/docs/content',
    ]) {
      const result = await head({ matches: [{ pathname }] } as Parameters<typeof head>[0])
      const robots = result?.meta?.find((meta) => meta && 'name' in meta && meta.name === 'robots')
      const isPrivate = /^\/(?:app|account|admin|login|register|reset-password|create)\b/.test(
        pathname,
      )
      expect(robots?.content, pathname).toBe(isPrivate ? 'noindex, nofollow' : undefined)
    }
  })

  it.each(['/blog/zzz', '/no-such-page'])('真实路由打开 %s：404 标题带站名', async (path) => {
    const router = createRouter({
      routeTree,
      history: createMemoryHistory({ initialEntries: [path] }),
    })
    await router.load()
    expect(router.state.matches[0]?.status).toBe('success')
    const titles = router.state.matches.flatMap((match) =>
      (match.meta ?? []).flatMap((meta) => (meta && 'title' in meta ? [meta.title] : [])),
    )
    expect(titles.at(-1)).toBe(`${m.marketing_not_found_title()} | ${templateConfig.app.name}`)
  })

  it('没有自己标题的页面用站名', async () => {
    const page = { pathname: '/app', status: 'success' }
    const result = await Route.options.head?.({ matches: [page, page] } as never)
    expect(result?.meta).toContainEqual({ title: templateConfig.app.name })
  })
})
