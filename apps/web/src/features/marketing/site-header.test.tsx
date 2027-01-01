// @vitest-environment happy-dom
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const getSession = vi.hoisted(() => vi.fn())
vi.mock('../auth/auth-client.ts', () => ({
  authClient: () => ({ getSession }),
  renewSession: vi.fn(),
}))

import { m } from '../../paraglide/messages.js'
import { markSignedIn, markSignInPending, signInPending } from '../i18n/home-locale.ts'
import { useSignedInHint } from '../i18n/signed-in.ts'
import { SiteHeader } from './site-header.tsx'

async function open(Page: () => React.ReactNode) {
  const router = createRouter({
    routeTree: createRootRoute({ component: Page }),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  await act(async () => {
    await router.load()
    render(<RouterProvider router={router as never} />)
  })
}
const account = () => screen.queryByRole('link', { name: m.marketing_nav_account() })
const signIn = () => screen.queryByRole('link', { name: m.marketing_nav_sign_in() })

// 测试环境不一定带 localStorage，用同接口的替身
const storage = () => {
  const store = new Map<string, string>()
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
  }
}
beforeEach(() => {
  vi.stubGlobal('localStorage', storage())
  vi.stubGlobal('sessionStorage', storage())
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  getSession.mockReset()
})

describe('页头的账户入口', () => {
  it('需要登录的页面在挂载时才写登录标记，页头不用刷新就显示账户', async () => {
    await open(() => {
      useSignedInHint()
      return <SiteHeader />
    })
    expect(account()).not.toBeNull()
    expect(signIn()).toBeNull()
  })

  it('从第三方登录回到公开页：确认已登录后显示账户', async () => {
    markSignInPending()
    getSession.mockResolvedValue({ data: { user: {} }, error: null })
    await open(SiteHeader)
    await waitFor(() => expect(account()).not.toBeNull())
  })

  it('登录期间在另一标签页打开公开页：不请求会话，也不影响发起登录的标签页', async () => {
    getSession.mockResolvedValue({ data: null, error: null })
    markSignInPending()
    const signingIn = globalThis.sessionStorage
    // 另一标签页：localStorage 共享，sessionStorage 各自独立
    vi.stubGlobal('sessionStorage', storage())
    await open(SiteHeader)
    expect(signIn()).not.toBeNull()
    expect(getSession).not.toHaveBeenCalled()
    cleanup()
    // 登录成功后回到原标签页
    vi.stubGlobal('sessionStorage', signingIn)
    getSession.mockResolvedValue({ data: { user: {} }, error: null })
    await open(SiteHeader)
    await waitFor(() => expect(account()).not.toBeNull())
  })

  it('第三方登录没有完成：仍显示登录，且只确认一次', async () => {
    markSignInPending()
    getSession.mockResolvedValue({ data: null, error: null })
    await open(SiteHeader)
    await waitFor(() => expect(signInPending()).toBe(false))
    cleanup()
    await open(SiteHeader)
    expect(signIn()).not.toBeNull()
    expect(getSession).toHaveBeenCalledTimes(1)
  })

  it('普通访客与已有标记的用户都不请求会话', async () => {
    await open(SiteHeader)
    expect(signIn()).not.toBeNull()
    cleanup()
    markSignedIn()
    await open(SiteHeader)
    expect(account()).not.toBeNull()
    expect(getSession).not.toHaveBeenCalled()
  })
})
