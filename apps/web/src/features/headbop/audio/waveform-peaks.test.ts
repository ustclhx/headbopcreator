import { describe, expect, it } from 'vitest'
import { exportAudioSeconds } from './export-length.ts'
import {
  computePeaks,
  maxStart,
  playheadX,
  pointerToStart,
  resamplePeaks,
  selection,
  startMarkRects,
  waveLayout,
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
  it('按音频区宽度比例换算，取 0.1 秒精度', () => {
    const { audioWidth } = waveLayout(200, 180)
    expect(pointerToStart(audioWidth / 4, 200, 180)).toBe(45)
    expect(pointerToStart(audioWidth / 2, 200, 6)).toBe(3)
    expect(pointerToStart((audioWidth * 3) / 4, 200, 6)).toBe(4.5)
  })

  it('限制在 0 到滑杆最大值之间，点在静音区算拖到最右', () => {
    expect(pointerToStart(-20, 200, 180)).toBe(0)
    expect(pointerToStart(260, 200, 12.37)).toBe(maxStart(12.37))
    expect(pointerToStart(waveLayout(200, 12.37).slotX + 2, 200, 12.37)).toBe(maxStart(12.37))
    expect(maxStart(12.37)).toBe(12.3)
  })

  it('宽度或时长为 0 时返回 0', () => {
    expect(pointerToStart(10, 0, 30)).toBe(0)
    expect(pointerToStart(10, 100, 0)).toBe(0)
  })
})

const RATE = 48000
const sel = (start: number, seconds: number, duration: number) =>
  selection(start, seconds, Math.round(duration * RATE), RATE)

describe('selection', () => {
  it('起点 179.5 秒、180 秒音频、120 BPM 导出 8 拍（4 秒）：选段到 183.5 秒，有声 0.5 秒、末尾 3.5 秒静音', () => {
    const seconds = exportAudioSeconds((8 * 60) / 120)
    expect(maxStart(180)).toBe(180)
    expect(sel(179.5, seconds, 180)).toEqual({
      start: 179.5,
      end: 183.5,
      audioSeconds: 0.5,
      silent: 3.5,
    })
  })

  it('选段落在音频内时没有静音', () => {
    expect(sel(54, 4, 180).silent).toBe(0)
    expect(sel(176, 4, 180).silent).toBe(0)
  })

  it('不足 0.1 秒的静音也算静音，不提前舍入', () => {
    const s = sel(54, 4, 57.97)
    expect(s.silent).toBeGreaterThan(0)
    expect(s.silent).toBeCloseTo(0.03, 5)
  })

  it('静音按导出的帧时长计算：55.02 秒音频从 54 秒起、73 BPM 8 拍', () => {
    const seconds = exportAudioSeconds((8 * 60) / 73)
    expect(seconds).toBeCloseTo(197 / 30, 9)
    expect(sel(54, seconds, 55.02).silent).toBeCloseTo(197 / 30 - 1.02, 4)
  })
})

describe('waveLayout', () => {
  it('390 宽手机（画布 330）、180 秒音频从 179.5 秒起：有声高亮与静音区不重叠，起点在接缝前', () => {
    const width = 330
    const lay = waveLayout(width, 180)
    const s = sel(179.5, exportAudioSeconds(4), 180)
    const x0 = lay.x(s.start)
    const x1 = lay.x(s.start + s.audioSeconds)
    expect(x1).toBeGreaterThan(x0)
    expect(x1).toBeLessThanOrEqual(lay.audioWidth)
    expect(lay.audioWidth).toBeLessThan(lay.slotX)
    expect(x0).toBeLessThan(lay.slotX)
    expect(lay.silentX(0)).toBe(lay.slotX)
    expect(lay.silentX(1)).toBe(width)
  })

  it('音频区宽度与选段无关，拖动时不变', () => {
    expect(waveLayout(330, 180).audioWidth).toBe(waveLayout(330, 6).audioWidth)
  })
})

describe('起点标记与高亮', () => {
  it('180 秒音频、179.5 秒起点、120 BPM 8 拍、330 像素画布：中间一行仍能看到有声高亮', () => {
    const rate = 48000
    const sel = selection(179.5, exportAudioSeconds(4), 180 * rate, rate)
    const lay = waveLayout(330, 180)
    const x0 = lay.x(179.5)
    const x1 = lay.x(179.5 + sel.audioSeconds)
    expect(x1).toBeGreaterThan(x0)
    const height = 48
    const middle = height / 2
    const covered = startMarkRects(x0, height, lay.audioWidth).filter(
      (r) => r.y <= middle && middle < r.y + r.h,
    )
    expect(covered).toEqual([])
  })
})

describe('playheadX', () => {
  const rate = 48000
  it('83 BPM 8 拍、180 秒音频、起点 1 秒：选段在文件内，播放头始终在音频区', () => {
    const seconds = (8 * 60) / 83
    const preview = selection(1, seconds, 180 * rate, rate)
    const lay = waveLayout(330, 180)
    expect(preview.silent).toBe(0)
    for (let t = 0; t < seconds; t += 0.01) {
      expect(playheadX(lay, 1, t, preview)).toBeLessThan(lay.slotX)
    }
    // 循环末尾略超出时也不跳右槽
    expect(playheadX(lay, 1, seconds + 0.01, preview)).toBeLessThan(lay.slotX)
  })

  it('预览确有补静音：播放过有声部分后进入右侧静音区', () => {
    const preview = selection(52, 4, 55 * rate, rate)
    const lay = waveLayout(330, 55)
    expect(playheadX(lay, 52, 1, preview)).toBeLessThan(lay.slotX)
    expect(playheadX(lay, 52, 3.5, preview)).toBeGreaterThanOrEqual(lay.slotX)
  })
})
