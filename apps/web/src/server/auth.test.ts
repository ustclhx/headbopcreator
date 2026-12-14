import { beforeEach, describe, expect, it, vi } from 'vitest'

const grantSignupBonus = vi.fn()
const settlePendingReferral = vi.fn()
const createAuth = vi.fn((_config: unknown, _db: unknown, deps: unknown) => deps)
vi.mock('@headbopcreator/billing', () => ({
  grantSignupBonus: (input: unknown) => grantSignupBonus(input),
  settlePendingReferral: (input: unknown) => settlePendingReferral(input),
  recordSignup: vi.fn(),
}))
vi.mock('@headbopcreator/auth', () => ({ createAuth }))

const { createWebAuth } = await import('./auth.ts')
const { templateConfig } = await import('./template-config.ts')

type Deps = { onEmailVerified: (user: { id: string; email: string }) => Promise<unknown> }
const verified = () =>
  (createWebAuth({} as never, {} as never, { sendEmail: async () => {} }) as unknown as Deps)
    .onEmailVerified

beforeEach(() => {
  grantSignupBonus.mockReset()
  settlePendingReferral.mockReset()
})

describe.skipIf(!templateConfig.credits.enabled)('验邮成功回调', () => {
  it('发注册赠分，同时结算注册时记下的待验邮邀请归因', async () => {
    grantSignupBonus.mockResolvedValue({ status: 'granted' })
    settlePendingReferral.mockResolvedValue({ status: 'granted', credits: 2 })
    await expect(verified()({ id: 'u1', email: 'a@example.test' })).resolves.toEqual({
      status: 'granted',
    })
    expect(grantSignupBonus).toHaveBeenCalledWith(expect.objectContaining({ userId: 'u1' }))
    expect(settlePendingReferral).toHaveBeenCalledWith(expect.objectContaining({ userId: 'u1' }))
  })

  it('邀请结算出错不拦注册赠分，错误照常抛出', async () => {
    grantSignupBonus.mockResolvedValue({ status: 'granted' })
    settlePendingReferral.mockRejectedValue(new Error('db down'))
    await expect(verified()({ id: 'u1', email: 'a@example.test' })).rejects.toThrow('db down')
    expect(grantSignupBonus).toHaveBeenCalledTimes(1)
  })
})
