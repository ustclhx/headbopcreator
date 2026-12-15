/** 秒数显示成 m:ss.s，例如 1:05.3 */
export function formatTime(sec: number) {
  const m = Math.floor(sec / 60)
  const s = sec - m * 60
  return `${m}:${s.toFixed(1).padStart(4, '0')}`
}
