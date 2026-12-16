// /bpm-to-loop-calculator 的计算：BPM、拍数、帧率 → 循环时长、帧数、取整漂移与 GIF 帧延时。
// 取整与工作台视频导出同一函数（export-length.ts 的 framesAt / exportFrames），GIF 结果就是工作台 GIF 导出用的同一函数（同文件的 studioGif）。
// 只由本页路由与本页正文使用，不要从首页或共享组件导入。
import { beatsToSeconds, EXPORT_FPS, framesAt, studioGif } from './audio/export-length.ts'
import { BPM_MAX, BPM_MIN } from './content.ts'

/** 计算器接受的 BPM 比工作台宽；超出工作台范围时提示打开后会被限制 */
export const CALC_BPM_MIN = 40
export const CALC_BPM_MAX = 300
/** 自定义拍数的范围（整数） */
export const CALC_BEATS_MIN = 1
export const CALC_BEATS_MAX = 128
export const BEAT_CHOICES = [4, 8, 16, 24, 32] as const
export const FPS_CHOICES = [24, 25, 30, 60] as const
export type Fps = (typeof FPS_CHOICES)[number]
/** 累计漂移按循环播放这么多次计算 */
export const LOOP_REPEATS = 10

export interface CalcInput {
  bpm: number
  beats: number
  fps: Fps
}

export const CALC_DEFAULTS: CalcInput = { bpm: 120, beats: 8, fps: EXPORT_FPS }

export interface LoopMath {
  beatMs: number
  /** 理论循环时长（秒） */
  loopSeconds: number
  /** 理论帧数（可带小数） */
  exactFrames: number
  /** 取整后的帧数与按此帧数播放的时长 */
  frames: number
  frameSeconds: number
  /** 取整带来的漂移：取整后时长 − 理论时长（毫秒，正数表示视频比音乐长） */
  driftMs: number
  /** 循环 LOOP_REPEATS 次后的累计漂移（毫秒） */
  repeatDriftMs: number
  /** 整段视频是否没有漂移（按界面显示的 0.1 ms 精度）；每拍不在整帧上时整段仍可能正好整帧 */
  videoOnTime: boolean
  /** 每一拍是否都正好落在整帧上（此时整段一定没有漂移） */
  wholeFramesPerBeat: boolean
  framesPerBeat: number
}

/** 工作台导出的 GIF（只随工作台实际使用的 BPM 变） */
export interface MakerGif {
  /** 工作台实际使用的 BPM（整数，70–190） */
  bpm: number
  beats: number
  /** 这几拍的理论时长与 GIF 实际时长（秒） */
  beatSeconds: number
  gifSeconds: number
  frames: number
  delayCs: number
  /** 每帧延时（毫秒）与它相对均分理论时长的误差（毫秒，正数表示偏长） */
  frameMs: number
  frameErrorMs: number
  /** 整段误差：GIF 时长 − 理论时长（毫秒） */
  errorMs: number
}

export function isValidBpm(bpm: number) {
  return Number.isFinite(bpm) && bpm >= CALC_BPM_MIN && bpm <= CALC_BPM_MAX
}

export function isValidBeats(beats: number) {
  return Number.isInteger(beats) && beats >= CALC_BEATS_MIN && beats <= CALC_BEATS_MAX
}

export function isFps(fps: number): fps is Fps {
  return (FPS_CHOICES as readonly number[]).includes(fps)
}

/** 输入不合法时返回 null，由界面显示错误提示 */
export function loopMath({ bpm, beats, fps }: CalcInput): LoopMath | null {
  if (!isValidBpm(bpm) || !isValidBeats(beats) || !isFps(fps)) return null
  const loopSeconds = beatsToSeconds(beats, bpm)
  const { frames, seconds: frameSeconds } = framesAt(loopSeconds, fps)
  const driftMs = (frameSeconds - loopSeconds) * 1000
  const framesPerBeat = (60 / bpm) * fps
  return {
    beatMs: 60000 / bpm,
    loopSeconds,
    exactFrames: loopSeconds * fps,
    frames,
    frameSeconds,
    driftMs,
    repeatDriftMs: driftMs * LOOP_REPEATS,
    videoOnTime: Math.round(driftMs * 10) === 0,
    wholeFramesPerBeat: Math.abs(framesPerBeat - Math.round(framesPerBeat)) < 1e-9,
    framesPerBeat,
  }
}

/** 计算器输入的 BPM 在工作台里导出的 GIF：工作台先把 BPM 取整并限制在工作台范围内 */
export function makerGif(bpm: number): MakerGif {
  const opened = makerBpm(bpm)
  const gif = studioGif(opened)
  const frameMs = gif.delayCs * 10
  return {
    bpm: opened,
    beats: gif.beats,
    beatSeconds: gif.seconds,
    gifSeconds: gif.gifSeconds,
    frames: gif.frames,
    delayCs: gif.delayCs,
    frameMs,
    frameErrorMs: frameMs - (gif.seconds * 1000) / gif.frames,
    errorMs: (gif.gifSeconds - gif.seconds) * 1000,
  }
}

/** 打开工作台时实际使用的 BPM：工作台只接受 BPM_MIN–BPM_MAX 的整数（与 settings.ts 的 parseSettings 一致） */
export function makerBpm(bpm: number) {
  return Math.round(Math.min(BPM_MAX, Math.max(BPM_MIN, bpm)))
}

/** 「Open in maker」的地址：工作台没有拍数参数，只带 bpm */
export function makerLink(bpm: number) {
  return `/?bpm=${makerBpm(bpm)}`
}

/** 地址栏查询串 → 计算器状态；缺失或非法的值用默认值，不报错（分享链接被改坏时仍能打开） */
export function parseCalcQuery(searchStr: string): CalcInput {
  const q = new URLSearchParams(searchStr)
  const num = (key: string) => (q.get(key) === null ? Number.NaN : Number(q.get(key)))
  const bpm = num('bpm')
  const beats = num('beats')
  const fps = num('fps')
  return {
    bpm: isValidBpm(bpm) ? bpm : CALC_DEFAULTS.bpm,
    beats: isValidBeats(beats) ? beats : CALC_DEFAULTS.beats,
    fps: isFps(fps) ? fps : CALC_DEFAULTS.fps,
  }
}

/** 计算器状态 → 查询串（键顺序固定，便于分享与比较） */
export function toCalcQuery(input: CalcInput) {
  return withCalcQuery('', input)
}

/** 只改写计算器自己的三个键，保留地址里的其他参数（如 utm_*，来源统计要读） */
export function withCalcQuery(searchStr: string, { bpm, beats, fps }: CalcInput) {
  const q = new URLSearchParams(searchStr)
  q.set('bpm', String(bpm))
  q.set('beats', String(beats))
  q.set('fps', String(fps))
  return q.toString()
}

/** 去掉末尾多余的 0：fixed(112.50, 2) → '112.5'，fixed(120, 2) → '120' */
export function fixed(value: number, digits: number) {
  const text = value.toFixed(digits)
  return text.includes('.') ? text.replace(/\.?0+$/, '') : text
}

/** 带正负号的毫秒数：0 写成「0 ms」，其余如「+16.7 ms」「−400 ms」（用真正的减号） */
export function signedMs(ms: number) {
  const rounded = Math.round(ms * 10) / 10
  if (rounded === 0) return '0 ms'
  return `${rounded > 0 ? '+' : '−'}${fixed(Math.abs(rounded), 1)} ms`
}

/** 显示为 digits 位小数时，显示值与真实值相等用「=」，否则用「≈」 */
export function approxSign(value: number, digits: number) {
  return Math.abs(Number(value.toFixed(digits)) - value) < 1e-9 ? '=' : '≈'
}

/** 循环时长固定 3 位小数 */
export function seconds3(seconds: number) {
  return `${seconds.toFixed(3)} s`
}

/** 每拍正好落在整帧上的 BPM（在 lo–hi 范围内的整数）：60 × fps ÷ BPM 为整数 */
export function wholeFrameTempos(fps: number, lo: number, hi: number) {
  const out: number[] = []
  for (let bpm = lo; bpm <= hi; bpm++) if ((60 * fps) % bpm === 0) out.push(bpm)
  return out
}
