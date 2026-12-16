// 工作台的声音状态：选哪套节拍或本地音频、起点、拍偏移、音量，以及预览播放和导出渲染。
// 本地音频只在浏览器里解码，不发任何网络请求。
import { useEffect, useRef, useState } from 'react'
import type { StyleId } from '../engine.ts'
import { BEATS, type BeatId } from './beats.ts'
import { detectBpm } from './bpm-detect.ts'
import { beatsToSeconds, exportAudioSeconds } from './export-length.ts'
import { animTime, LivePlayer, renderSound, sliceSegment } from './sound.ts'

export type SoundChoice = 'mute' | BeatId | 'file'

export interface LocalAudio {
  name: string
  buffer: AudioBuffer
  detectedBpm: number | null
}

/** 本地音频大小上限：对应最长时长 5 分钟的 48kHz 立体声 16 位 WAV（约 57.6 MB），解码前就拒 */
const MAX_FILE_BYTES = 60 * 1024 * 1024
/** 本地音频时长上限：解码后 48kHz 立体声浮点约 23 MB/分钟，5 分钟约 115 MB */
export const MAX_AUDIO_SECONDS = 5 * 60
const TOO_LONG =
  'That audio is longer than 5 minutes. Trim it to the part you need, then try again.'
const UNKNOWN_LENGTH =
  'Couldn’t check how long that audio is. Save it as MP3, WAV, or M4A, then try again.'

/**
 * 解码前先用媒体元素读本地文件的时长（不发网络请求）。没写时长的文件（如边录边存的 WebM）先报 Infinity，
 * 这时跳到末尾让浏览器扫出真实时长；仍读不到返回 null，由调用方拒绝，不整段解码。
 */
function probeDuration(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file)
    const el = document.createElement('audio')
    const done = (value: number | null) => {
      clearTimeout(timer)
      el.removeAttribute('src')
      el.load()
      URL.revokeObjectURL(url)
      resolve(value)
    }
    const timer = setTimeout(() => done(null), 5000)
    el.preload = 'metadata'
    el.onloadedmetadata = () => {
      if (Number.isFinite(el.duration)) {
        done(el.duration)
        return
      }
      el.ondurationchange = () => {
        if (Number.isFinite(el.duration)) done(el.duration)
      }
      el.currentTime = 1e9
    }
    el.onerror = () => done(null)
    el.src = url
  })
}

export function useSound({
  bpm,
  beats,
  onTempo,
}: {
  bpm: number
  /** 导出与预览循环的拍数 */
  beats: number
  /** 选节拍或测出速度时同步工作台的 BPM 与推荐动作 */
  onTempo: (bpm: number, style?: StyleId) => void
}) {
  const seconds = beatsToSeconds(beats, bpm)
  const [choice, setChoice] = useState<SoundChoice>('mute')
  const [file, setFile] = useState<LocalAudio | null>(null)
  const [startSec, setStartSec] = useState(0)
  const [offsetMs, setOffsetMs] = useState(0)
  const [volume, setVolume] = useState(0.8)
  const [playing, setPlaying] = useState(false)
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const playerRef = useRef<LivePlayer | null>(null)
  const restartRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const player = () => {
    playerRef.current ??= new LivePlayer()
    return playerRef.current
  }

  useEffect(() => () => playerRef.current?.close(), [])

  /** 停止预览：取消待执行的重切，停掉音源与排程（音频上下文随后挂起），按钮回到 Play sound */
  function halt() {
    if (restartRef.current) clearTimeout(restartRef.current)
    restartRef.current = null
    playerRef.current?.stop()
    setPlaying(false)
  }

  // 切到后台或离开页面时停播；回来后由用户再点 Play sound
  // biome-ignore lint/correctness/useExhaustiveDependencies: halt 只用 ref 与 setState，挂载时绑定一次即可
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') halt()
    }
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', halt)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', halt)
    }
  }, [])

  useEffect(() => {
    playerRef.current?.setVolume(volume)
  }, [volume])

  function startFile(audio: LocalAudio, start: number, offset: number) {
    player().playFile(sliceSegment(audio.buffer, start, seconds), offset / 1000, bpm)
    setPlaying(true)
  }

  // 节拍在播放中改速：接着当前相位走
  useEffect(() => {
    if (playing && choice !== 'file') playerRef.current?.setTempo(bpm)
  }, [bpm, playing, choice])

  // 本地音频在播放中改了起点或循环长度：重新截片段（拖滑杆时稍等再切）
  // biome-ignore lint/correctness/useExhaustiveDependencies: 只在片段相关的值变化时重切（选中与换文件时已直接开播）；offsetMs 由下一个 effect 即时生效
  useEffect(() => {
    if (!playing || choice !== 'file' || !file) return
    restartRef.current = setTimeout(() => {
      restartRef.current = null
      // 等待期间已停止（点了 Stop、切到后台）就不再开播
      if (playerRef.current?.playing) startFile(file, startSec, offsetMs)
    }, 150)
    return () => {
      if (restartRef.current) clearTimeout(restartRef.current)
      restartRef.current = null
    }
  }, [startSec, seconds, bpm])

  useEffect(() => {
    playerRef.current?.setOffset(offsetMs / 1000)
  }, [offsetMs])

  function chooseBeat(id: BeatId) {
    const beat = BEATS.find((b) => b.id === id)
    if (!beat) return
    setChoice(id)
    setMessage('')
    onTempo(beat.bpm, beat.style)
    player().playBeat(id, beat.bpm)
    setPlaying(true)
  }

  function chooseMute() {
    halt()
    setChoice('mute')
    setMessage('')
  }

  function chooseFile() {
    if (!file) return
    setChoice('file')
    setMessage('')
    if (file.detectedBpm) onTempo(file.detectedBpm)
    startFile(file, startSec, offsetMs)
  }

  function togglePlay() {
    if (playing) {
      halt()
      return
    }
    if (choice === 'file' && file) startFile(file, startSec, offsetMs)
    else if (choice !== 'mute' && choice !== 'file') {
      player().playBeat(choice, bpm)
      setPlaying(true)
    }
  }

  async function loadFile(input: File) {
    if (input.size > MAX_FILE_BYTES) {
      setMessage('That file is too big. Try one under 60 MB.')
      return
    }
    halt()
    setLoading(true)
    setMessage('')
    try {
      const known = await probeDuration(input)
      if (known === null) {
        setMessage(UNKNOWN_LENGTH)
        return
      }
      if (known > MAX_AUDIO_SECONDS) {
        setMessage(TOO_LONG)
        return
      }
      const data = await input.arrayBuffer()
      // 离线上下文只用来解码，不需要用户点击就能用
      const decoder = new OfflineAudioContext(1, 1, 48000)
      const buffer = await decoder.decodeAudioData(data)
      if (buffer.duration > MAX_AUDIO_SECONDS) {
        setMessage(TOO_LONG)
        return
      }
      const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) =>
        buffer.getChannelData(i),
      )
      const detectedBpm = detectBpm(channels, buffer.sampleRate)
      const audio = { name: input.name, buffer, detectedBpm }
      setFile(audio)
      setStartSec(0)
      setOffsetMs(0)
      setChoice('file')
      if (detectedBpm) onTempo(detectedBpm)
      setMessage(
        detectedBpm
          ? `Detected ~${detectedBpm} BPM. Use Tap tempo if it feels off.`
          : 'Couldn’t detect the tempo. Use Tap tempo or drag the Tempo slider.',
      )
    } catch {
      setMessage('Couldn’t read that audio file. Try MP3, WAV, or M4A.')
    } finally {
      setLoading(false)
    }
  }

  /** 导出用的音频，长度 = exportSeconds；静音返回 null */
  async function renderForExport(exportSeconds: number): Promise<AudioBuffer | null> {
    if (choice === 'mute') return null
    if (choice === 'file') {
      if (!file) return null
      const segment = sliceSegment(file.buffer, startSec, exportSeconds)
      return renderSound({ kind: 'file', segment }, bpm, exportSeconds, volume)
    }
    return renderSound({ kind: 'beat', id: choice }, bpm, exportSeconds, volume)
  }

  /** 导出画面第 t 秒对应的动画时间（本地音频按拍偏移挪动画面） */
  function exportTime(t: number) {
    return choice === 'file' ? animTime(t, offsetMs / 1000, bpm) : t
  }

  return {
    choice,
    file,
    startSec,
    offsetMs,
    volume,
    playing,
    loading,
    message,
    setStartSec,
    setOffsetMs,
    setVolume,
    chooseBeat,
    chooseMute,
    chooseFile,
    togglePlay,
    loadFile,
    renderForExport,
    exportTime,
    /** 导出与预览循环的时长（秒），波形上高亮这么长的片段 */
    segmentSeconds: seconds,
    /** 导出的音轨时长（与视频按帧取整后的较短者），波形选段与导出都用它 */
    exportSeconds: exportAudioSeconds(beats, bpm),
    /** 本地音频正在播放时，听到的位置在片段里的秒数；没在播返回 null */
    loopTime: () => playerRef.current?.loopTime() ?? null,
    /** 正在播放时预览动画应使用的拍相位 */
    phase: () => playerRef.current?.phase() ?? null,
  }
}

export type SoundState = ReturnType<typeof useSound>
