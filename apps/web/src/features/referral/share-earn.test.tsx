// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ShareEarn } from './share-earn.tsx'

const getShareEarn = vi.fn()
const claimShareCredits = vi.fn()
const startGoogleSignIn = vi.fn()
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
  it('Gmail 邮箱：分享不去领积分，状态区给出用同一邮箱的 Google 登录入口', async () => {
    getShareEarn.mockResolvedValueOnce({
      code: 'abcd2345',
      shareClaimed: false,
      invited: 0,
      eligible: false,
      gmail: true,
    })
    stubClipboard()
    const { container } = render(<ShareEarn text="t" link={() => 'https://example.test/'} />)
    // 三个分享按钮之后多一个 Google 登录按钮；没有「首次分享 +N」与邀请人数两行
    await waitFor(() => expect(screen.getAllByRole('button')).toHaveLength(4))
    expect(container.querySelector('.tabular-nums')).toBeNull()

    screen.getAllByRole('button')[2]?.click()
    await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledTimes(1))
    expect(claimShareCredits).not.toHaveBeenCalled()

    screen.getAllByRole('button')[3]?.click()
    await waitFor(() => expect(startGoogleSignIn).toHaveBeenCalledTimes(1))
  })

  it('非 Gmail 邮箱：不承诺用同邮箱的 Google 登录会并入，没有登录入口，分享也不去领积分', async () => {
    getShareEarn.mockResolvedValueOnce({
      code: 'abcd2345',
      shareClaimed: false,
      invited: 0,
      eligible: false,
      gmail: false,
    })
    stubClipboard()
    const { container } = render(<ShareEarn text="t" link={() => 'https://example.test/'} />)
    // 状态出来后只有三个分享按钮：没有 Google 登录按钮，也没有奖励两行
    await waitFor(() => expect(container.querySelector('p.min-h-10')?.textContent).toBeTruthy())
    expect(screen.getAllByRole('button')).toHaveLength(3)
    expect(container.querySelector('.tabular-nums')).toBeNull()
    screen.getAllByRole('button')[2]?.click()
    await waitFor(() => expect(navigator.clipboard.writeText).toHaveBeenCalledTimes(1))
    expect(claimShareCredits).not.toHaveBeenCalled()
    expect(startGoogleSignIn).not.toHaveBeenCalled()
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
