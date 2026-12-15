// @vitest-environment happy-dom

import { redirect } from '@tanstack/react-router'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ShareEarn } from './share-earn.tsx'

const getShareEarn = vi.fn()
const claimShareCredits = vi.fn()
const startGoogleSignIn = vi.fn()
const trackPvuvEvent = vi.fn()
vi.mock('../analytics/track.ts', () => ({
  trackPvuvEvent: (...args: unknown[]) => trackPvuvEvent(...args),
}))
vi.mock('./referral.functions.ts', () => ({
  getShareEarn: () => getShareEarn(),
  claimShareCredits: () => claimShareCredits(),
  getInviteWelcome: vi.fn(),
}))
vi.mock('../headbop/google-sign-in.ts', () => ({
  startGoogleSignIn: (next: string) => startGoogleSignIn(next),
}))

afterEach(() => {
  cleanup()
  getShareEarn.mockReset()
  claimShareCredits.mockReset()
  startGoogleSignIn.mockReset()
  trackPvuvEvent.mockReset()
})

/** happy-dom 的 clipboard 只有 getter：换成可观察的假实现 */
function stubClipboard() {
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: { writeText: vi.fn().mockResolvedValue(undefined) },
  })
}

/** 分享区的三个按钮（X、Reddit、复制）；读取失败时还有一个重试按钮排在它们之后 */
const shareButtons = () => screen.getAllByRole('button').slice(0, 3) as HTMLButtonElement[]

describe('ShareEarn 读不到分享状态时', () => {
  it('三个按钮保持禁用，重试读到状态后才可点，链接带上邀请码', async () => {
    getShareEarn.mockRejectedValueOnce(new Error('network'))
    const { container } = render(
      <ShareEarn text="t" link={() => 'https://example.test/'} showInviteLink />,
    )
    await waitFor(() => expect(getShareEarn).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(screen.getAllByRole('button')).toHaveLength(4))
    for (const button of shareButtons()) expect(button.disabled).toBe(true)

    getShareEarn.mockResolvedValueOnce({
      code: 'abcd2345',
      shareClaimed: false,
      invited: 0,
      eligible: true,
      gmail: false,
    })
    screen.getAllByRole('button')[3]?.click()
    await waitFor(() =>
      expect(container.querySelector('code')?.textContent).toContain('ref=abcd2345'),
    )
    for (const button of screen.getAllByRole('button') as HTMLButtonElement[])
      expect(button.disabled).toBe(false)
  })
})

describe('ShareEarn 只用邮箱验证码登录的账号', () => {
  /** 拦下 window.open，返回打开过的分享地址 */
  function stubOpen() {
    return vi.spyOn(window, 'open').mockImplementation(() => null)
  }

  it('Gmail 邮箱：只有 X、Reddit 和用同一邮箱的 Google 登录入口，分享链接不带邀请码、不去领积分', async () => {
    getShareEarn.mockResolvedValueOnce({
      code: 'abcd2345',
      shareClaimed: false,
      invited: 0,
      eligible: false,
      gmail: true,
    })
    const open = stubOpen()
    const { container } = render(<ShareEarn text="t" link={() => 'https://example.test/'} />)
    await waitFor(() => expect(screen.getAllByRole('button')).toHaveLength(3))
    expect(container.querySelector('.tabular-nums')).toBeNull()

    screen.getAllByRole('button')[1]?.click()
    expect(open).toHaveBeenCalledTimes(1)
    expect(String(open.mock.calls[0]?.[0])).not.toContain('ref%3D')
    expect(claimShareCredits).not.toHaveBeenCalled()

    screen.getAllByRole('button')[2]?.click()
    await waitFor(() => expect(startGoogleSignIn).toHaveBeenCalledTimes(1))
    open.mockRestore()
  })

  it('非 Gmail 邮箱：不承诺用同邮箱的 Google 登录会并入，只有 X 与 Reddit 两个分享按钮', async () => {
    getShareEarn.mockResolvedValueOnce({
      code: 'abcd2345',
      shareClaimed: false,
      invited: 0,
      eligible: false,
      gmail: false,
    })
    const open = stubOpen()
    const { container } = render(<ShareEarn text="t" link={() => 'https://example.test/'} />)
    // 状态出来后只剩两个分享按钮：没有复制邀请链接、没有 Google 登录按钮，也没有奖励两行
    await waitFor(() => expect(container.querySelector('p.min-h-10')?.textContent).toBeTruthy())
    expect(screen.getAllByRole('button')).toHaveLength(2)
    expect(container.querySelector('.tabular-nums')).toBeNull()
    screen.getAllByRole('button')[0]?.click()
    expect(String(open.mock.calls[0]?.[0])).not.toContain('ref%3D')
    expect(claimShareCredits).not.toHaveBeenCalled()
    expect(startGoogleSignIn).not.toHaveBeenCalled()
    open.mockRestore()
  })

  it('个人页：没有资格时不显示邀请链接与复制按钮', async () => {
    getShareEarn.mockResolvedValueOnce({
      code: 'abcd2345',
      shareClaimed: false,
      invited: 0,
      eligible: false,
      gmail: false,
    })
    const { container } = render(
      <ShareEarn text="t" link={() => 'https://example.test/'} showInviteLink />,
    )
    await waitFor(() => expect(container.querySelector('p.min-h-10')?.textContent).toBeTruthy())
    expect(container.querySelector('code')).toBeNull()
    expect(container.textContent).not.toContain('abcd2345')
    expect(screen.getAllByRole('button')).toHaveLength(2)
  })

  it('有 Google 身份的账号照常显示奖励并在分享后领取', async () => {
    getShareEarn.mockResolvedValueOnce({
      code: 'abcd2345',
      shareClaimed: false,
      invited: 2,
      eligible: true,
      gmail: false,
    })
    claimShareCredits.mockResolvedValueOnce({ status: 'granted', credits: 3 })
    stubClipboard()
    const { container } = render(<ShareEarn text="t" link={() => 'https://example.test/'} />)
    await waitFor(() => expect(container.querySelector('.tabular-nums')).not.toBeNull())
    expect(screen.getAllByRole('button')).toHaveLength(3)
    screen.getAllByRole('button')[2]?.click()
    await waitFor(() => expect(claimShareCredits).toHaveBeenCalledTimes(1))
  })
})

describe('ShareEarn 的 pvuv 漏斗事件', () => {
  it('每次点分享发 share_click（按渠道）；复制带邀请码的链接另发 referral_copy', async () => {
    getShareEarn.mockResolvedValueOnce({
      code: 'abcd2345',
      shareClaimed: true,
      invited: 0,
      eligible: true,
      gmail: false,
    })
    stubClipboard()
    const open = vi.spyOn(window, 'open').mockImplementation(() => null)
    render(<ShareEarn text="t" link={() => 'https://example.test/'} />)
    await waitFor(() => expect(shareButtons()[0]?.disabled).toBe(false))
    for (const button of shareButtons()) button.click()
    await waitFor(() => expect(trackPvuvEvent).toHaveBeenCalledTimes(4))
    expect(trackPvuvEvent.mock.calls).toEqual([
      ['share_click', { channel: 'x' }],
      ['share_click', { channel: 'reddit' }],
      ['share_click', { channel: 'copy' }],
      ['referral_copy'],
    ])
    open.mockRestore()
  })

  it('剪贴板被拒（只显示手动复制的链接）时不算复制邀请链接，不发 referral_copy', async () => {
    getShareEarn.mockResolvedValueOnce({
      code: 'abcd2345',
      shareClaimed: true,
      invited: 0,
      eligible: true,
      gmail: false,
    })
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn().mockRejectedValue(new Error('NotAllowedError')) },
    })
    render(<ShareEarn text="t" link={() => 'https://example.test/'} />)
    await waitFor(() => expect(shareButtons()[2]?.disabled).toBe(false))
    shareButtons()[2]?.click()
    await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledOnce())
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(trackPvuvEvent.mock.calls).toEqual([['share_click', { channel: 'copy' }]])
  })

  it('访客复制的链接不带邀请码，只发 share_click', async () => {
    getShareEarn.mockRejectedValueOnce(redirect({ href: '/login' }))
    stubClipboard()
    render(<ShareEarn text="t" link={() => 'https://example.test/'} />)
    await waitFor(() => expect(shareButtons()[2]?.disabled).toBe(false))
    shareButtons()[2]?.click()
    await waitFor(() => expect(trackPvuvEvent).toHaveBeenCalledTimes(1))
    expect(trackPvuvEvent).toHaveBeenCalledWith('share_click', { channel: 'copy' })
  })
})
