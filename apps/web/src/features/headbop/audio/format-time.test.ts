import { describe, expect, it } from 'vitest'
import { formatSeconds, formatTime } from './format-time.ts'

describe('formatTime', () => {
  it('先舍入到 0.1 秒再拆分钟，不出 0:60.0', () => {
    // 121 BPM、8 拍、起点 56 秒：结束约 59.967 秒
    expect(formatTime(56 + (8 * 60) / 121)).toBe('1:00.0')
    expect(formatTime(119.96)).toBe('2:00.0')
  })

  it('常规时间', () => {
    expect(formatTime(0)).toBe('0:00.0')
    expect(formatTime(65.34)).toBe('1:05.3')
    expect(formatTime(183.5)).toBe('3:03.5')
  })
})

describe('formatSeconds', () => {
  it('取到 0.1 秒，整数不带小数', () => {
    expect(formatSeconds(3.5)).toBe('3.5')
    expect(formatSeconds(4.0000001)).toBe('4')
  })
})
