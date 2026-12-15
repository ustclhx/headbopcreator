import { SESSION_REQUIRED, USER_BANNED } from '@headbopcreator/auth'
import { AppError } from '@headbopcreator/shared'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// 公开页排除标记：只有明确没有会话才按访客；封禁排除；其他错误交给页面按「结果未知」处理
const mocks = vi.hoisted(() => ({ session: vi.fn(), counted: vi.fn() }))
vi.mock('@headbopcreator/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@headbopcreator/db')>()),
  pvuvCountedUser: mocks.counted,
}))
vi.mock('../i18n/session.server.ts', () => ({ readRequestSession: mocks.session }))
vi.mock('../../server/runtime.ts', () => ({ getWebRuntime: () => ({ db: {}, auth: {} }) }))
vi.mock('@tanstack/react-start/server', () => ({
  getRequest: () => new Request('https://headbopcreator.com/_serverFn'),
}))
vi.mock('@tanstack/react-start', () => ({
  createServerFn: () => ({ handler: (handler: () => Promise<unknown>) => handler }),
}))

const { getPvuvExclusion } = await import('./exclusion.functions.ts')
const check = getPvuvExclusion as unknown as () => Promise<{ excluded: boolean }>
const signedIn = (impersonatedBy?: string) => ({
  user: { id: 'u1' },
  session: { impersonatedBy: impersonatedBy ?? null },
})

beforeEach(() => {
  mocks.session.mockReset()
  mocks.counted.mockReset().mockResolvedValue(true)
})

describe('getPvuvExclusion', () => {
  it('明确没有有效会话：按访客，不查库', async () => {
    mocks.session.mockRejectedValue(
      new AppError(SESSION_REQUIRED, 'Sign in required', { status: 401 }),
    )
    expect(await check()).toEqual({ excluded: false })
    expect(mocks.counted).not.toHaveBeenCalled()
  })

  it('封禁、模拟登录、管理员与测试账号排除；普通账号计入', async () => {
    mocks.session.mockRejectedValueOnce(
      new AppError(USER_BANNED, 'Account suspended', { status: 403 }),
    )
    expect(await check()).toEqual({ excluded: true })
    mocks.session.mockResolvedValueOnce(signedIn('admin-1'))
    expect(await check()).toEqual({ excluded: true })
    mocks.session.mockResolvedValueOnce(signedIn())
    mocks.counted.mockResolvedValueOnce(false)
    expect(await check()).toEqual({ excluded: true })
    mocks.session.mockResolvedValueOnce(signedIn())
    expect(await check()).toEqual({ excluded: false })
  })

  it('读会话或查账号出错时抛出，不当作访客', async () => {
    mocks.session.mockRejectedValueOnce(new Error('db down'))
    await expect(check()).rejects.toThrow('db down')
    mocks.session.mockResolvedValueOnce(signedIn())
    mocks.counted.mockRejectedValueOnce(new Error('db down'))
    await expect(check()).rejects.toThrow('db down')
  })
})
