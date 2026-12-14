// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ShareEarn } from './share-earn.tsx'

const getShareEarn = vi.fn()
vi.mock('./referral.functions.ts', () => ({
  getShareEarn: () => getShareEarn(),
  claimShareCredits: vi.fn(),
  getInviteWelcome: vi.fn(),
}))

afterEach(() => {
  cleanup()
  getShareEarn.mockReset()
})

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

    getShareEarn.mockResolvedValueOnce({ code: 'abcd2345', shareClaimed: false, invited: 0 })
    screen.getAllByRole('button')[3]?.click()
    await waitFor(() =>
      expect(container.querySelector('code')?.textContent).toContain('ref=abcd2345'),
    )
    for (const button of screen.getAllByRole('button') as HTMLButtonElement[])
      expect(button.disabled).toBe(false)
  })
})
