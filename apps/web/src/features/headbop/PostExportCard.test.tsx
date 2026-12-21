// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { m } from '../../paraglide/messages.js'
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

describe('PostExportCard', () => {
  it('服务端明确回访客：显示登录动作，点击记事件并去 /create', async () => {
    getHeadbopIdentity.mockResolvedValue({ identity: 'guest' })
    render(<PostExportCard aiOpen onDismiss={noop} />)
    fireEvent.click(await screen.findByTestId('post-export-sign-in'))
    expect(trackPvuvEvent).toHaveBeenCalledWith('post_export_cta_click', { action: 'sign_in' })
    expect(startGoogleSignIn).toHaveBeenCalledWith('/create')
    expect(screen.queryByTestId('post-export-ai')).toBeNull()
  })

  it('服务端明确回已登录：直达 /create 的 AI 入口，不再提登录', async () => {
    getHeadbopIdentity.mockResolvedValue({ identity: 'member' })
    render(<PostExportCard aiOpen onDismiss={noop} />)
    const link = await screen.findByTestId('post-export-ai')
    expect(link.getAttribute('href')).toBe('/create')
    fireEvent.click(link)
    expect(trackPvuvEvent).toHaveBeenCalledWith('post_export_cta_click', { action: 'ai' })
    expect(screen.queryByTestId('post-export-sign-in')).toBeNull()
  })

  it('查询中、查询失败、返回值不是约定的两种身份：都不显示卡片', async () => {
    getHeadbopIdentity.mockReturnValue(new Promise(() => {}))
    const pending = render(<PostExportCard aiOpen onDismiss={noop} />)
    expect(screen.queryByTestId('post-export-card')).toBeNull()
    pending.unmount()

    for (const settle of [
      () => getHeadbopIdentity.mockRejectedValue(new Error('network')),
      () => getHeadbopIdentity.mockResolvedValue({ signedIn: true }),
      () => getHeadbopIdentity.mockResolvedValue({ identity: 'other' }),
      () => getHeadbopIdentity.mockResolvedValue(undefined),
    ]) {
      getHeadbopIdentity.mockReset()
      settle()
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
    getHeadbopIdentity.mockResolvedValue({ identity: 'member' })
    const onDismiss = vi.fn()
    render(<PostExportCard aiOpen onDismiss={onDismiss} />)
    fireEvent.click(await screen.findByTestId('post-export-dismiss'))
    expect(onDismiss).toHaveBeenCalledTimes(1)
  })

  it('标题按交付路线：分享路线显示传入的标题，没传时按下载说', async () => {
    getHeadbopIdentity.mockResolvedValue({ identity: 'member' })
    const shared = m.headbop_export_bridge_title_shared()
    const view = render(<PostExportCard aiOpen title={shared} onDismiss={noop} />)
    const card = await screen.findByTestId('post-export-card')
    expect(card.textContent).toContain(shared)
    expect(card.textContent).not.toContain(m.headbop_export_bridge_title())
    view.unmount()
    render(<PostExportCard aiOpen onDismiss={noop} />)
    expect((await screen.findByTestId('post-export-card')).textContent).toContain(
      m.headbop_export_bridge_title(),
    )
  })
})
