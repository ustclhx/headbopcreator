import { describe, expect, it } from 'vitest'
import {
  computePeaks,
  maxStart,
  pointerToStart,
  resamplePeaks,
  selection,
} from './waveform-peaks.ts'

describe('computePeaks', () => {
  it('每段取所有声道的最大绝对值并归一', () => {
    const left = new Float32Array([0.1, -0.2, 0, 0, 0.05, 0, 0, 0])
    const right = new Float32Array([0, 0, 0, -0.4, 0, 0, 0, 0.1])
    const peaks = Array.from(computePeaks([left, right], 4), (v) => Number(v.toFixed(5)))
    expect(peaks).toEqual([0.5, 1, 0.125, 0.25])
  })

  it('全静音与空数据不出 NaN', () => {
    expect(Array.from(computePeaks([new Float32Array(8)], 4))).toEqual([0, 0, 0, 0])
    expect(Array.from(computePeaks([], 2))).toEqual([0, 0])
  })

  it('桶数多于采样数时每个采样仍落进某个桶', () => {
    const peaks = computePeaks([new Float32Array([1, -0.5])], 4)
    expect(Math.max(...peaks)).toBe(1)
    expect(Array.from(peaks)).toContain(0.5)
  })
})

describe('resamplePeaks', () => {
  it('按列取所含桶的最大值', () => {
    const peaks = new Float32Array([0.1, 0.5, 0.2, 0.9, 0.3, 0.4])
    expect(Array.from(resamplePeaks(peaks, 3)).map((v) => v.toFixed(1))).toEqual([
      '0.5',
      '0.9',
      '0.4',
    ])
  })

  it('列数多于桶数时每列至少取一个桶', () => {
    expect(Array.from(resamplePeaks(new Float32Array([0.5, 1]), 4))).toEqual([0.5, 0.5, 1, 1])
  })
})

describe('pointerToStart', () => {
  it('按横坐标比例换算，取 0.1 秒精度', () => {
    expect(pointerToStart(50, 200, 180)).toBe(45)
    expect(pointerToStart(1, 300, 180)).toBe(0.6)
  })

  it('限制在 0 到滑杆最大值之间', () => {
    expect(pointerToStart(-20, 200, 180)).toBe(0)
    expect(pointerToStart(260, 200, 12.37)).toBe(maxStart(12.37))
    expect(maxStart(12.37)).toBe(12.3)
  })

  it('宽度或时长为 0 时返回 0', () => {
    expect(pointerToStart(10, 0, 30)).toBe(0)
    expect(pointerToStart(10, 100, 0)).toBe(0)
  })
})

describe('selection', () => {
  it('起点 179.5 秒、180 秒音频、120 BPM 导出 8 拍（4 秒）：选段到 183.5 秒，末尾 3.5 秒静音', () => {
    const seconds = (8 * 60) / 120
    expect(maxStart(180)).toBe(180)
    expect(selection(179.5, seconds, 180)).toEqual({
      start: 179.5,
      end: 183.5,
      audioEnd: 180,
      silent: 3.5,
    })
  })

  it('选段落在音频内时没有静音', () => {
    expect(selection(54, 4, 180).silent).toBe(0)
    expect(selection(176, 4, 180).silent).toBe(0)
  })
})
