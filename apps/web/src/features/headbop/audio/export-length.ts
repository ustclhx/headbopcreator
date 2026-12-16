// 导出的帧率、长度与 GIF 帧延时：工作台导出、波形选段与 /bpm-to-loop-calculator 共用，界面显示的时长与实际导出一致。
// 计算器也导入本文件，所以 GIF 延时放这里而不放 gif.ts：免得编码器模块被拆成首页与计算器共用的分包。

export const EXPORT_FPS = 30

/** 拍数对应的理论时长（秒）：一拍 = 60 / BPM 秒 */
export function beatsToSeconds(beats: number, bpm: number) {
  return (beats * 60) / bpm
}

/**
 * 帧数取整到最近的整帧，正好半帧时进位。先按 1e-6 帧修正二进制浮点误差再取整：
 * 17 × 60 ÷ 200 × 25 在浮点里是 127.49999999999999，数学上是 127.5，应取 128。
 * 工作台导出（整数 BPM）在修正前后帧数全同，见 loop-calculator.test.ts 的枚举用例。
 */
export function roundFrames(exactFrames: number) {
  return Math.round(Math.round(exactFrames * 1e6) / 1e6)
}

/** 按帧取整后的帧数与时长；工作台导出固定用 EXPORT_FPS，计算器可换帧率 */
export function framesAt(loopSeconds: number, fps: number) {
  const frames = roundFrames(loopSeconds * fps)
  return { frames, seconds: frames / fps }
}

/** 导出的帧数与视频时长：按帧取整 */
export function exportFrames(loopSeconds: number) {
  return framesAt(loopSeconds, EXPORT_FPS)
}

/** 导出的音轨时长：取理论拍长与视频长的较短者，编码器末尾的补齐（Opus 约 20ms）也落在一帧以内 */
export function exportAudioSeconds(loopSeconds: number) {
  return Math.min(loopSeconds, exportFrames(loopSeconds).seconds)
}

/** GIF 帧延时只能以 1/100 秒计：均分后取整，且不低于 2（更短的延时有些浏览器会放慢播放） */
export const GIF_MIN_DELAY_CS = 2

/** seconds 秒分成 frames 帧时每帧写进 GIF 的延时（1/100 秒） */
export function gifDelayCs(seconds: number, frames: number) {
  return Math.max(GIF_MIN_DELAY_CS, Math.round((seconds * 100) / frames))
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
  const frames = Math.max(2, roundFrames(seconds * GIF_FPS))
  const delayCs = gifDelayCs(seconds, frames)
  return { beats, seconds, frames, delayCs, gifSeconds: (frames * delayCs) / 100 }
}
