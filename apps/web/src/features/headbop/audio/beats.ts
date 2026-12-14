// 内置节拍：鼓、贝斯、牛铃、和弦全部用 Web Audio 振荡器与代码生成的噪声实时合成，不含任何采样或第三方音乐。
// 同一套排程函数既给实时预览（AudioContext）也给导出（OfflineAudioContext）用，保证两边听到的一样。
// 每套节拍 32 步（2 小节 × 16 分音符 = 8 拍），第 k 步落在拍相位 k / 4，与动画的拍相位一一对应。
import type { StyleId } from '../engine.ts'

export type BeatId = 'slowed-phonk' | 'classic-phonk' | 'br-funk' | 'lofi'

export interface BeatDef {
  id: BeatId
  name: string
  bpm: number
  /** 选中时推荐的动作 */
  style: StyleId
}

export const BEATS: readonly BeatDef[] = [
  { id: 'slowed-phonk', name: 'Slowed Phonk', bpm: 110, style: 'classic' },
  { id: 'classic-phonk', name: 'Classic Phonk', bpm: 135, style: 'snappy' },
  { id: 'br-funk', name: 'Brazilian Funk', bpm: 130, style: 'bounce' },
  { id: 'lofi', name: 'Chill Lo-Fi', bpm: 105, style: 'groove' },
]

export const BEAT_IDS = BEATS.map((b) => b.id)

export const STEPS = 32

/** 'x' 为击打，其余字符为空；空格只为对齐可读 */
function hits(pattern: string): boolean[] {
  const clean = pattern.replace(/\s/g, '')
  if (clean.length !== STEPS) throw new Error(`pattern needs ${STEPS} steps: ${pattern}`)
  return [...clean].map((ch) => ch === 'x')
}

/** 旋律：步号 → MIDI 音高 */
type Notes = Record<number, number>

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12)

// ---- 噪声：确定性伪随机，导出结果每次一致 ----
const noiseCache = new WeakMap<BaseAudioContext, AudioBuffer>()
function noise(ctx: BaseAudioContext) {
  let buf = noiseCache.get(ctx)
  if (!buf) {
    buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
    const data = buf.getChannelData(0)
    let seed = 0x2f6b1d
    for (let i = 0; i < data.length; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0
      data[i] = seed / 0x80000000 - 1
    }
    noiseCache.set(ctx, buf)
  }
  return buf
}

const driveCache = new WeakMap<BaseAudioContext, Float32Array<ArrayBuffer>>()
function driveCurve(ctx: BaseAudioContext) {
  let curve = driveCache.get(ctx)
  if (!curve) {
    curve = new Float32Array(1024)
    for (let i = 0; i < curve.length; i++) {
      const x = (i / (curve.length - 1)) * 2 - 1
      curve[i] = Math.tanh(x * 3) / Math.tanh(3)
    }
    driveCache.set(ctx, curve)
  }
  return curve
}

/** 包络：t 起 attack 秒升到 peak，再指数衰减 decay 秒 */
function env(g: GainNode, t: number, peak: number, attack: number, decay: number) {
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(peak, t + attack)
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay)
}

interface Voices {
  kick(t: number, opts?: { from?: number; to?: number; decay?: number; gain?: number }): void
  bass(t: number, midi: number, dur: number, opts?: { drive?: boolean; glide?: boolean }): void
  hat(t: number, opts?: { decay?: number; gain?: number }): void
  clap(t: number, gain?: number): void
  snare(t: number, gain?: number): void
  bell(t: number, midi: number, opts?: { gain?: number; tone?: number }): void
  pad(t: number, midis: readonly number[], dur: number, gain?: number): void
  pluck(t: number, midi: number, gain?: number): void
}

function voices(ctx: BaseAudioContext, out: AudioNode): Voices {
  const osc = (type: OscillatorType, freq: number, t: number, stop: number) => {
    const o = ctx.createOscillator()
    o.type = type
    o.frequency.setValueAtTime(freq, t)
    o.start(t)
    o.stop(stop)
    return o
  }
  const noiseSrc = (t: number, stop: number) => {
    const s = ctx.createBufferSource()
    s.buffer = noise(ctx)
    s.loop = true
    // 每次从不同位置读噪声，避免听感重复
    s.start(t, (t * 7.31) % 0.9)
    s.stop(stop)
    return s
  }
  const filter = (type: BiquadFilterType, freq: number, q = 1) => {
    const f = ctx.createBiquadFilter()
    f.type = type
    f.frequency.value = freq
    f.Q.value = q
    return f
  }
  const gain = () => ctx.createGain()

  return {
    kick(t, { from = 150, to = 45, decay = 0.35, gain: peak = 0.9 } = {}) {
      const o = osc('sine', from, t, t + decay + 0.05)
      o.frequency.exponentialRampToValueAtTime(to, t + 0.09)
      const g = gain()
      env(g, t, peak, 0.004, decay)
      o.connect(g).connect(out)
    },
    bass(t, midi, dur, { drive = false, glide = false } = {}) {
      const f = hz(midi)
      const o = osc('sine', glide ? f * 1.5 : f, t, t + dur + 0.05)
      if (glide) o.frequency.exponentialRampToValueAtTime(f, t + 0.06)
      const g = gain()
      env(g, t, drive ? 0.55 : 0.5, 0.006, dur)
      if (drive) {
        const shaper = ctx.createWaveShaper()
        shaper.curve = driveCurve(ctx)
        o.connect(g).connect(shaper).connect(filter('lowpass', 900)).connect(out)
      } else {
        o.connect(g).connect(out)
      }
    },
    hat(t, { decay = 0.04, gain: peak = 0.16 } = {}) {
      const s = noiseSrc(t, t + decay + 0.03)
      const g = gain()
      env(g, t, peak, 0.002, decay)
      s.connect(filter('highpass', 7000)).connect(g).connect(out)
    },
    clap(t, peak = 0.45) {
      const s = noiseSrc(t, t + 0.3)
      const g = gain()
      // 三下短促的拍手叠一个尾音
      g.gain.setValueAtTime(0.0001, t)
      for (const d of [0, 0.011, 0.022]) {
        g.gain.setValueAtTime(peak, t + d)
        g.gain.exponentialRampToValueAtTime(peak * 0.2, t + d + 0.009)
      }
      g.gain.setValueAtTime(peak, t + 0.031)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24)
      s.connect(filter('bandpass', 1400, 0.9))
        .connect(g)
        .connect(out)
    },
    snare(t, peak = 0.35) {
      const s = noiseSrc(t, t + 0.25)
      const g = gain()
      env(g, t, peak, 0.002, 0.16)
      s.connect(filter('bandpass', 2200, 0.7))
        .connect(g)
        .connect(out)
      const o = osc('triangle', 190, t, t + 0.12)
      o.frequency.exponentialRampToValueAtTime(140, t + 0.08)
      const g2 = gain()
      env(g2, t, peak * 0.8, 0.002, 0.08)
      o.connect(g2).connect(out)
    },
    bell(t, midi, { gain: peak = 0.16, tone = 1 } = {}) {
      // 牛铃：两个方波（约 1 : 1.48）经带通
      const f = hz(midi)
      const bp = filter('bandpass', f * 1.4 * tone, 2.5)
      const g = gain()
      env(g, t, peak, 0.002, 0.22)
      for (const k of [1, 1.48]) osc('square', f * k, t, t + 0.3).connect(bp)
      bp.connect(g).connect(out)
    },
    pad(t, midis, dur, peak = 0.07) {
      const lp = filter('lowpass', 1100, 0.5)
      const g = gain()
      g.gain.setValueAtTime(0.0001, t)
      g.gain.exponentialRampToValueAtTime(peak, t + 0.08)
      g.gain.setValueAtTime(peak, t + dur * 0.7)
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
      for (const m of midis) {
        // 轻微失谐，听着更暖
        osc('triangle', hz(m) * 1.002, t, t + dur + 0.05).connect(lp)
        osc('sine', hz(m) * 0.998, t, t + dur + 0.05).connect(lp)
      }
      lp.connect(g).connect(out)
    },
    pluck(t, midi, peak = 0.12) {
      const lp = filter('lowpass', 2400, 2)
      lp.frequency.setValueAtTime(3200, t)
      lp.frequency.exponentialRampToValueAtTime(500, t + 0.15)
      const g = gain()
      env(g, t, peak, 0.003, 0.16)
      osc('square', hz(midi), t, t + 0.22).connect(lp)
      lp.connect(g).connect(out)
    },
  }
}

interface Pattern {
  /** 后半拍（奇数步）推迟的比例，0 为直拍 */
  swing: number
  play(v: Voices, step: number, t: number, stepSec: number): void
}

function slowedPhonk(): Pattern {
  const kick = hits('x... .... x.x. .... x... .... x... ..x.')
  const clap = hits('.... .... x... .... .... .... x... ....')
  const hat = hits('x.x. x.x. x.x. x.xx x.x. x.x. x.x. xxxx')
  const bell: Notes = {
    0: 77,
    3: 80,
    6: 77,
    8: 75,
    11: 77,
    14: 72,
    16: 77,
    19: 80,
    22: 82,
    24: 80,
    27: 77,
    30: 75,
  }
  const bass: Notes = { 0: 29, 10: 29, 16: 25, 26: 27 }
  return {
    swing: 0,
    play(v, s, t, st) {
      if (kick[s]) v.kick(t, { decay: 0.45 })
      if (clap[s]) v.clap(t, 0.4)
      if (hat[s]) v.hat(t, { gain: 0.1 })
      if (bell[s] !== undefined) v.bell(t, bell[s], { gain: 0.11, tone: 0.8 })
      if (bass[s] !== undefined)
        v.bass(t, bass[s], st * (s === 0 || s === 16 ? 9 : 5), { drive: true, glide: s === 16 })
    },
  }
}

function classicPhonk(): Pattern {
  const kick = hits('x... ..x. x... .... x... ..x. x.x. ....')
  const snare = hits('.... x... .... x... .... x... .... x...')
  const hat = hits('x.x. x.x. x.x. x.x. x.x. x.x. x.x. x.xx')
  const bell: Notes = {
    0: 72,
    2: 75,
    4: 77,
    6: 75,
    7: 72,
    9: 72,
    10: 75,
    12: 79,
    14: 77,
    15: 75,
    16: 72,
    18: 75,
    20: 77,
    22: 75,
    23: 72,
    25: 70,
    26: 72,
    28: 75,
    30: 72,
  }
  const bass: Notes = { 0: 36, 6: 36, 8: 36, 16: 34, 22: 34, 24: 39, 26: 36 }
  return {
    swing: 0,
    play(v, s, t, st) {
      if (kick[s]) v.kick(t, { decay: 0.3 })
      if (snare[s]) v.snare(t, 0.32)
      if (hat[s]) v.hat(t, { gain: 0.12 })
      if (bell[s] !== undefined) v.bell(t, bell[s])
      if (bass[s] !== undefined) v.bass(t, bass[s], st * 4, { drive: true })
    },
  }
}

function brFunk(): Pattern {
  // 3-3-4-3-3 的切分底鼓
  const kick = hits('x..x ..x. ..x. .x.. x..x ..x. ..x. .x..')
  const clap = hits('.... x... .... x... .... x... .... x.x.')
  const hat = hits('xxxx xxxx xxxx xxxx xxxx xxxx xxxx xxxx')
  const stab: Notes = { 6: 67, 14: 70, 22: 67, 30: 72 }
  const bass: Notes = {
    0: 31,
    3: 31,
    6: 34,
    10: 31,
    13: 29,
    16: 31,
    19: 31,
    22: 34,
    26: 36,
    29: 34,
  }
  return {
    swing: 0,
    play(v, s, t, st) {
      if (kick[s]) v.kick(t, { from: 170, to: 50, decay: 0.22, gain: 0.95 })
      if (clap[s]) v.clap(t, 0.42)
      if (hat[s]) v.hat(t, { gain: s % 2 === 0 ? 0.11 : 0.05, decay: 0.03 })
      if (stab[s] !== undefined) v.pluck(t, stab[s])
      if (bass[s] !== undefined) v.bass(t, bass[s], st * 2.5)
    },
  }
}

function lofi(): Pattern {
  const kick = hits('x... ...x ..x. .... x... .... ..x. ....')
  const snare = hits('.... x... .... x... .... x... .... x...')
  const hat = hits('x.x. x.x. x.x. x.x. x.x. x.x. x.x. x.x.')
  // Dm9 → G13（每小节一个和弦）
  const chords: Record<number, readonly number[]> = {
    0: [62, 65, 69, 72, 76],
    16: [59, 65, 69, 71, 76],
  }
  const bass: Notes = { 0: 38, 10: 45, 16: 43, 26: 50 }
  return {
    swing: 0.18,
    play(v, s, t, st) {
      if (kick[s]) v.kick(t, { from: 120, to: 48, decay: 0.3, gain: 0.7 })
      if (snare[s]) v.snare(t, 0.18)
      if (hat[s]) v.hat(t, { gain: 0.07, decay: 0.05 })
      const chord = chords[s]
      if (chord) v.pad(t, chord, st * 15.5)
      if (bass[s] !== undefined) v.bass(t, bass[s], st * 7)
    },
  }
}

const PATTERNS: Record<BeatId, () => Pattern> = {
  'slowed-phonk': slowedPhonk,
  'classic-phonk': classicPhonk,
  'br-funk': brFunk,
  lofi,
}

export interface BeatScheduler {
  /** 在 time（上下文时间，秒）排第 step 步（可超过 32，自动取模），bpm 为当时的速度 */
  step(step: number, time: number, bpm: number): void
}

/** 建一个排程器：之后逐步调用 step() 把节拍写进 out */
export function beatScheduler(ctx: BaseAudioContext, out: AudioNode, id: BeatId): BeatScheduler {
  const pattern = PATTERNS[id]()
  const v = voices(ctx, out)
  return {
    step(step, time, bpm) {
      const stepSec = 60 / bpm / 4
      const s = ((step % STEPS) + STEPS) % STEPS
      const t = time + (s % 2 === 1 ? pattern.swing * stepSec : 0)
      pattern.play(v, s, t, stepSec)
    },
  }
}

/** 主输出：音量 → 压限，防止叠加后爆音 */
export function masterBus(ctx: BaseAudioContext, volume: number) {
  const input = ctx.createGain()
  input.gain.value = volume
  const comp = ctx.createDynamicsCompressor()
  comp.threshold.value = -10
  comp.knee.value = 6
  comp.ratio.value = 4
  comp.attack.value = 0.003
  comp.release.value = 0.15
  input.connect(comp).connect(ctx.destination)
  return input
}
