import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// 公开页漏斗事件：登录的管理员与测试账号不发；当前页不转发 pvuv 时连账号都不查
const mocks = vi.hoisted(() => ({
  active: vi.fn(() => true),
  send: vi.fn(),
  exclusion: vi.fn(async () => ({ excluded: false })),
}))
vi.mock('../../paraglide/runtime.js', () => ({ getLocale: () => 'en' }))
vi.mock('./pvuv.ts', () => ({
  loadPvuv: vi.fn(),
  pvuvEventsActive: mocks.active,
  sendPvuvEvent: mocks.send,
}))
vi.mock('./exclusion.functions.ts', () => ({ getPvuvExclusion: mocks.exclusion }))

async function track() {
  // 排除标记每个页面只查一次：每个用例换一份新模块
  vi.resetModules()
  return (await import('./track.ts')).trackPvuvEvent
}
const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

beforeEach(() => {
  vi.stubGlobal('window', { location: new URL('https://acme.example/') })
  vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0', doNotTrack: null })
  mocks.active.mockReturnValue(true)
  mocks.exclusion.mockResolvedValue({ excluded: false })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe('trackPvuvEvent', () => {
  it('访客照常转发，同一页面只查一次账号', async () => {
    const trackPvuvEvent = await track()
    trackPvuvEvent('share_click', { channel: 'x' })
    trackPvuvEvent('ai_tab_click')
    await vi.waitFor(() => expect(mocks.send).toHaveBeenCalledTimes(2))
    expect(mocks.send.mock.calls).toEqual([
      ['share_click', { channel: 'x' }],
      ['ai_tab_click', {}],
    ])
    expect(mocks.exclusion).toHaveBeenCalledOnce()
  })

  it('打开页面时先查好账号：之后的点击不再等查询；当前页不转发时不查', async () => {
    const trackPvuvEvent = await track()
    const { preparePvuvEvents } = await import('./track.ts')
    mocks.active.mockReturnValue(false)
    preparePvuvEvents()
    await flush()
    expect(mocks.exclusion).not.toHaveBeenCalled()
    mocks.active.mockReturnValue(true)
    preparePvuvEvents()
    await vi.waitFor(() => expect(mocks.exclusion).toHaveBeenCalledOnce())
    await flush()
    trackPvuvEvent('buy_click', { from: 'pricing', plan: 'credits_100' })
    // 只隔微任务就发出，赶在整页跳走之前
    for (let i = 0; i < 5; i += 1) await Promise.resolve()
    expect(mocks.send).toHaveBeenCalledWith('buy_click', { from: 'pricing', plan: 'credits_100' })
    expect(mocks.exclusion).toHaveBeenCalledOnce()
  })

  it('会话标记为不计入（管理员、测试账号）时不转发', async () => {
    mocks.exclusion.mockResolvedValue({ excluded: true })
    const trackPvuvEvent = await track()
    trackPvuvEvent('studio_export', { format: 'gif', source: 'character', audio: 'none' })
    await vi.waitFor(() => expect(mocks.exclusion).toHaveBeenCalledOnce())
    await flush()
    expect(mocks.send).not.toHaveBeenCalled()
  })

  it('查询失败（出错、断网）时这次不发、不记住失败，下一次事件重新查询', async () => {
    mocks.exclusion.mockRejectedValueOnce(new Error('offline'))
    const trackPvuvEvent = await track()
    trackPvuvEvent('share_click', { channel: 'x' })
    await vi.waitFor(() => expect(mocks.exclusion).toHaveBeenCalledOnce())
    await flush()
    expect(mocks.send).not.toHaveBeenCalled()
    trackPvuvEvent('referral_copy')
    await vi.waitFor(() => expect(mocks.send).toHaveBeenCalledOnce())
    expect(mocks.send).toHaveBeenCalledWith('referral_copy', {})
    expect(mocks.exclusion).toHaveBeenCalledTimes(2)
  })

  it('当前页不转发 pvuv（未配置、应用区）时不查账号也不发', async () => {
    mocks.active.mockReturnValue(false)
    const trackPvuvEvent = await track()
    trackPvuvEvent('referral_copy')
    await flush()
    expect(mocks.exclusion).not.toHaveBeenCalled()
    expect(mocks.send).not.toHaveBeenCalled()
  })
})
