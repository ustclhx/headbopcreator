// 本地音频自动测速：低频能量包络 → 起音强度 → 自相关找节拍间隔。纯计算，不依赖 Web Audio，可单测。
// 只是建议值：用户仍可用 Tap tempo 或滑杆改。

export const DETECT_MIN_BPM = 70
export const DETECT_MAX_BPM = 190
/** 最多分析的秒数（足够稳定，耗时也短） */
const MAX_SECONDS = 45
/** 包络采样率：每秒 200 点（5ms 一点） */
const RATE = 200

/**
 * channels：各声道 PCM；fromSec：从哪一秒开始分析。
 * 返回取整后的 BPM；太短或没有明显节拍时返回 null。
 */
export function detectBpm(
  channels: readonly Float32Array[],
  sampleRate: number,
  fromSec = 0,
): number | null {
  const first = channels[0]
  if (!first) return null
  const start = Math.min(first.length, Math.max(0, Math.floor(fromSec * sampleRate)))
  const end = Math.min(first.length, start + MAX_SECONDS * sampleRate)
  const hop = Math.max(1, Math.round(sampleRate / RATE))
  const n = Math.floor((end - start) / hop)
  if (n < RATE * 4) return null

  // 一阶低通（约 150Hz）后的能量包络
  const a = 1 - Math.exp((-2 * Math.PI * 150) / sampleRate)
  let y = 0
  const energy = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    let sum = 0
    const base = start + i * hop
    for (let j = 0; j < hop; j++) {
      let x = 0
      for (const ch of channels) x += ch[base + j] ?? 0
      y += a * (x / channels.length - y)
      sum += y * y
    }
    energy[i] = Math.sqrt(sum / hop)
  }

  // 起音强度：能量上升的部分，减去均值
  const onset = new Float32Array(n)
  let mean = 0
  for (let i = 1; i < n; i++) {
    const d = (energy[i] ?? 0) - (energy[i - 1] ?? 0)
    onset[i] = d > 0 ? d : 0
    mean += onset[i] ?? 0
  }
  mean /= n
  for (let i = 0; i < n; i++) onset[i] = (onset[i] ?? 0) - mean

  const minLag = Math.floor((60 * RATE) / DETECT_MAX_BPM)
  const maxLag = Math.ceil((60 * RATE) / DETECT_MIN_BPM)
  const ac = (lag: number) => {
    let s = 0
    for (let i = lag; i < n; i++) s += (onset[i] ?? 0) * (onset[i - lag] ?? 0)
    return s / (n - lag)
  }
  const raw = new Float64Array(maxLag * 2 + 2)
  for (let lag = minLag - 1; lag <= Math.min(maxLag * 2 + 1, n - 1); lag++) raw[lag] = ac(lag)
  const r0 = ac(0)
  if (r0 <= 0) return null

  // 叠加两倍间隔的相关，减少把半速／倍速认错
  let best = -1
  let bestScore = -Infinity
  for (let lag = minLag; lag <= maxLag; lag++) {
    const score = (raw[lag] ?? 0) + 0.5 * (raw[lag * 2] ?? 0)
    if (score > bestScore) {
      bestScore = score
      best = lag
    }
  }
  if (best < 0 || (raw[best] ?? 0) / r0 < 0.05) return null

  // 抛物线插值求更细的间隔
  const l = raw[best - 1] ?? 0
  const c = raw[best] ?? 0
  const r = raw[best + 1] ?? 0
  const denom = l - 2 * c + r
  const shift = denom < 0 ? (0.5 * (l - r)) / denom : 0
  const lag = best + Math.max(-0.5, Math.min(0.5, shift))
  const bpm = Math.round((60 * RATE) / lag)
  return Math.min(DETECT_MAX_BPM, Math.max(DETECT_MIN_BPM, bpm))
}
