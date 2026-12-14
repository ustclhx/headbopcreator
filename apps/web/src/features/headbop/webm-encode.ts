// WebM 离线逐帧编码：按帧号渲染、按帧号给时间戳，用 WebCodecs VideoEncoder 编码后由 webm-muxer 封装。
// 不依赖实时录制，帧数与帧间隔固定，切到后台也不会丢帧；浏览器不支持 VideoEncoder 时返回 null，由调用方退回 MediaRecorder。

export interface OfflineWebmOptions {
  width: number
  height: number
  fps: number
  /** 总帧数（整拍循环：拍数 × 每拍时长 × fps） */
  frames: number
  /** 在 canvas 上画第 i 帧 */
  draw: (ctx: CanvasRenderingContext2D, index: number) => void
  onProgress?: (ratio: number) => void
}

const CODECS = [
  { codec: 'vp09.00.10.08', muxer: 'V_VP9' },
  { codec: 'vp8', muxer: 'V_VP8' },
] as const

async function pickCodec(width: number, height: number, fps: number) {
  for (const option of CODECS) {
    const config: VideoEncoderConfig = {
      codec: option.codec,
      width,
      height,
      bitrate: 6_000_000,
      framerate: fps,
    }
    try {
      const { supported } = await VideoEncoder.isConfigSupported(config)
      if (supported) return { config, muxer: option.muxer }
    } catch {
      // 不支持该编码，试下一个
    }
  }
  return null
}

export function canEncodeOffline() {
  return typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined'
}

/** 成功返回 WebM Blob；浏览器不支持返回 null；编码出错抛出 */
export async function encodeWebmOffline(options: OfflineWebmOptions): Promise<Blob | null> {
  const { width, height, fps, frames, draw, onProgress } = options
  if (!canEncodeOffline()) return null
  const picked = await pickCodec(width, height, fps)
  if (!picked) return null
  const { Muxer, ArrayBufferTarget } = await import('webm-muxer')
  const target = new ArrayBufferTarget()
  const muxer = new Muxer({
    target,
    video: { codec: picked.muxer, width, height, frameRate: fps },
  })
  let failure: unknown = null
  let encoded = 0
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      muxer.addVideoChunk(chunk, meta)
      encoded++
    },
    error: (error) => {
      failure = error
    },
  })
  encoder.configure(picked.config)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas')
  const duration = Math.round(1e6 / fps)
  for (let i = 0; i < frames; i++) {
    if (failure) throw failure
    draw(ctx, i)
    const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / fps), duration })
    // 每秒一个关键帧，便于拖动
    encoder.encode(frame, { keyFrame: i % fps === 0 })
    frame.close()
    // 编码队列过长时等一等，避免占满内存
    while (encoder.encodeQueueSize > 8) await new Promise((r) => setTimeout(r, 0))
    if (i % 5 === 0) {
      onProgress?.(i / frames)
      await new Promise((r) => setTimeout(r, 0))
    }
  }
  await encoder.flush()
  encoder.close()
  if (failure) throw failure
  if (encoded !== frames) throw new Error(`encoded ${encoded} of ${frames} frames`)
  muxer.finalize()
  setSegmentDuration(target.buffer, (frames * 1000) / fps)
  onProgress?.(1)
  return new Blob([target.buffer], { type: 'video/webm' })
}

/**
 * webm-muxer 把容器时长记为最后一帧的开始时间，少了最后一帧的时长（160 帧 30fps 记成 5.300s）。
 * 改写 Segment Info 里的 Duration（ID 0x4489，8 字节浮点，单位为默认的 1ms 时间刻度）为整段循环时长。
 */
function setSegmentDuration(buffer: ArrayBuffer, ms: number) {
  const bytes = new Uint8Array(buffer)
  const limit = Math.min(bytes.length - 11, 4096)
  for (let i = 0; i < limit; i++) {
    if (bytes[i] === 0x44 && bytes[i + 1] === 0x89 && bytes[i + 2] === 0x88) {
      new DataView(buffer).setFloat64(i + 3, ms)
      return
    }
  }
}
