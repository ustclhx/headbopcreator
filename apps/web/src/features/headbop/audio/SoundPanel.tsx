// 「Sound」控件区：静音／四套内置节拍／本地音频，播放开关、起点、拍偏移与音量。
import { Button } from '@headbopcreator/ui'
import type { ChangeEvent } from 'react'
import { Chip, Range } from '../controls.tsx'
import { BEATS } from './beats.ts'
import type { SoundState } from './use-sound.ts'

function formatTime(sec: number) {
  const m = Math.floor(sec / 60)
  const s = sec - m * 60
  return `${m}:${s.toFixed(1).padStart(4, '0')}`
}

export function SoundPanel({ sound }: { sound: SoundState }) {
  const { choice, file } = sound

  function onAudioFile(e: ChangeEvent<HTMLInputElement>) {
    const input = e.target.files?.[0]
    e.target.value = ''
    if (input) void sound.loadFile(input)
  }

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap gap-2">
        <Chip active={choice === 'mute'} onClick={sound.chooseMute}>
          No sound
        </Chip>
        {BEATS.map((b) => (
          <Chip
            key={b.id}
            active={choice === b.id}
            onClick={() => sound.chooseBeat(b.id)}
            label={`${b.name}, ${b.bpm} BPM`}
          >
            {b.name} <span className="tabular-nums opacity-70">{b.bpm}</span>
          </Chip>
        ))}
        {file && (
          <Chip active={choice === 'file'} onClick={sound.chooseFile}>
            Your audio
          </Chip>
        )}
      </div>
      {choice !== 'mute' && choice !== 'file' && (
        <p className="text-caption text-muted-foreground">
          Copyright-free built-in beat, made in your browser
        </p>
      )}

      <label className="grid cursor-pointer place-items-center rounded-xl border-2 border-dashed p-3 text-center text-body hover:bg-hover">
        <span className="font-semibold">
          {sound.loading ? 'Reading audio…' : file ? 'Change audio' : 'Choose audio'}
        </span>
        <span className="text-caption text-muted-foreground">
          Stays on your device · Use audio you have rights to
        </span>
        <input type="file" accept="audio/*" className="sr-only" onChange={onAudioFile} />
      </label>

      {choice !== 'mute' && (
        <Button type="button" variant="outline" onClick={sound.togglePlay}>
          {sound.playing ? 'Stop sound' : 'Play sound'}
        </Button>
      )}

      {choice === 'file' && file && (
        <div className="grid gap-3">
          <p className="truncate text-caption text-muted-foreground">
            {file.name} · {formatTime(file.buffer.duration)}
          </p>
          <Range
            label="Start at"
            value={sound.startSec}
            min={0}
            max={Math.max(0, Math.floor(file.buffer.duration * 10) / 10)}
            step={0.1}
            onChange={sound.setStartSec}
            display={formatTime(sound.startSec)}
          />
          <Range
            label="Nod timing"
            value={sound.offsetMs}
            min={0}
            max={500}
            step={10}
            onChange={sound.setOffsetMs}
            display={`${sound.offsetMs} ms`}
          />
          <p className="text-caption text-muted-foreground">Shift until each nod lands on a beat</p>
        </div>
      )}

      {choice !== 'mute' && (
        <Range
          label="Volume"
          value={sound.volume}
          min={0}
          max={1}
          step={0.05}
          onChange={sound.setVolume}
          display={`${Math.round(sound.volume * 100)}%`}
        />
      )}

      {sound.message && (
        <p aria-live="polite" className="text-caption text-muted-foreground">
          {sound.message}
        </p>
      )}
    </div>
  )
}
