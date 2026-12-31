import { describe, expect, it, vi } from 'vitest'

vi.mock('./origin.functions.ts', () => ({ getSeoOrigin: vi.fn() }))
vi.mock('../admin/settings-announcement.functions.ts', () => ({ getAnnouncement: vi.fn() }))

vi.mock('../app-shell/impersonation-banner.tsx', () => ({ ImpersonationBanner: () => null }))
vi.mock('../app-shell/announcement-banner.tsx', () => ({ AnnouncementBanner: () => null }))
vi.mock('../i18n/language-controls.tsx', () => ({ LanguageControls: () => null }))

import { m } from '../../paraglide/messages.js'
import { Route } from '../../routes/__root.tsx'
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

  it('404 的标题带站名，其余没有自己标题的页面用站名', async () => {
    const title = async (matches: object[]) => {
      const result = await Route.options.head?.({ matches } as never)
      return result?.meta?.find((meta) => meta && 'title' in meta)
    }
    const root = { pathname: '/', status: 'success' }
    const missing = { title: `${m.marketing_not_found_title()} | ${templateConfig.app.name}` }
    expect(await title([root])).toEqual(missing)
    expect(await title([root, { pathname: '/blog/x', status: 'notFound' }])).toEqual(missing)
    expect(await title([root, root])).toEqual({ title: templateConfig.app.name })
  })
})
