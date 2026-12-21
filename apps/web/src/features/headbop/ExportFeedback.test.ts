import { afterEach, describe, expect, it, vi } from 'vitest'
import { m } from '../../paraglide/messages.js'
import { deliverExport } from './ExportFeedback.tsx'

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
  const preview = vi.fn()
  const done = deliverExport({
    file: gif(),
    format: 'GIF',
    details: '480 × 480 px',
    locale,
    preview,
    note,
  })
  return { done, note, preview }
}

afterEach(() => {
  vi.unstubAllGlobals()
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
    const { done, note, preview } = run({ userAgent: IPHONE_INSTAGRAM })
    expect(await done).toBe('preview')
    expect(preview).toHaveBeenCalledTimes(1)
    expect(note).toHaveBeenCalledWith(
      `${m.headbop_export_status_preview({ format: 'GIF' }, { locale })} · 480 × 480 px`,
      m.headbop_export_bridge_title_preview({}, { locale }),
    )
  })
})
