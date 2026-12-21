import { describe, expect, it, vi } from 'vitest'
import {
  type DeliveryUi,
  deliverFile,
  isIosInAppBrowser,
  type NavigatorLike,
  saveRoute,
} from './export-delivery.ts'
import { ExportGate, REPEAT_MS } from './export-gate.ts'

const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'
const IPHONE_INSTAGRAM =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0.0.0.0'
const IPHONE_TIKTOK =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Safari/604.1 musical_ly_37.0.0'
const IPHONE_CHROME =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1'
const DESKTOP_CHROME =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'

const gif = () => new File([new Uint8Array([1])], 'a.gif', { type: 'image/gif' })

function nav(userAgent: string, share?: () => Promise<void>): NavigatorLike {
  return share ? { userAgent, canShare: () => true, share } : { userAgent }
}

function ui() {
  return {
    download: vi.fn(),
    downloaded: vi.fn(),
    ready: vi.fn(),
    preview: vi.fn(),
    shared: vi.fn(),
  } satisfies DeliveryUi
}

const domError = (name: string) => Object.assign(new Error(name), { name })

describe('saveRoute', () => {
  it('应用内浏览器按 UA 识别；iOS 版 Chrome 与 Safari 不算', () => {
    expect(isIosInAppBrowser(nav(IPHONE_INSTAGRAM))).toBe(true)
    expect(isIosInAppBrowser(nav(IPHONE_TIKTOK))).toBe(true)
    expect(isIosInAppBrowser(nav(IPHONE_SAFARI))).toBe(false)
    expect(isIosInAppBrowser(nav(IPHONE_CHROME))).toBe(false)
    // 报桌面 UA 的 iPadOS 靠多点触控识别
    expect(isIosInAppBrowser({ userAgent: DESKTOP_CHROME, maxTouchPoints: 5 })).toBe(false)
  })

  it('桌面即使能分享也照常下载；手机能分享走分享', () => {
    const share = () => Promise.resolve()
    expect(saveRoute(nav(DESKTOP_CHROME, share), gif())).toBe('download')
    expect(saveRoute(nav(IPHONE_SAFARI, share), gif())).toBe('share')
    expect(saveRoute(nav(IPHONE_SAFARI), gif())).toBe('download')
    expect(saveRoute(nav(IPHONE_INSTAGRAM), gif())).toBe('preview')
  })
})

describe('deliverFile', () => {
  it('能分享时打开分享面板，并给出带保存按钮的通知', async () => {
    const share = vi.fn(() => Promise.resolve())
    const u = ui()
    expect(await deliverFile(nav(IPHONE_SAFARI, share), gif(), u)).toBe('shared')
    expect(share).toHaveBeenCalledTimes(1)
    expect(u.ready).toHaveBeenCalledTimes(1)
    expect(u.download).not.toHaveBeenCalled()
  })

  it('用户取消分享不算失败：不下载、不预览，保存按钮还能再开面板', async () => {
    const share = vi.fn((): Promise<void> => Promise.reject(domError('AbortError')))
    const u = ui()
    expect(await deliverFile(nav(IPHONE_SAFARI, share), gif(), u)).toBe('cancelled')
    expect(u.download).not.toHaveBeenCalled()
    expect(u.preview).not.toHaveBeenCalled()
    const save = u.ready.mock.calls[0]?.[1] as () => void
    share.mockImplementationOnce(() => Promise.resolve())
    expect(u.shared).toHaveBeenCalledTimes(1)
    save()
    expect(share).toHaveBeenCalledTimes(2)
    await vi.waitFor(() => expect(u.shared).toHaveBeenCalledTimes(2))
  })

  it('点击手势已失效时留给保存按钮，不退回下载', async () => {
    const share = vi.fn(() => Promise.reject(domError('NotAllowedError')))
    const u = ui()
    expect(await deliverFile(nav(IPHONE_SAFARI, share), gif(), u)).toBe('needs-gesture')
    expect(u.ready).toHaveBeenCalledTimes(1)
    expect(u.shared).not.toHaveBeenCalled()
    expect(u.download).not.toHaveBeenCalled()
  })

  it('iOS 应用内浏览器不能分享时退回预览，不静默下载', async () => {
    const u = ui()
    expect(await deliverFile(nav(IPHONE_INSTAGRAM), gif(), u)).toBe('preview')
    expect(u.preview).toHaveBeenCalledTimes(1)
    expect(u.download).not.toHaveBeenCalled()
  })

  it('应用内浏览器分享出错时退回预览', async () => {
    const share = vi.fn(() => Promise.reject(new TypeError('x')))
    const u = ui()
    expect(await deliverFile(nav(IPHONE_INSTAGRAM, share), gif(), u)).toBe('failed')
    expect(u.preview).toHaveBeenCalledTimes(1)
  })

  it('桌面照常下载并提示已下载', async () => {
    const u = ui()
    expect(await deliverFile(nav(DESKTOP_CHROME), gif(), u)).toBe('download')
    expect(u.download).toHaveBeenCalledTimes(1)
    expect(u.downloaded).toHaveBeenCalledTimes(1)
  })
})

describe('ExportGate', () => {
  it('同步上锁：结束前同一帧里的连续点击都不开新导出', () => {
    const gate = new ExportGate<'gif' | 'png'>()
    expect(gate.begin('gif', 0).kind).toBe('start')
    expect(gate.begin('gif', 0).kind).toBe('busy')
    expect(gate.begin('png', 0).kind).toBe('busy')
    gate.end()
    expect(gate.begin('gif', 1).kind).toBe('start')
  })

  it('成功后短时间内重复点同一格式交回同一份文件；换格式、过时或设置变了才重新导出', () => {
    const gate = new ExportGate<'gif' | 'png'>()
    const file = gif()
    gate.begin('gif', 0)
    gate.succeed('gif', file, 100)
    gate.end()
    expect(gate.begin('gif', 200)).toEqual({ kind: 'repeat', format: 'gif', file })
    expect(gate.begin('png', 200).kind).toBe('start')
    gate.end()
    expect(gate.begin('gif', 100 + REPEAT_MS).kind).toBe('start')
    gate.end()
    gate.succeed('gif', file, 0)
    gate.invalidate()
    expect(gate.begin('gif', 1).kind).toBe('start')
  })
})
