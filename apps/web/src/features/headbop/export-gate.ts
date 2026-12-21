// 导出闸门：放在首页包里的只有这一小段，交付文件的逻辑随通知层动态加载（export-delivery.ts）。

/** 同一格式成功导出后这段时间内再点，直接再给一次刚才的结果，不重新导出 */
export const REPEAT_MS = 15_000

export type GateDecision<F> =
  | { kind: 'busy' }
  | { kind: 'repeat'; format: F; file: File }
  | { kind: 'start' }

/**
 * 导出闸门：开始时同步上锁（同一帧里的连续点击只开一次导出）；
 * 同一格式成功后 REPEAT_MS 内再点，交回刚才的文件，不重新导出也不重复统计。
 */
export class ExportGate<F extends string> {
  private locked = false
  private last: { format: F; file: File; at: number } | null = null

  begin(format: F, now: number): GateDecision<F> {
    if (this.locked) return { kind: 'busy' }
    const last = this.last
    if (last && last.format === format && now - last.at < REPEAT_MS)
      return { kind: 'repeat', format, file: last.file }
    this.locked = true
    return { kind: 'start' }
  }

  succeed(format: F, file: File, now: number) {
    this.last = { format, file, at: now }
  }

  end() {
    this.locked = false
  }

  /** 设置变了：之前的结果不再代表当前画面 */
  invalidate() {
    this.last = null
  }
}
