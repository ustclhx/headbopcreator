// 导出视频的帧率与长度：工作台导出、波形选段与 /bpm-to-loop-calculator 共用，界面显示的时长与实际导出一致。

export const EXPORT_FPS = 30

/** 拍数对应的理论时长（秒）：一拍 = 60 / BPM 秒 */
export function beatsToSeconds(beats: number, bpm: number) {
  return (beats * 60) / bpm
}

/** 按帧取整后的帧数与时长；工作台导出固定用 EXPORT_FPS，计算器可换帧率 */
export function framesAt(loopSeconds: number, fps: number) {
  const frames = Math.round(loopSeconds * fps)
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
