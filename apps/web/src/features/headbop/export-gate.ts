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
  // 设置每变一次加一；导出开始时记下，完成时不一致说明导出途中改过设置，结果不进缓存
  private version = 0
  private startedAt = 0
  /** 设置变了或开始新一轮导出时通知通知层（收起上一次的完成通知），由 ExportFeedback 挂上 */
  onInvalidate?: (() => void) | undefined

  begin(format: F, now: number): GateDecision<F> {
    if (this.locked) return { kind: 'busy' }
    const last = this.last
    if (last && last.format === format && now - last.at < REPEAT_MS)
      return { kind: 'repeat', format, file: last.file }
    this.locked = true
    this.startedAt = this.version
    // 新一轮导出开始，上一次的完成通知（含「保存」）也收起
    this.onInvalidate?.()
    return { kind: 'start' }
  }

  /** 记下成功结果；导出途中设置变过时不记，返回 false，调用方不该再交付这份旧文件 */
  succeed(format: F, file: File, now: number) {
    const current = this.startedAt === this.version
    if (current) this.last = { format, file, at: now }
    return current
  }

  end() {
    this.locked = false
  }

  /** 设置变了：之前的结果不再代表当前画面 */
  invalidate() {
    this.version++
    this.last = null
    this.onInvalidate?.()
  }
}
