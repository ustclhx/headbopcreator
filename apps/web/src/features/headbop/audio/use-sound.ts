// 工作台的声音状态：选哪套节拍或本地音频、起点、拍偏移、音量，以及预览播放和导出渲染。
// 本地音频只在浏览器里解码，不发任何网络请求。
import { useEffect, useRef, useState } from 'react'
import type { StyleId } from '../engine.ts'
import { BEATS, type BeatId } from './beats.ts'
import { detectBpm } from './bpm-detect.ts'
import { animTime, LivePlayer, renderSound, sliceSegment } from './sound.ts'

export type SoundChoice = 'mute' | BeatId | 'file'

export interface LocalAudio {
  name: string
  buffer: AudioBuffer
  detectedBpm: number | null
}

/** 本地音频大小上限（解码后整段都在内存里） */
const MAX_FILE_BYTES = 60 * 1024 * 1024

export function useSound({
  bpm,
  seconds,
  onTempo,
}: {
  bpm: number
  /** 导出与预览循环的时长（整拍） */
  seconds: number
  /** 选节拍或测出速度时同步工作台的 BPM 与推荐动作 */
  onTempo: (bpm: number, style?: StyleId) => void
}) {
  const [choice, setChoice] = useState<SoundChoice>('mute')
  const [file, setFile] = useState<LocalAudio | null>(null)
  const [startSec, setStartSec] = useState(0)
  const [offsetMs, setOffsetMs] = useState(0)
  const [volume, setVolume] = useState(0.8)
  const [playing, setPlaying] = useState(false)
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState('')
  const playerRef = useRef<LivePlayer | null>(null)

  const player = () => {
    playerRef.current ??= new LivePlayer()
    return playerRef.current
  }

  useEffect(() => () => playerRef.current?.close(), [])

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
    const id = setTimeout(() => startFile(file, startSec, offsetMs), 150)
    return () => clearTimeout(id)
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
    playerRef.current?.stop()
    setPlaying(false)
    setChoice('mute')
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
      playerRef.current?.stop()
      setPlaying(false)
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
    playerRef.current?.stop()
    setPlaying(false)
    setLoading(true)
    setMessage('')
    try {
      const data = await input.arrayBuffer()
      // 离线上下文只用来解码，不需要用户点击就能用
      const decoder = new OfflineAudioContext(1, 1, 48000)
      const buffer = await decoder.decodeAudioData(data)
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
      setMessage('Couldn’t read that audio file. Try MP3, WAV, M4A, or OGG.')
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
    /** 正在播放时预览动画应使用的拍相位 */
    phase: () => playerRef.current?.phase() ?? null,
  }
}

export type SoundState = ReturnType<typeof useSound>
