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

/** 指针在波形上的横坐标 → 起点秒数：取 0.1 秒精度，限制在 0 到 maxStart */
export function pointerToStart(x: number, width: number, duration: number) {
  if (width <= 0 || duration <= 0) return 0
  const sec = Math.round((x / width) * duration * 10) / 10
  return Math.min(maxStart(duration), Math.max(0, sec))
}

/** 将要导出的选段：从 start 起、长 seconds 秒；超出音频末尾的部分导出时补静音，silent 为补静音的秒数（取到 0.1 秒） */
export function selection(start: number, seconds: number, duration: number) {
  const end = start + seconds
  const silent = Math.max(0, Math.round((end - duration) * 10) / 10)
  return { start, end, audioEnd: Math.min(duration, end), silent }
}
