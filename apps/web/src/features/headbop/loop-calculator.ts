// /bpm-to-loop-calculator 的计算：BPM、拍数、帧率 → 循环时长、帧数、取整漂移与 GIF 帧延时。
// 取整与工作台视频导出同一函数（export-length.ts 的 framesAt / exportFrames），GIF 结果就是工作台 GIF 导出用的同一函数（同文件的 studioGif）。
// BPM 最多两位小数，所有「是否整帧／是否准时／显示值是否精确」都按整数分子分母判断，不用浮点容差。
// 只由本页路由与本页正文使用，不要从首页或共享组件导入。
import {
  BPM_DECIMALS,
  beatsToSeconds,
  bpmCenti,
  EXPORT_FPS,
  framesAt,
  hasBpmPrecision,
  studioGif,
} from './audio/export-length.ts'
import { BPM_MAX, BPM_MIN } from './content.ts'
import { roundWithFloor } from './round-with-floor.ts'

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
  /** 整段视频的漂移是否正好为 0（精确判断）；每拍不在整帧上时整段仍可能正好整帧 */
  videoOnTime: boolean
  /** 每一拍是否都正好落在整帧上（此时整段一定没有漂移） */
  wholeFramesPerBeat: boolean
  framesPerBeat: number
  /** 各显示值按界面位数显示时是否就是精确值：「=」或「≈」 */
  signs: { beatSeconds: Sign; loopSeconds: Sign; exactFrames: Sign; framesPerBeat: Sign }
}

export type Sign = '=' | '≈'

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
  /** GIF 时长是否正好等于理论拍长（精确判断） */
  onBeat: boolean
}

/** BPM 在范围内且最多 BPM_DECIMALS 位小数 */
export function isValidBpm(bpm: number) {
  return isBpmInRange(bpm) && hasBpmPrecision(bpm)
}

export function isBpmInRange(bpm: number) {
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
  // 都是整数：一拍 = 6000 / den 秒，den 为百分之一 BPM
  const den = bpmCenti(bpm)
  const beatNum = 60 * 10 ** BPM_DECIMALS
  const frameNum = beats * beatNum * fps
  const loopSeconds = beatsToSeconds(beats, bpm)
  const { frames, seconds: frameSeconds } = framesAt(beats, bpm, fps)
  // 漂移 = 帧数 / fps − 拍数 × 6000 / den = (帧数 × den − frameNum) / (fps × den) 秒
  const driftNum = frames * den - frameNum
  const driftMs = (driftNum * 1000) / (fps * den)
  return {
    beatMs: (beatNum * 1000) / den,
    loopSeconds,
    exactFrames: frameNum / den,
    frames,
    frameSeconds,
    driftMs,
    repeatDriftMs: (driftNum * 1000 * LOOP_REPEATS) / (fps * den),
    videoOnTime: driftNum === 0,
    wholeFramesPerBeat: (beatNum * fps) % den === 0,
    framesPerBeat: (beatNum * fps) / den,
    signs: {
      beatSeconds: sign(beatNum, den, 4),
      loopSeconds: sign(beats * beatNum, den, 3),
      exactFrames: sign(frameNum, den, 2),
      framesPerBeat: sign(beatNum * fps, den, 2),
    },
  }
}

/** 计算器输入的 BPM 在工作台里导出的 GIF：工作台先把 BPM 取整并限制在工作台范围内 */
export function makerGif(bpm: number): MakerGif {
  const opened = makerBpm(bpm)
  const gif = studioGif(opened)
  const frameMs = gif.delayCs * 10
  // 工作台 BPM 是整数：GIF 时长 帧数 × 延时 / 100 秒，拍长 拍数 × 60 / BPM 秒。
  // 误差的分子 = 帧数 × 延时 × 10 × BPM − 拍数 × 60000（毫秒 × BPM），是整数，准不准按它是否为 0 判断
  const errorNum = gif.frames * frameMs * opened - gif.beats * 60000
  return {
    onBeat: errorNum === 0,
    bpm: opened,
    beats: gif.beats,
    beatSeconds: gif.seconds,
    gifSeconds: gif.gifSeconds,
    frames: gif.frames,
    delayCs: gif.delayCs,
    frameMs,
    frameErrorMs: errorNum / (gif.frames * opened),
    errorMs: errorNum / opened,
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

/**
 * 带正负号的毫秒数：0 写成「0 ms」，其余如「+16.7 ms」「−400 ms」（用真正的减号）。
 * 不为 0 但绝对值小于 0.1 ms 的写成「Less than 0.1 ms」（取整前判断），方向由旁边的 early / late 文字给出。
 */
export function signedMs(ms: number) {
  const r = roundWithFloor(ms, 0.1)
  if (r.kind === 'zero') return '0 ms'
  if (r.kind === 'under') return 'Less than 0.1 ms'
  return `${r.rounded > 0 ? '+' : '−'}${fixed(Math.abs(r.rounded), 1)} ms`
}

/** num / den 显示为 digits 位小数时正好是精确值用「=」，否则用「≈」（整数判断） */
function sign(num: number, den: number, digits: number): Sign {
  return (num * 10 ** digits) % den === 0 ? '=' : '≈'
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
