// 迷你波形的纯计算：峰值、按显示列数合并、指针位置换算成起点。不碰 DOM，便于单测。

/** 一次性算出的峰值桶数；显示时再按列数合并，换宽度不必重扫音频 */
export const PEAK_BUCKETS = 1024

/** 把各声道切成 buckets 段，每段取所有声道绝对值的最大值，再按全曲最大值归一到 0–1（安静的曲子也看得清） */
export function computePeaks(channels: Float32Array[], buckets = PEAK_BUCKETS): Float32Array {
  const peaks = new Float32Array(buckets)
  const length = channels[0]?.length ?? 0
  if (!length) return peaks
  for (const data of channels) {
    for (let b = 0; b < buckets; b++) {
      const from = Math.floor((b * length) / buckets)
      const to = Math.floor(((b + 1) * length) / buckets)
      let max = peaks[b] ?? 0
      for (let i = from; i < to; i++) {
        const v = Math.abs(data[i] ?? 0)
        if (v > max) max = v
      }
      peaks[b] = max
    }
  }
  let top = 0
  for (const v of peaks) if (v > top) top = v
  if (top > 0) for (let b = 0; b < buckets; b++) peaks[b] = (peaks[b] ?? 0) / top
  return peaks
}

/** 把峰值合并成 columns 列，每列取所含桶的最大值 */
export function resamplePeaks(peaks: Float32Array, columns: number): Float32Array {
  const out = new Float32Array(Math.max(0, columns))
  const n = peaks.length
  if (!n) return out
  for (let c = 0; c < out.length; c++) {
    const from = Math.floor((c * n) / out.length)
    const to = Math.max(from + 1, Math.floor(((c + 1) * n) / out.length))
    let max = 0
    for (let i = from; i < to && i < n; i++) {
      const v = peaks[i] ?? 0
      if (v > max) max = v
    }
    out[c] = max
  }
  return out
}

/** 起点的上限：与 Start at 滑杆的最大值一致（向下取到 0.1 秒） */
export function maxStart(duration: number) {
  return Math.max(0, Math.floor(duration * 10) / 10)
}

/** 画布右端预留给静音尾部的区域宽度与它和音频区之间的间隔（CSS 像素）。始终预留，拖动时音频区宽度不变 */
export const SILENT_SLOT = 14
export const SILENT_GAP = 3

/** 波形的横向布局：音频区占左边，静音区固定在右端，二者不重叠。所有绘制与指针换算都经这里 */
export function waveLayout(width: number, duration: number) {
  const audioWidth = Math.max(0, width - SILENT_SLOT - SILENT_GAP)
  const slotX = width - SILENT_SLOT
  return {
    audioWidth,
    slotX,
    /** 音频内的时间 → 横坐标（只落在音频区里） */
    x: (sec: number) =>
      duration > 0 ? (Math.min(Math.max(sec, 0), duration) / duration) * audioWidth : 0,
    /** 静音尾部里的进度（0–1）→ 横坐标 */
    silentX: (fraction: number) => slotX + Math.min(1, Math.max(0, fraction)) * SILENT_SLOT,
  }
}

/** 指针在波形上的横坐标 → 起点秒数：按音频区换算，取 0.1 秒精度，限制在 0 到 maxStart（点在静音区算拖到最右） */
export function pointerToStart(x: number, width: number, duration: number) {
  const { audioWidth } = waveLayout(width, duration)
  if (audioWidth <= 0 || duration <= 0) return 0
  const sec = Math.round((x / audioWidth) * duration * 10) / 10
  return Math.min(maxStart(duration), Math.max(0, sec))
}

/**
 * 将要导出的选段：与导出截取同一规则（sliceSegment 按采样取整，从 start 起截 seconds 秒，不足补静音）。
 * seconds 用导出的音轨时长（exportAudioSeconds）；audioSeconds 是有声部分，silent 是补静音的秒数，都不舍入，只在显示文字时舍入。
 */
export function selection(
  start: number,
  seconds: number,
  bufferLength: number,
  sampleRate: number,
) {
  const from = Math.max(0, Math.round(start * sampleRate))
  const length = Math.max(1, Math.round(seconds * sampleRate))
  const audible = Math.min(length, Math.max(0, bufferLength - from))
  return {
    start,
    end: start + seconds,
    audioSeconds: audible / sampleRate,
    silent: (length - audible) / sampleRate,
  }
}

/** 起点标记的矩形：只占顶部和底部各一小段，中间留给选段高亮（极短的有声高亮也看得见） */
export const START_MARK_WIDTH = 3
export const START_MARK_HEIGHT = 8
export function startMarkRects(x0: number, height: number, audioWidth: number) {
  const x = Math.min(x0, audioWidth - START_MARK_WIDTH)
  const h = Math.min(START_MARK_HEIGHT, height / 4)
  return [
    { x, y: 0, w: START_MARK_WIDTH, h },
    { x, y: height - h, w: START_MARK_WIDTH, h },
  ]
}

/**
 * 预览播放头的横坐标。t 为循环内的秒数；preview 是按预览实际截样得到的选段。
 * 有声部分按音频坐标走，只有预览确有补静音、且播放过了有声部分才进入右侧静音区。
 */
export function playheadX(
  lay: ReturnType<typeof waveLayout>,
  startSec: number,
  t: number,
  preview: { audioSeconds: number; silent: number },
) {
  if (preview.silent <= 0 || t < preview.audioSeconds) return lay.x(startSec + t)
  return lay.silentX((t - preview.audioSeconds) / preview.silent)
}
