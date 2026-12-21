// @vitest-environment happy-dom

import { toast } from '@headbopcreator/ui'
import { act, cleanup, render } from '@testing-library/react'
import { type ReactNode, StrictMode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { m } from '../../paraglide/messages.js'
import ExportFeedback, {
  deliverExport,
  getPreview,
  notifyFailure,
  setPreview,
} from './ExportFeedback.tsx'

vi.mock('@headbopcreator/ui', async (importOriginal) => {
  const ui = await importOriginal<typeof import('@headbopcreator/ui')>()
  return {
    ...ui,
    // 不挂真实通知层与弹窗动效：只看关没关、开没开
    Toaster: () => null,
    Dialog: ({ children }: { children?: ReactNode }) => children,
    toast: Object.assign(vi.fn(), { success: vi.fn(), error: vi.fn(), dismiss: vi.fn() }),
  }
})

const IPHONE_SAFARI =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'
const IPHONE_INSTAGRAM =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0.0.0.0'

const locale = 'en' as const
const gif = () => new File([new Uint8Array([1])], 'a.gif', { type: 'image/gif' })
const domError = (name: string) => Object.assign(new Error(name), { name })

function run(nav: object) {
  vi.stubGlobal('navigator', nav)
  const note = vi.fn()
  const done = deliverExport({
    file: gif(),
    format: 'GIF',
    details: '480 × 480 px',
    locale,
    note,
  })
  return { done, note }
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.mocked(toast.dismiss).mockClear()
  setPreview(null)
})

describe('deliverExport 的状态行与提示卡标题', () => {
  it('分享路线：先说已生成可保存，分享面板打开后改说已打开分享，不再说下载', async () => {
    const { done, note } = run({
      userAgent: IPHONE_SAFARI,
      canShare: () => true,
      share: () => Promise.resolve(),
    })
    expect(note).toHaveBeenNthCalledWith(
      1,
      `${m.headbop_export_ready({ format: 'GIF' }, { locale })} · 480 × 480 px`,
      m.headbop_export_bridge_title_ready({}, { locale }),
    )
    expect(await done).toBe('shared')
    expect(note).toHaveBeenLastCalledWith(
      `${m.headbop_export_status_shared({ format: 'GIF' }, { locale })} · 480 × 480 px`,
      m.headbop_export_bridge_title_shared({}, { locale }),
    )
    for (const [, title] of note.mock.calls)
      expect(title).not.toBe(m.headbop_export_bridge_title({}, { locale }))
  })

  it('分享取消也算打开过分享；手势失效时停在已生成可保存', async () => {
    const cancelled = run({
      userAgent: IPHONE_SAFARI,
      canShare: () => true,
      share: () => Promise.reject(domError('AbortError')),
    })
    expect(await cancelled.done).toBe('cancelled')
    expect(cancelled.note).toHaveBeenLastCalledWith(
      expect.stringContaining(m.headbop_export_status_shared({ format: 'GIF' }, { locale })),
      m.headbop_export_bridge_title_shared({}, { locale }),
    )

    const expired = run({
      userAgent: IPHONE_SAFARI,
      canShare: () => true,
      share: () => Promise.reject(domError('NotAllowedError')),
    })
    expect(await expired.done).toBe('needs-gesture')
    expect(expired.note).toHaveBeenCalledTimes(1)
    expect(expired.note).toHaveBeenLastCalledWith(
      expect.stringContaining(m.headbop_export_ready({ format: 'GIF' }, { locale })),
      m.headbop_export_bridge_title_ready({}, { locale }),
    )
  })

  it('应用内浏览器预览路线：说已打开预览', async () => {
    const { done, note } = run({ userAgent: IPHONE_INSTAGRAM })
    expect(await done).toBe('preview')
    await vi.waitFor(() => expect(getPreview()?.kind).toBe('image'))
    expect(note).toHaveBeenCalledWith(
      `${m.headbop_export_status_preview({ format: 'GIF' }, { locale })} · 480 × 480 px`,
      m.headbop_export_bridge_title_preview({}, { locale }),
    )
  })
})

describe('通知层的清理', () => {
  it('视频预览被替换、关闭时回收旧的 blob 地址；工作台卸载时也回收', async () => {
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    const gate = {}
    const view = render(<ExportFeedback gate={gate} />)
    act(() => setPreview({ src: 'blob:first', kind: 'video', format: 'MP4' }))
    act(() => setPreview({ src: 'blob:second', kind: 'video', format: 'MP4' }))
    expect(revoke).toHaveBeenCalledWith('blob:first')
    expect(revoke).not.toHaveBeenCalledWith('blob:second')
    view.unmount()
    await Promise.resolve()
    expect(revoke).toHaveBeenCalledWith('blob:second')
    expect(getPreview()).toBeNull()
    revoke.mockRestore()
  })

  it('设置变了或工作台卸载时关掉还能分享旧文件的保存通知', async () => {
    const gate: { onInvalidate?: (() => void) | undefined } = {}
    const view = render(<ExportFeedback gate={gate} />)
    gate.onInvalidate?.()
    expect(toast.dismiss).toHaveBeenCalledTimes(1)
    view.unmount()
    await Promise.resolve()
    expect(toast.dismiss).toHaveBeenCalledTimes(2)
    expect(gate.onInvalidate).toBeUndefined()
  })

  it('开发模式 StrictMode 卸载又重挂时不关掉刚弹出的失败提示', async () => {
    const gate: { onInvalidate?: (() => void) | undefined } = {}
    render(
      <StrictMode>
        <ExportFeedback gate={gate} />
      </StrictMode>,
    )
    await Promise.resolve()
    expect(toast.dismiss).not.toHaveBeenCalled()
    expect(gate.onInvalidate).toBeTypeOf('function')
  })

  it('失败或作废的提示弹成错误通知，替换掉上一次的完成通知', () => {
    notifyFailure(m.headbop_export_stale({}, { locale }))
    expect(toast.error).toHaveBeenCalledWith(m.headbop_export_stale({}, { locale }), {
      id: 'headbop-export',
    })
  })
})
