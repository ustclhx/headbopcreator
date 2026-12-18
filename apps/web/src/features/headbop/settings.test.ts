import { describe, expect, it } from 'vitest'
import { RATIOS } from './engine.ts'
import {
  DEFAULTS,
  GIF_SIZES,
  gifDimensions,
  isOwnQueryWrite,
  PHOTO_START_HREF,
  PRESET_PENDING_ATTR,
  parseSettings,
  parseStartMode,
  presetPendingScript,
  STUDIO_QUERY_KEYS,
  toQuery,
} from './settings.ts'

// 首页把参数写回地址栏后，路由会把这次回写当作地址变化通知页面；
// 若被当成站内跳转，就会把刚从 AI 页载入的头像（照片模式）切回内置角色。
describe('isOwnQueryWrite', () => {
  const written = toQuery({ ...DEFAULTS, bpm: 128, bg: 'solid', bc: '#aabbcc', top: 'hi' })

  it('认出本页自己的回写，查询串格式不同也算', () => {
    expect(isOwnQueryWrite(`?${written}`, written)).toBe(true)
    // 路由会重新编排查询串：顺序、编码都可能变
    const reordered = new URLSearchParams(written)
    const reversed = new URLSearchParams([...reordered.entries()].reverse())
    expect(isOwnQueryWrite(`?${reversed.toString()}`, written)).toBe(true)
  })

  it('参数不同或还没写回过时按站内跳转处理', () => {
    const other = toQuery({ ...parseSettings(written), c: 'cat' })
    expect(other).not.toBe(written)
    expect(isOwnQueryWrite(`?${other}`, written)).toBe(false)
    expect(isOwnQueryWrite(`?${written}`, null)).toBe(false)
  })
})

// /photo-headbop-maker 的主按钮带 mode=photo 进工作台；这个参数只决定进入时的模式，不进分享链接
describe('parseStartMode', () => {
  it('mode=photo 进照片模式，没有或其他值都是内置角色', () => {
    expect(parseStartMode('?mode=photo')).toBe('photo')
    expect(parseStartMode('mode=photo&c=cat&bpm=128')).toBe('photo')
    expect(parseStartMode('')).toBe('character')
    expect(parseStartMode('?mode=video')).toBe('character')
    expect(parseStartMode('?mode=PHOTO')).toBe('character')
  })

  it('不影响其他设置，也不写进分享链接与回写的地址', () => {
    expect(parseSettings('?mode=photo')).toEqual(DEFAULTS)
    const settings = parseSettings('?mode=photo&c=cat&s=snappy&bpm=128')
    expect(toQuery(settings)).not.toContain('mode')
    // 回写后路由回报的地址不带 mode，仍认作本页自己的回写
    expect(isOwnQueryWrite(`?${toQuery(settings)}`, toQuery(settings))).toBe(true)
  })
})

// GIF 尺寸：480 是加选项之前的导出尺寸（默认），128 给聊天表情；按长边缩放、保持比例
describe('GIF 尺寸', () => {
  it('默认 480，与加选项之前的计算相同；128 按长边缩放', () => {
    expect(DEFAULTS.gif).toBe(480)
    expect(GIF_SIZES[0]).toBe(DEFAULTS.gif)
    for (const ratio of RATIOS) {
      const old = 480 / Math.max(ratio.w, ratio.h)
      expect(gifDimensions(ratio, 480)).toEqual({
        w: Math.round(ratio.w * old),
        h: Math.round(ratio.h * old),
      })
    }
    expect(gifDimensions({ w: 720, h: 720 }, 128)).toEqual({ w: 128, h: 128 })
    expect(gifDimensions({ w: 540, h: 960 }, 128)).toEqual({ w: 72, h: 128 })
    expect(gifDimensions({ w: 960, h: 540 }, 128)).toEqual({ w: 128, h: 72 })
    expect(gifDimensions({ w: 540, h: 960 }, 480)).toEqual({ w: 270, h: 480 })
  })

  it('gif=128 生效，没有或乱值回默认', () => {
    expect(parseSettings('?gif=128').gif).toBe(128)
    expect(parseSettings('?gif=480').gif).toBe(480)
    for (const bad of ['', '?gif=', '?gif=256', '?gif=128px', '?gif=abc', '?gif=0128', '?gif=720'])
      expect(parseSettings(bad).gif, bad).toBe(DEFAULTS.gif)
  })

  it('与比例等画布设置一样：非默认才写进分享链接，往返不变', () => {
    expect(toQuery(DEFAULTS)).not.toContain('gif')
    const small = parseSettings('?c=cat&bg=transparent&gif=128')
    expect(new URLSearchParams(toQuery(small)).get('gif')).toBe('128')
    expect(parseSettings(toQuery(small))).toEqual(small)
    expect(isOwnQueryWrite(`?${toQuery(small)}`, toQuery(small))).toBe(true)
  })
})

describe('首帧标记脚本（presetPendingScript）', () => {
  /** 在给定查询串下执行内联脚本，返回 <html> 是否被打上标记 */
  function marks(search: string) {
    const attrs = new Set<string>()
    const run = new Function('location', 'document', presetPendingScript())
    run({ search }, { documentElement: { setAttribute: (name: string) => attrs.add(name) } })
    return attrs.has(PRESET_PENDING_ATTR)
  }

  it('判断名单覆盖工作台会读、会写的全部参数', () => {
    const written = new URLSearchParams(
      toQuery({
        ...DEFAULTS,
        amp: 1.5,
        bg: 'solid',
        r: '9:16',
        top: 'a',
        bot: 'b',
        fx: true,
        gif: 128,
      }),
    )
    for (const key of written.keys()) expect(STUDIO_QUERY_KEYS).toContain(key)
    for (const key of new URLSearchParams(PHOTO_START_HREF.split('?')[1]).keys())
      expect(STUDIO_QUERY_KEYS).toContain(key)
  })

  it('裸地址与只带来源参数不打标记，带任一工作台参数（含乱写的值）打标记', () => {
    expect(marks('')).toBe(false)
    expect(marks('?utm_source=x&utm_medium=email&ref=y')).toBe(false)
    expect(marks('?gif=128')).toBe(true)
    expect(marks('?utm_source=x&mode=photo')).toBe(true)
    expect(marks('?bg=nonsense')).toBe(true)
  })
})
