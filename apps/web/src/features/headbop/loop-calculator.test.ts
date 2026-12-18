import { describe, expect, it } from 'vitest'
import {
  EXPORT_FPS,
  exportAudioSeconds,
  exportFrames,
  frameCount,
  hasBpmPrecision,
  studioGif,
} from './audio/export-length.ts'
import { BPM_MAX, BPM_MIN } from './content.ts'
import {
  CALC_BPM_MAX,
  CALC_BPM_MIN,
  CALC_DEFAULTS,
  LOOP_REPEATS,
  loopMath,
  makerBpm,
  makerGif,
  makerLink,
  parseCalcQuery,
  signedMs,
  toCalcQuery,
  withCalcQuery,
} from './loop-calculator.ts'
import { parseSettings } from './settings.ts'

describe('loopMath', () => {
  it('30 fps 下与工作台视频导出的帧数与时长完全一致', () => {
    for (let bpm = BPM_MIN; bpm <= BPM_MAX; bpm++) {
      for (const beats of [8, 16, 24]) {
        const r = loopMath({ bpm, beats, fps: EXPORT_FPS })!
        const exported = exportFrames(beats, bpm)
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

  it('手算表：帧数、视频时长与漂移（期望值独立写死）', () => {
    // [BPM, 拍, fps, 整帧, 视频秒, 单轮漂移 ms]
    const cases = [
      [70, 8, 24, 165, 6.875, 17.857],
      [128, 8, 30, 113, 3.766667, 16.667],
      [128, 16, 30, 225, 7.5, 0],
      [174, 8, 30, 83, 2.766667, 8.046],
      [190, 8, 60, 152, 2.533333, 7.018],
      [137.5, 7, 25, 76, 3.04, -14.545],
      [260, 8, 30, 55, 1.833333, -12.821],
      [120, 8, 30, 120, 4, 0],
      // 数学上正好半帧，浮点会落在 .5 下方：必须进位
      [200, 17, 25, 128, 5.12, 20],
      [144, 79, 30, 988, 32.933333, 16.667],
      // 1440 ÷ 261.82 = 5.49996… 帧，低于半帧取 5（审查给的 261.8182 超过两位小数，现在不接受）
      [261.82, 1, 24, 5, 0.208333, -20.832],
    ] as const
    for (const [bpm, beats, fps, frames, seconds, drift] of cases) {
      const r = loopMath({ bpm, beats, fps })!
      expect(r.frames, `${bpm}/${beats}/${fps}`).toBe(frames)
      expect(r.frameSeconds).toBeCloseTo(seconds, 6)
      expect(r.driftMs).toBeCloseTo(drift, 3)
      expect(r.videoOnTime).toBe(drift === 0)
    }
  })

  it('半帧取整按整数精确判断：正好半帧进位，差一点点也不进位', () => {
    // 数学上正好 127.5、987.5，浮点会算成略低于 .5
    expect(frameCount(17, 200, 25)).toBe(128)
    expect(frameCount(79, 144, 30)).toBe(988)
    expect(frameCount(8, 128, 30)).toBe(113)
    // 1440 ÷ 261.82 = 5.499961…：低于半帧
    expect(frameCount(1, 261.82, 24)).toBe(5)
    // 1440 ÷ 261.81 = 5.500171…：高于半帧
    expect(frameCount(1, 261.81, 24)).toBe(6)
    // 128 × 6000 × 60 ÷ 12801 = 3599.71…；128 × 6000 × 60 ÷ 30001 = 1535.94…
    expect(frameCount(128, 128.01, 60)).toBe(3600)
    expect(frameCount(128, 300.01, 60)).toBe(1536)
  })

  it('BPM 最多两位小数', () => {
    expect(hasBpmPrecision(128.5)).toBe(true)
    expect(hasBpmPrecision(261.82)).toBe(true)
    expect(hasBpmPrecision(128.35)).toBe(true)
    expect(hasBpmPrecision(261.8182)).toBe(false)
    expect(hasBpmPrecision(120.001)).toBe(false)
    expect(loopMath({ ...CALC_DEFAULTS, bpm: 261.8182 })).toBeNull()
    expect(parseCalcQuery('?bpm=120.001').bpm).toBe(CALC_DEFAULTS.bpm)
    expect(parseCalcQuery('?bpm=120.01').bpm).toBe(120.01)
  })

  it('准时与漂移用同一判据：只有漂移正好为 0 才算准时，很小的漂移不显示成 0', () => {
    // 120.01 BPM × 8 拍 × 30 fps：119.99 帧取 120，单轮 +0.33 ms
    const r = loopMath({ bpm: 120.01, beats: 8, fps: 30 })!
    expect(r.frames).toBe(120)
    expect(r.videoOnTime).toBe(false)
    expect(signedMs(r.driftMs)).toBe('+0.3 ms')
    expect(signedMs(r.repeatDriftMs)).toBe('+3.3 ms')
    // 299.99 BPM × 1 拍 × 60 fps：12.0004 帧取 12，单轮 −0.0067 ms
    const tiny = loopMath({ bpm: 299.99, beats: 1, fps: 60 })!
    expect(tiny.videoOnTime).toBe(false)
    expect(signedMs(tiny.driftMs)).toBe('Less than 0.1 ms')
    expect(signedMs(tiny.repeatDriftMs)).toBe('Less than 0.1 ms')
    // 先比阈值再取整：120.01 / 2 拍 / 24 fps 单轮约 +0.083 ms，119.99 约 −0.083 ms
    const up = loopMath({ bpm: 120.01, beats: 2, fps: 24 })!
    const down = loopMath({ bpm: 119.99, beats: 2, fps: 24 })!
    expect(up.driftMs).toBeGreaterThan(0)
    expect(down.driftMs).toBeLessThan(0)
    expect(signedMs(up.driftMs)).toBe('Less than 0.1 ms')
    expect(signedMs(down.driftMs)).toBe('Less than 0.1 ms')
    expect(signedMs(0.1)).toBe('+0.1 ms')
    expect(signedMs(-0.1)).toBe('−0.1 ms')
    expect(signedMs(0)).toBe('0 ms')
  })

  it('显示值是否精确按整数判断', () => {
    const r = loopMath({ bpm: 128, beats: 8, fps: 30 })!
    // 60 ÷ 128 = 0.46875：4 位小数显示 0.4688 不精确；3.75 s、112.5 帧精确
    expect(r.signs).toEqual({
      beatSeconds: '≈',
      loopSeconds: '=',
      exactFrames: '=',
      framesPerBeat: '≈',
    })
    expect(loopMath({ bpm: 120, beats: 8, fps: 30 })!.signs).toEqual({
      beatSeconds: '=',
      loopSeconds: '=',
      exactFrames: '=',
      framesPerBeat: '=',
    })
  })

  it('128 BPM × 16 拍 × 30 fps：每拍不在整帧上，但整段正好 225 帧、没有漂移', () => {
    const r = loopMath({ bpm: 128, beats: 16, fps: 30 })!
    expect(r.wholeFramesPerBeat).toBe(false)
    expect(r.videoOnTime).toBe(true)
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

describe('工作台导出不变', () => {
  // 修改前工作台的写法（照抄旧代码，不调用共用函数）
  const oldVideoFrames = (beats: number, bpm: number) => Math.round(((beats * 60) / bpm) * 30)
  const oldAudioSeconds = (beats: number, bpm: number) =>
    Math.min((beats * 60) / bpm, oldVideoFrames(beats, bpm) / 30)
  const oldGif = (bpm: number) => {
    const target = bpm >= 120 ? 2 : 1.5
    const beats = Math.max(2, Math.round((target * bpm) / 60 / 2) * 2)
    const seconds = (beats * 60) / bpm
    const n = Math.max(2, Math.round(seconds * 25))
    return { seconds, n, delayCs: Math.max(2, Math.round((seconds * 100) / n)) }
  }

  it('70–190 整数 BPM × 8/16/24 拍 × 30 fps：视频帧数、时长与音轨时长与修改前全同', () => {
    for (let bpm = BPM_MIN; bpm <= BPM_MAX; bpm++)
      for (const beats of [8, 16, 24]) {
        expect(exportFrames(beats, bpm).frames, `${bpm}/${beats}`).toBe(oldVideoFrames(beats, bpm))
        expect(exportFrames(beats, bpm).seconds).toBe(oldVideoFrames(beats, bpm) / 30)
        expect(exportAudioSeconds(beats, bpm)).toBe(oldAudioSeconds(beats, bpm))
      }
  })

  it('70–190 整数 BPM：GIF 的拍长、帧数与延时与修改前全同，拍数只有 2、4、6', () => {
    for (let bpm = BPM_MIN; bpm <= BPM_MAX; bpm++) {
      const gif = studioGif(bpm)
      const old = oldGif(bpm)
      expect(gif.seconds, String(bpm)).toBe(old.seconds)
      expect(gif.frames, String(bpm)).toBe(old.n)
      expect(gif.delayCs, String(bpm)).toBe(old.delayCs)
      expect([2, 4, 6]).toContain(gif.beats)
    }
  })
})

describe('工作台 GIF', () => {
  it('128 BPM：4 拍、47 帧 × 40 ms，1.880 s，比 1.875 s 长 5 ms，每帧长约 0.106 ms', () => {
    const gif = makerGif(128)
    expect(gif).toMatchObject({ bpm: 128, beats: 4, frames: 47, delayCs: 4, frameMs: 40 })
    expect(gif.beatSeconds).toBeCloseTo(1.875, 9)
    expect(gif.gifSeconds).toBeCloseTo(1.88, 9)
    expect(gif.errorMs).toBe(5)
    expect(gif.frameErrorMs).toBeCloseTo(40 - 1875 / 47, 9)
    expect(gif.onBeat).toBe(false)
  })

  it('120 BPM 正好 50 帧 × 40 ms；90 BPM 2 拍偏短；超出范围与小数按工作台实际打开的 BPM', () => {
    expect(makerGif(120)).toMatchObject({ beats: 4, frames: 50, frameMs: 40 })
    expect(makerGif(120).errorMs).toBe(0)
    expect(makerGif(120).onBeat).toBe(true)
    // 90 BPM：2 拍 1.333 s，33 帧 × 40 ms = 1.320 s
    expect(makerGif(90)).toMatchObject({ beats: 2, frames: 33, frameMs: 40 })
    expect(makerGif(90).errorMs).toBeCloseTo(-13.333, 3)
    expect(makerGif(260).bpm).toBe(190)
    expect(makerGif(40).bpm).toBe(70)
    expect(makerGif(128.5).bpm).toBe(129)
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

  it('只改计算器自己的三个键，保留 utm_* 等其他参数', () => {
    expect(withCalcQuery('?utm_source=x&bpm=100&ref=y', { bpm: 128, beats: 16, fps: 60 })).toBe(
      'utm_source=x&bpm=128&ref=y&beats=16&fps=60',
    )
  })

  it('缺失或非法的参数回到默认值', () => {
    expect(parseCalcQuery('')).toEqual(CALC_DEFAULTS)
    expect(parseCalcQuery('?bpm=abc&beats=-3&fps=29')).toEqual(CALC_DEFAULTS)
    expect(parseCalcQuery('?bpm=999&beats=8.5')).toEqual(CALC_DEFAULTS)
    expect(parseCalcQuery('?bpm=90&beats=12&fps=24')).toEqual({ bpm: 90, beats: 12, fps: 24 })
  })
})
