// @vitest-environment happy-dom

import { redirect } from '@tanstack/react-router'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BANNED_ERROR } from '../auth/session-end.ts'
import { PostExportCard } from './PostExportCard.tsx'

const getHeadbopIdentity = vi.fn()
const startGoogleSignIn = vi.fn()
const trackPvuvEvent = vi.fn()
vi.mock('./ai/identity.functions.ts', () => ({
  getHeadbopIdentity: () => getHeadbopIdentity(),
}))
vi.mock('./google-sign-in.ts', () => ({
  startGoogleSignIn: (next: string) => startGoogleSignIn(next),
}))
vi.mock('../analytics/track.ts', () => ({
  trackPvuvEvent: (...args: unknown[]) => trackPvuvEvent(...args),
}))

afterEach(() => {
  cleanup()
  getHeadbopIdentity.mockReset()
  startGoogleSignIn.mockReset()
  trackPvuvEvent.mockReset()
})

const noop = () => {}
const guest = () => redirect({ href: '/login?redirect=%2F' })

describe('PostExportCard', () => {
  it('明确是访客：显示登录动作，点击记事件并去 /create', async () => {
    getHeadbopIdentity.mockRejectedValue(guest())
    render(<PostExportCard aiOpen onDismiss={noop} />)
    fireEvent.click(await screen.findByTestId('post-export-sign-in'))
    expect(trackPvuvEvent).toHaveBeenCalledWith('post_export_cta_click', { action: 'sign_in' })
    expect(startGoogleSignIn).toHaveBeenCalledWith('/create')
    expect(screen.queryByTestId('post-export-ai')).toBeNull()
  })

  it('明确已登录：直达 /create 的 AI 入口，不再提登录', async () => {
    getHeadbopIdentity.mockResolvedValue({ signedIn: true })
    render(<PostExportCard aiOpen onDismiss={noop} />)
    const link = await screen.findByTestId('post-export-ai')
    expect(link.getAttribute('href')).toBe('/create')
    fireEvent.click(link)
    expect(trackPvuvEvent).toHaveBeenCalledWith('post_export_cta_click', { action: 'ai' })
    expect(screen.queryByTestId('post-export-sign-in')).toBeNull()
  })

  it('查询中、查询失败、被封禁：都不显示卡片', async () => {
    getHeadbopIdentity.mockReturnValue(new Promise(() => {}))
    const pending = render(<PostExportCard aiOpen onDismiss={noop} />)
    expect(screen.queryByTestId('post-export-card')).toBeNull()
    pending.unmount()

    for (const failure of [
      new Error('network'),
      redirect({ href: `/login?error=${BANNED_ERROR}` }),
      redirect({ href: '/pricing' }),
    ]) {
      getHeadbopIdentity.mockReset()
      getHeadbopIdentity.mockRejectedValue(failure)
      const view = render(<PostExportCard aiOpen onDismiss={noop} />)
      await waitFor(() => expect(getHeadbopIdentity).toHaveBeenCalled())
      await new Promise((resolve) => setTimeout(resolve, 0))
      expect(screen.queryByTestId('post-export-card')).toBeNull()
      view.unmount()
    }
  })

  it('AI 未开放：不查身份，不显示卡片', async () => {
    render(<PostExportCard aiOpen={false} onDismiss={noop} />)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(getHeadbopIdentity).not.toHaveBeenCalled()
    expect(screen.queryByTestId('post-export-card')).toBeNull()
  })

  it('关闭按钮通知页面', async () => {
    getHeadbopIdentity.mockResolvedValue({ signedIn: true })
    const onDismiss = vi.fn()
    render(<PostExportCard aiOpen onDismiss={onDismiss} />)
    fireEvent.click(await screen.findByTestId('post-export-dismiss'))
    expect(onDismiss).toHaveBeenCalledTimes(1)
  })
})
