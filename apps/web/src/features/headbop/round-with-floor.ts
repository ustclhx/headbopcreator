// 「不足下限就写不到下限」的取整：原值先比下限，再取整。
// 不能先取整再比：0.083 取到一位小数是 0.1，会把不足 0.1 的数写成 0.1。

export type FlooredNumber =
  | { kind: 'zero' }
  | { kind: 'under' }
  | { kind: 'value'; rounded: number }

/** step 为取整刻度（0.1 即取到一位小数）：精确 0 → zero；非零且绝对值小于 step → under；其余取整 */
export function roundWithFloor(value: number, step: number): FlooredNumber {
  if (value === 0) return { kind: 'zero' }
  if (Math.abs(value) < step) return { kind: 'under' }
  // 乘除同一个整数，避免 0.1 的倍数出现 0.30000000000000004
  const inv = Math.round(1 / step)
  return { kind: 'value', rounded: Math.round(value * inv) / inv }
}
