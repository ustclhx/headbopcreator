/** 秒数显示成 m:ss.s，例如 1:05.3。先舍入到 0.1 秒再拆分钟，59.97 显示 1:00.0 而不是 0:60.0 */
export function formatTime(sec: number) {
  const tenths = Math.round(Math.max(0, sec) * 10)
  const m = Math.floor(tenths / 600)
  const rest = tenths - m * 600
  const s = Math.floor(rest / 10)
  return `${m}:${String(s).padStart(2, '0')}.${rest % 10}`
}

/** 秒数取到 0.1 秒显示，整数不带小数：3.5、4 */
export function formatSeconds(sec: number) {
  return String(Math.round(sec * 10) / 10)
}
