import { describe, expect, it } from 'vitest'
import { DEFAULTS, isOwnQueryWrite, parseSettings, toQuery } from './settings.ts'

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
