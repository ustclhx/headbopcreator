// 视频离线逐帧编码（可带音轨）：按帧号渲染、按帧号给时间戳，WebCodecs 编码后由 Mediabunny 封装成 WebM 或 MP4。
// 不依赖实时录制，帧数与时长固定，切到后台也不会丢帧。音轨是与视频等长的 PCM（sound.ts 渲染），
// WebM 用 Opus，MP4 优先 AAC、不行再用 Opus；浏览器编不了音频时只出无声视频，由调用方提示。
// Mediabunny 只在导出时按需加载，不进首页包。

export type Container = 'webm' | 'mp4'

export interface VideoExportOptions {
  container: Container
  width: number
  height: number
  fps: number
  /** 总帧数 */
  frames: number
  /** 在 canvas 上画第 i 帧 */
  draw: (ctx: CanvasRenderingContext2D, index: number) => void
  /** 与视频等长的音频；null 为无声 */
  audio: AudioBuffer | null
  onProgress?: (ratio: number) => void
}

const VIDEO_CODECS = { webm: ['vp9', 'vp8'], mp4: ['avc'] } as const
const AUDIO_CODECS = { webm: ['opus'], mp4: ['aac', 'opus'] } as const
const VIDEO_BITRATE = 6_000_000
const AUDIO_BITRATE = 128_000

export function canEncodeOffline() {
  return typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined'
}

async function pickVideoCodec(container: Container, width: number, height: number) {
  if (!canEncodeOffline()) return null
  const { getFirstEncodableVideoCodec } = await import('mediabunny')
  return getFirstEncodableVideoCodec([...VIDEO_CODECS[container]], {
    width,
    height,
    bitrate: VIDEO_BITRATE,
  })
}

async function pickAudioCodec(container: Container, audio: AudioBuffer) {
  if (typeof AudioEncoder === 'undefined') return null
  const { getFirstEncodableAudioCodec } = await import('mediabunny')
  return getFirstEncodableAudioCodec([...AUDIO_CODECS[container]], {
    numberOfChannels: audio.numberOfChannels,
    sampleRate: audio.sampleRate,
    bitrate: AUDIO_BITRATE,
  })
}

/** 这个浏览器能不能把音轨编进视频（WebM 用 Opus）；只用原生 AudioEncoder 探测，不加载导出库 */
export async function canEncodeAudioTrack() {
  if (typeof AudioEncoder === 'undefined') return false
  try {
    const { supported } = await AudioEncoder.isConfigSupported({
      codec: 'opus',
      sampleRate: 48000,
      numberOfChannels: 2,
      bitrate: AUDIO_BITRATE,
    })
    return supported === true
  } catch {
    return false
  }
}

/** H.264 的常见编码串，用来在不加载导出库的情况下探测 MP4 能力 */
const AVC_PROBES = ['avc1.42001f', 'avc1.4d0028', 'avc1.640028']

/**
 * 这个浏览器能不能离线编出 MP4 的视频轨。只用原生 VideoEncoder.isConfigSupported 探测，
 * 不加载 Mediabunny（首页打开时就会调用，导出库要等真正导出时再下载）。
 */
export async function canEncodeMp4Video(width: number, height: number) {
  if (!canEncodeOffline()) return false
  for (const codec of AVC_PROBES) {
    try {
      const { supported } = await VideoEncoder.isConfigSupported({
        codec,
        width,
        height,
        bitrate: VIDEO_BITRATE,
      })
      if (supported) return true
    } catch {
      // 不支持该编码串，试下一个
    }
  }
  return false
}

/** 成功返回 Blob 与是否带了音轨；浏览器编不了该格式的视频返回 null；编码出错抛出 */
export async function exportVideo(
  options: VideoExportOptions,
): Promise<{ blob: Blob; withAudio: boolean } | null> {
  const { container, width, height, fps, frames, draw, audio, onProgress } = options
  const videoCodec = await pickVideoCodec(container, width, height)
  if (!videoCodec) return null
  const audioCodec = audio ? await pickAudioCodec(container, audio) : null
  const {
    AudioBufferSource,
    BufferTarget,
    CanvasSource,
    Mp4OutputFormat,
    Output,
    WebMOutputFormat,
  } = await import('mediabunny')

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas')

  const output = new Output({
    format:
      container === 'mp4'
        ? new Mp4OutputFormat({ fastStart: 'in-memory' })
        : new WebMOutputFormat(),
    target: new BufferTarget(),
  })
  const video = new CanvasSource(canvas, {
    codec: videoCodec,
    bitrate: VIDEO_BITRATE,
    // 每秒一个关键帧，便于拖动
    keyFrameInterval: 1,
  })
  output.addVideoTrack(video, { frameRate: fps })
  const sound =
    audio && audioCodec
      ? new AudioBufferSource({ codec: audioCodec, bitrate: AUDIO_BITRATE })
      : null
  if (sound) output.addAudioTrack(sound)

  try {
    await output.start()
    // 音频与视频并行写入：封装器要两条轨交错，先等音频写完可能卡住等视频
    let audioError: unknown = null
    const audioDone =
      sound && audio
        ? sound.add(audio).catch((error: unknown) => {
            audioError = error
          })
        : Promise.resolve()
    for (let i = 0; i < frames; i++) {
      draw(ctx, i)
      await video.add(i / fps, 1 / fps)
      if (i % 5 === 0) {
        onProgress?.(i / frames)
        // 让出主线程，进度能刷新
        await new Promise((r) => setTimeout(r, 0))
      }
      if (audioError) throw audioError
    }
    await audioDone
    if (audioError) throw audioError
    await output.finalize()
  } catch (error) {
    await output.cancel().catch(() => {})
    throw error
  }
  const buffer = output.target.buffer
  if (!buffer) throw new Error('empty output')
  onProgress?.(1)
  return {
    blob: new Blob([buffer], { type: container === 'mp4' ? 'video/mp4' : 'video/webm' }),
    withAudio: sound !== null,
  }
}
