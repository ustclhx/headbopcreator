// 导出视频的帧率与长度：工作台导出与波形选段共用，界面显示的时长与实际导出一致。

export const EXPORT_FPS = 30

/** 导出的帧数与视频时长：按帧取整 */
export function exportFrames(loopSeconds: number) {
  const frames = Math.round(loopSeconds * EXPORT_FPS)
  return { frames, seconds: frames / EXPORT_FPS }
}

/** 导出的音轨时长：取理论拍长与视频长的较短者，编码器末尾的补齐（Opus 约 20ms）也落在一帧以内 */
export function exportAudioSeconds(loopSeconds: number) {
  return Math.min(loopSeconds, exportFrames(loopSeconds).seconds)
}
