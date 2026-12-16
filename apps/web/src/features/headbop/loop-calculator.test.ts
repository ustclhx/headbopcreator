import { describe, expect, it } from 'vitest'
import { beatsToSeconds, EXPORT_FPS, exportFrames } from './audio/export-length.ts'
import { BPM_MAX, BPM_MIN } from './content.ts'
import { gifDelayCs } from './gif.ts'
import {
  CALC_BPM_MAX,
  CALC_BPM_MIN,
  CALC_DEFAULTS,
  LOOP_REPEATS,
  loopMath,
  makerBpm,
  makerLink,
  parseCalcQuery,
  toCalcQuery,
} from './loop-calculator.ts'
import { parseSettings } from './settings.ts'

describe('loopMath', () => {
  it('30 fps 下与工作台视频导出的帧数与时长完全一致', () => {
    for (let bpm = BPM_MIN; bpm <= BPM_MAX; bpm++) {
      for (const beats of [8, 16, 24]) {
        const r = loopMath({ bpm, beats, fps: EXPORT_FPS })!
        const exported = exportFrames(beatsToSeconds(beats, bpm))
        expect(r.frames).toBe(exported.frames)
        expect(r.frameSeconds).toBe(exported.seconds)
      }
    }
  })

  it('120 BPM × 8 拍 × 30 fps：每拍正好 15 帧，没有漂移', () => {
    const r = loopMath({ bpm: 120, beats: 8, fps: 30 })!
    expect(r.beatMs).toBe(500)
    expect(r.loopSeconds).toBe(4)
    expect(r.exactFrames).toBe(120)
    expect(r.frames).toBe(120)
    expect(r.driftMs).toBe(0)
    expect(r.framesPerBeat).toBe(15)
    expect(r.wholeFramesPerBeat).toBe(true)
  })

  it('128 BPM × 8 拍 × 30 fps：取整到 113 帧，每次循环长约 16.7 ms', () => {
    const r = loopMath({ bpm: 128, beats: 8, fps: 30 })!
    expect(r.loopSeconds).toBeCloseTo(3.75, 9)
    expect(r.exactFrames).toBeCloseTo(112.5, 9)
    // Math.round 把 .5 进到 113
    expect(r.frames).toBe(113)
    expect(r.driftMs).toBeCloseTo(16.667, 3)
    expect(r.repeatDriftMs).toBeCloseTo(16.667 * LOOP_REPEATS, 2)
    expect(r.wholeFramesPerBeat).toBe(false)
  })

  it('GIF 延时与工作台 GIF 导出同一公式，以 1/100 秒取整且不低于 2', () => {
    const at30 = loopMath({ bpm: 120, beats: 8, fps: 30 })!
    expect(at30.gif.delayCs).toBe(3)
    expect(at30.gif.delayCs).toBe(gifDelayCs(at30.frameSeconds, at30.frames))
    expect(at30.gif.frameMs).toBe(30)
    expect(at30.gif.loopSeconds).toBeCloseTo(3.6, 9)
    expect(at30.gif.driftMs).toBeCloseTo(-400, 6)
    expect(loopMath({ bpm: 120, beats: 8, fps: 25 })!.gif.driftMs).toBeCloseTo(0, 9)
    expect(loopMath({ bpm: 120, beats: 8, fps: 60 })!.gif.delayCs).toBe(2)
    expect(loopMath({ bpm: 120, beats: 8, fps: 24 })!.gif.delayCs).toBe(4)
  })

  it('边界值可算，越界与非法输入返回 null', () => {
    expect(loopMath({ ...CALC_DEFAULTS, bpm: CALC_BPM_MIN })).not.toBeNull()
    expect(loopMath({ ...CALC_DEFAULTS, bpm: CALC_BPM_MAX })).not.toBeNull()
    expect(loopMath({ ...CALC_DEFAULTS, bpm: 128.5 })).not.toBeNull()
    expect(loopMath({ ...CALC_DEFAULTS, bpm: CALC_BPM_MIN - 1 })).toBeNull()
    expect(loopMath({ ...CALC_DEFAULTS, bpm: CALC_BPM_MAX + 1 })).toBeNull()
    expect(loopMath({ ...CALC_DEFAULTS, bpm: Number.NaN })).toBeNull()
    expect(loopMath({ ...CALC_DEFAULTS, bpm: 0 })).toBeNull()
    expect(loopMath({ ...CALC_DEFAULTS, beats: 0 })).toBeNull()
    expect(loopMath({ ...CALC_DEFAULTS, beats: 2.5 })).toBeNull()
    expect(loopMath({ ...CALC_DEFAULTS, beats: 129 })).toBeNull()
    // @ts-expect-error 非法帧率
    expect(loopMath({ ...CALC_DEFAULTS, fps: 29 })).toBeNull()
  })
})

describe('Open in maker', () => {
  it('超出工作台范围时限制到 BPM_MIN–BPM_MAX，并与工作台读取地址的结果一致', () => {
    for (const bpm of [CALC_BPM_MIN, 69, 70, 128.4, 128.6, 190, 191, CALC_BPM_MAX]) {
      const href = makerLink(bpm)
      expect(href).toBe(`/?bpm=${makerBpm(bpm)}`)
      expect(parseSettings(href.slice(1)).bpm).toBe(makerBpm(bpm))
    }
    expect(makerBpm(CALC_BPM_MIN)).toBe(BPM_MIN)
    expect(makerBpm(CALC_BPM_MAX)).toBe(BPM_MAX)
  })
})

describe('地址同步', () => {
  it('查询串往返不变', () => {
    const input = { bpm: 174, beats: 16, fps: 60 } as const
    expect(parseCalcQuery(toCalcQuery(input))).toEqual(input)
    expect(toCalcQuery(CALC_DEFAULTS)).toBe('bpm=120&beats=8&fps=30')
  })

  it('缺失或非法的参数回到默认值', () => {
    expect(parseCalcQuery('')).toEqual(CALC_DEFAULTS)
    expect(parseCalcQuery('?bpm=abc&beats=-3&fps=29')).toEqual(CALC_DEFAULTS)
    expect(parseCalcQuery('?bpm=999&beats=8.5')).toEqual(CALC_DEFAULTS)
    expect(parseCalcQuery('?bpm=90&beats=12&fps=24')).toEqual({ bpm: 90, beats: 12, fps: 24 })
  })
})
