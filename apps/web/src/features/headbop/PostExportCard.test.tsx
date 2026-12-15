// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PostExportCard } from './PostExportCard.tsx'

const getHeadbopCreate = vi.fn()
const startGoogleSignIn = vi.fn()
const trackPvuvEvent = vi.fn()
vi.mock('./ai/create.functions.ts', () => ({
  getHeadbopCreate: (arg: unknown) => getHeadbopCreate(arg),
}))
vi.mock('./google-sign-in.ts', () => ({
  startGoogleSignIn: (next: string) => startGoogleSignIn(next),
}))
vi.mock('../analytics/track.ts', () => ({
  trackPvuvEvent: (...args: unknown[]) => trackPvuvEvent(...args),
}))

afterEach(() => {
  cleanup()
  getHeadbopCreate.mockReset()
  startGoogleSignIn.mockReset()
  trackPvuvEvent.mockReset()
})

const noop = () => {}

describe('PostExportCard', () => {
  it('挂载前不查登录状态；未登录给登录动作，点击记事件并去 /create', async () => {
    getHeadbopCreate.mockRejectedValue(new Error('redirect'))
    expect(getHeadbopCreate).not.toHaveBeenCalled()
    render(<PostExportCard aiOpen onShare={noop} onDismiss={noop} />)
    fireEvent.click(await screen.findByTestId('post-export-sign-in'))
    expect(trackPvuvEvent).toHaveBeenCalledWith('post_export_cta_click', { action: 'sign_in' })
    expect(startGoogleSignIn).toHaveBeenCalledWith('/create')
    expect(screen.queryByTestId('post-export-ai')).toBeNull()
  })

  it('已登录改为直达 /create 的 AI 入口，不再提登录', async () => {
    getHeadbopCreate.mockResolvedValue({ credits: 7 })
    render(<PostExportCard aiOpen onShare={noop} onDismiss={noop} />)
    const link = await screen.findByTestId('post-export-ai')
    expect(link.getAttribute('href')).toBe('/create')
    fireEvent.click(link)
    expect(trackPvuvEvent).toHaveBeenCalledWith('post_export_cta_click', { action: 'ai' })
    expect(screen.queryByTestId('post-export-sign-in')).toBeNull()
  })

  it('AI 未开放：不查登录状态、不显示 AI 动作，只剩分享', async () => {
    const onShare = vi.fn()
    render(<PostExportCard aiOpen={false} onShare={onShare} onDismiss={noop} />)
    expect(screen.queryByTestId('post-export-sign-in')).toBeNull()
    fireEvent.click(screen.getByTestId('post-export-share'))
    expect(onShare).toHaveBeenCalledTimes(1)
    expect(trackPvuvEvent).toHaveBeenCalledWith('post_export_cta_click', { action: 'share' })
    await waitFor(() => expect(getHeadbopCreate).not.toHaveBeenCalled())
  })

  it('关闭按钮通知页面', () => {
    getHeadbopCreate.mockResolvedValue({ credits: 1 })
    const onDismiss = vi.fn()
    render(<PostExportCard aiOpen onShare={noop} onDismiss={onDismiss} />)
    fireEvent.click(screen.getByTestId('post-export-dismiss'))
    expect(onDismiss).toHaveBeenCalledTimes(1)
  })
})
