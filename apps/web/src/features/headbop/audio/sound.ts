// 声音的实时预览与导出渲染。
// 预览：一个 AudioContext，节拍按 16 分音符提前排程；动画的拍相位直接从音频时钟换算，所以画面与声音同拍。
// 导出：OfflineAudioContext 按导出时长渲染同一套排程，得到与视频等长的 PCM。
import { type BeatId, beatScheduler, masterBus } from './beats.ts'

export const EXPORT_SAMPLE_RATE = 48000
const LOOKAHEAD = 0.12
const TICK_MS = 25

export type SoundSource =
  | { kind: 'beat'; id: BeatId }
  /** segment：已按 Start offset 截好、长度等于循环时长的本地音频 */
  | { kind: 'file'; segment: AudioBuffer }

/** 本地音频的片段：从 startSec 起截 seconds 秒，不足补静音 */
export function sliceSegment(buffer: AudioBuffer, startSec: number, seconds: number): AudioBuffer {
  const rate = buffer.sampleRate
  const length = Math.max(1, Math.round(seconds * rate))
  const from = Math.max(0, Math.round(startSec * rate))
  const out = new AudioBuffer({
    numberOfChannels: buffer.numberOfChannels,
    length,
    sampleRate: rate,
  })
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const src = buffer.getChannelData(ch).subarray(from, from + length)
    out.copyToChannel(src, ch)
  }
  return out
}

/** 动画时间：本地音频的第一拍在 offsetSec，画面整体往后挪；加 4 拍保证不为负（动作以 2 拍为周期） */
export function animTime(t: number, offsetSec: number, bpm: number) {
  return offsetSec ? t - offsetSec + (4 * 60) / bpm : t
}

type Live =
  | {
      kind: 'beat'
      bpm: number
      /** 拍相位 anchorPhase 对应的上下文时间 */
      anchorTime: number
      anchorPhase: number
      nextStep: number
      sched: ReturnType<typeof beatScheduler>
      out: GainNode
    }
  | {
      kind: 'file'
      bpm: number
      t0: number
      seconds: number
      offsetSec: number
      node: AudioBufferSourceNode
    }

export class LivePlayer {
  private ctx: AudioContext | null = null
  private bus: GainNode | null = null
  private live: Live | null = null
  private timer: ReturnType<typeof setInterval> | null = null
  private volume = 0.8

  /** 必须在用户点击里调用（浏览器的自动播放限制） */
  private ensure() {
    let { ctx, bus } = this
    if (!ctx || !bus) {
      ctx = new AudioContext({ latencyHint: 'interactive' })
      bus = masterBus(ctx, this.volume)
      this.ctx = ctx
      this.bus = bus
    }
    if (ctx.state === 'suspended') void ctx.resume()
    return { ctx, bus }
  }

  get playing() {
    return this.live !== null
  }

  setVolume(v: number) {
    this.volume = v
    if (this.bus && this.ctx) this.bus.gain.setTargetAtTime(v, this.ctx.currentTime, 0.02)
  }

  stop() {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    const live = this.live
    this.live = null
    if (!live || !this.ctx) return
    const t = this.ctx.currentTime
    // 停播后挂起音频上下文，不占用音频设备；再次播放时 ensure() 会恢复
    const ctx = this.ctx
    setTimeout(() => {
      if (!this.live && this.ctx === ctx && ctx.state === 'running') void ctx.suspend()
    }, 350)
    if (live.kind === 'beat') {
      // 已排上的音符随输出一起淡出断开
      live.out.gain.setTargetAtTime(0, t, 0.015)
      const out = live.out
      setTimeout(() => out.disconnect(), 300)
    } else {
      live.node.stop()
      live.node.disconnect()
    }
  }

  playBeat(id: BeatId, bpm: number) {
    this.stop()
    const { ctx, bus } = this.ensure()
    const out = ctx.createGain()
    out.connect(bus)
    this.live = {
      kind: 'beat',
      bpm,
      anchorTime: ctx.currentTime + 0.06,
      anchorPhase: 0,
      nextStep: 0,
      sched: beatScheduler(ctx, out, id),
      out,
    }
    this.pump()
    this.timer = setInterval(() => this.pump(), TICK_MS)
  }

  playFile(segment: AudioBuffer, offsetSec: number, bpm: number) {
    this.stop()
    const { ctx, bus } = this.ensure()
    const node = ctx.createBufferSource()
    node.buffer = segment
    node.loop = true
    node.connect(bus)
    const t0 = ctx.currentTime + 0.06
    node.start(t0)
    this.live = { kind: 'file', bpm, t0, seconds: segment.duration, offsetSec, node }
  }

  /** 改速：节拍从当前相位接着走，不重启 */
  setTempo(bpm: number) {
    const live = this.live
    if (!live || !this.ctx || live.kind !== 'beat' || live.bpm === bpm) return
    const now = this.ctx.currentTime
    live.anchorPhase += ((now - live.anchorTime) * live.bpm) / 60
    live.anchorTime = now
    live.bpm = bpm
  }

  setOffset(offsetSec: number) {
    if (this.live?.kind === 'file') this.live.offsetSec = offsetSec
  }

  /** 本地音频当前听到的位置在片段里的秒数（扣除输出延迟）；没在播本地音频返回 null */
  loopTime(): number | null {
    const live = this.live
    const ctx = this.ctx
    if (!live || !ctx || live.kind !== 'file') return null
    const elapsed = Math.max(
      0,
      ctx.currentTime - (ctx.outputLatency || ctx.baseLatency || 0) - live.t0,
    )
    return elapsed - Math.floor(elapsed / live.seconds) * live.seconds
  }

  /** 当前听到的拍相位（扣除输出延迟）；没在播放返回 null */
  phase(): number | null {
    const live = this.live
    const ctx = this.ctx
    if (!live || !ctx) return null
    const heard = ctx.currentTime - (ctx.outputLatency || ctx.baseLatency || 0)
    if (live.kind === 'beat') return live.anchorPhase + ((heard - live.anchorTime) * live.bpm) / 60
    const elapsed = heard - live.t0
    const inLoop = elapsed - Math.floor(elapsed / live.seconds) * live.seconds
    return (animTime(inLoop, live.offsetSec, live.bpm) * live.bpm) / 60
  }

  private pump() {
    const live = this.live
    const ctx = this.ctx
    if (!live || !ctx || live.kind !== 'beat') return
    const horizon = ctx.currentTime + LOOKAHEAD
    for (;;) {
      const time = live.anchorTime + ((live.nextStep / 4 - live.anchorPhase) * 60) / live.bpm
      if (time > horizon) break
      // 落后太多（如标签页被挂起）时跳过，不一次补一串
      if (time >= ctx.currentTime - 0.05) live.sched.step(live.nextStep, time, live.bpm)
      live.nextStep++
    }
  }

  close() {
    this.stop()
    void this.ctx?.close()
    this.ctx = null
    this.bus = null
  }
}

/** 渲染导出用的立体声 PCM，长度正好 seconds 秒；首尾各做几毫秒淡入淡出防爆音 */
export async function renderSound(
  source: SoundSource,
  bpm: number,
  seconds: number,
  volume: number,
): Promise<AudioBuffer> {
  const length = Math.round(seconds * EXPORT_SAMPLE_RATE)
  const ctx = new OfflineAudioContext(2, length, EXPORT_SAMPLE_RATE)
  const bus = masterBus(ctx, volume)
  const fade = ctx.createGain()
  fade.connect(bus)
  fade.gain.setValueAtTime(0, 0)
  fade.gain.linearRampToValueAtTime(1, 0.004)
  fade.gain.setValueAtTime(1, Math.max(0.004, seconds - 0.012))
  fade.gain.linearRampToValueAtTime(0, seconds)
  if (source.kind === 'beat') {
    const sched = beatScheduler(ctx, fade, source.id)
    const steps = Math.ceil((seconds * bpm * 4) / 60)
    for (let k = 0; k < steps; k++) sched.step(k, (k * 60) / bpm / 4, bpm)
  } else {
    const node = ctx.createBufferSource()
    node.buffer = source.segment
    node.connect(fade)
    node.start(0)
  }
  return ctx.startRendering()
}
