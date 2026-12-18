// 导出的帧率、长度与 GIF 帧延时：工作台导出、波形选段与 /bpm-to-loop-calculator 共用，界面显示的时长与实际导出一致。
// 计算器也导入本文件，所以 GIF 延时放这里而不放 gif.ts：免得编码器模块被拆成首页与计算器共用的分包。

export const EXPORT_FPS = 30

/** 拍数对应的理论时长（秒）：一拍 = 60 / BPM 秒 */
export function beatsToSeconds(beats: number, bpm: number) {
  return (beats * 60) / bpm
}

/** BPM 最多保留的小数位：帧数按百分之一 BPM 的整数精确计算 */
export const BPM_DECIMALS = 2

/** BPM 是否最多 BPM_DECIMALS 位小数（工作台的整数 BPM 一定是） */
export function hasBpmPrecision(bpm: number) {
  return Number.isFinite(bpm) && Number(bpm.toFixed(BPM_DECIMALS)) === bpm
}

/** BPM 换成百分之一 BPM 的整数；调用方须先保证最多 BPM_DECIMALS 位小数 */
export function bpmCenti(bpm: number) {
  return Math.round(bpm * 10 ** BPM_DECIMALS)
}

/**
 * 帧数 = 拍数 × 60 × fps ÷ BPM，取整到最近的整帧，正好半帧时进位（与 Math.round 同规则）。
 * 全程用整数：分子 拍数 × 6000 × fps、分母 百分之一 BPM，半帧判断不经过浮点，没有容差。
 */
export function frameCount(beats: number, bpm: number, fps: number) {
  return roundDiv(beats * 60 * fps * 10 ** BPM_DECIMALS, bpmCenti(bpm))
}

/** 两个正整数相除取整到最近的整数，正好一半时进位：round(num / den) = floor((2·num + den) / (2·den)) */
function roundDiv(num: number, den: number) {
  const n = BigInt(num)
  const d = BigInt(den)
  return Number((2n * n + d) / (2n * d))
}

/** 按帧取整后的帧数与时长；工作台导出固定用 EXPORT_FPS，计算器可换帧率 */
export function framesAt(beats: number, bpm: number, fps: number) {
  const frames = frameCount(beats, bpm, fps)
  return { frames, seconds: frames / fps }
}

/** 导出的帧数与视频时长：按帧取整 */
export function exportFrames(beats: number, bpm: number) {
  return framesAt(beats, bpm, EXPORT_FPS)
}

/** 导出的音轨时长：取理论拍长与视频长的较短者，编码器末尾的补齐（Opus 约 20ms）也落在一帧以内 */
export function exportAudioSeconds(beats: number, bpm: number) {
  return Math.min(beatsToSeconds(beats, bpm), exportFrames(beats, bpm).seconds)
}

/** GIF 帧延时只能以 1/100 秒计：均分后取整，且不低于 2（更短的延时有些浏览器会放慢播放） */
export const GIF_MIN_DELAY_CS = 2

/** beats 拍分成 frames 帧时每帧写进 GIF 的延时（1/100 秒）：拍长 × 100 ÷ 帧数，同样按整数精确取整 */
export function gifDelayCs(beats: number, bpm: number, frames: number) {
  return Math.max(
    GIF_MIN_DELAY_CS,
    roundDiv(beats * 60 * 100 * 10 ** BPM_DECIMALS, bpmCenti(bpm) * frames),
  )
}

/** 工作台 GIF 大约每秒取这么多帧 */
export const GIF_FPS = 25

/**
 * 工作台导出的 GIF：只随 BPM 变（与视频拍数、计算器所选帧率无关）。
 * 拍数取最接近 1.5 秒（BPM < 120）或 2 秒的偶数拍，至少 2 拍，保证循环无缝；
 * 帧数约每秒 GIF_FPS 帧，每帧同一个延时（按取整前的拍长均分）。工作台导出与计算器的 GIF 结果都用它。
 */
export function studioGif(bpm: number) {
  const target = bpm >= 120 ? 2 : 1.5
  const beats = Math.max(2, Math.round((target * bpm) / 60 / 2) * 2)
  const seconds = beatsToSeconds(beats, bpm)
  const frames = Math.max(2, frameCount(beats, bpm, GIF_FPS))
  const delayCs = gifDelayCs(beats, bpm, frames)
  return { beats, seconds, frames, delayCs, gifSeconds: (frames * delayCs) / 100 }
}
