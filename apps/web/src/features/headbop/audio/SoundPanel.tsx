// 「Sound」控件区：静音／四套内置节拍／本地音频，播放开关、起点、拍偏移与音量。
import { Button } from '@headbopcreator/ui'
import type { ChangeEvent } from 'react'
import { m } from '../../../paraglide/messages.js'
import { usePageLocale } from '../../i18n/page-locale.ts'
import { Chip, Range } from '../controls.tsx'
import { BEATS } from './beats.ts'
import { formatSeconds, formatTime } from './format-time.ts'
import type { SoundState } from './use-sound.ts'
import { Waveform } from './Waveform.tsx'
import { maxStart, selection } from './waveform-peaks.ts'

export function SoundPanel({ sound }: { sound: SoundState }) {
  const { choice, file } = sound
  const locale = usePageLocale()
  const sel = file ? selection(sound.startSec, sound.segmentSeconds, file.buffer.duration) : null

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
          {sel && (
            <p data-testid="audio-selection" className="text-caption tabular-nums">
              {sel.silent > 0
                ? m.headbop_waveform_selected_silent(
                    {
                      start: formatTime(sel.start),
                      end: formatTime(sel.end),
                      seconds: formatSeconds(sel.silent),
                    },
                    { locale },
                  )
                : m.headbop_waveform_selected(
                    { start: formatTime(sel.start), end: formatTime(sel.end) },
                    { locale },
                  )}
            </p>
          )}
          <Waveform
            file={file}
            startSec={sound.startSec}
            segmentSeconds={sound.segmentSeconds}
            onStart={sound.setStartSec}
            loopTime={sound.loopTime}
            playing={sound.playing}
          />
          <Range
            label="Start at"
            value={sound.startSec}
            min={0}
            max={maxStart(file.buffer.duration)}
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
