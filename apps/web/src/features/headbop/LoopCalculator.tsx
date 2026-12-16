// /bpm-to-loop-calculator 的计算器：输入即算，结果区 aria-live；合法输入写回本页查询串（可分享）。
// 预渲染用默认值直出一组完整结果，无脚本也能读到。只由本页路由导入，不进首页包。
import { Button, buttonVariants, Input, Label } from '@headbopcreator/ui'
import { type ReactNode, useEffect, useId, useState } from 'react'
import { EXPORT_FPS } from './audio/export-length.ts'
import { BPM_MAX, BPM_MIN } from './content.ts'
import {
  BEAT_CHOICES,
  CALC_BEATS_MAX,
  CALC_BEATS_MIN,
  CALC_BPM_MAX,
  CALC_BPM_MIN,
  CALC_DEFAULTS,
  type CalcInput,
  FPS_CHOICES,
  type Fps,
  fixed,
  isValidBeats,
  isValidBpm,
  LOOP_REPEATS,
  loopMath,
  makerBpm,
  makerLink,
  parseCalcQuery,
  seconds3,
  signedMs,
  toCalcQuery,
} from './loop-calculator.ts'

export function LoopCalculator() {
  // 输入框保留原始文字（允许暂时为空或不合法），合法时才参与计算并写回地址
  const [bpmText, setBpmText] = useState(String(CALC_DEFAULTS.bpm))
  const [beatsText, setBeatsText] = useState(String(CALC_DEFAULTS.beats))
  const [fps, setFps] = useState<Fps>(CALC_DEFAULTS.fps)
  // 读到地址参数之前不回写，免得默认值先把分享链接里的参数覆盖掉
  const [loaded, setLoaded] = useState(false)
  const ids = { bpm: useId(), beats: useId(), fps: useId(), bpmHint: useId(), beatsHint: useId() }

  // 预渲染按默认值输出；水合后读一次地址里的参数（分享链接）
  useEffect(() => {
    const q = parseCalcQuery(window.location.search)
    setBpmText(String(q.bpm))
    setBeatsText(String(q.beats))
    setFps(q.fps)
    setLoaded(true)
  }, [])

  const bpm = Number(bpmText)
  const beats = Number(beatsText)
  const bpmOk = bpmText.trim() !== '' && isValidBpm(bpm)
  const beatsOk = beatsText.trim() !== '' && isValidBeats(beats)
  const input: CalcInput | null = bpmOk && beatsOk ? { bpm, beats, fps } : null
  const result = input && loopMath(input)
  const query = input ? toCalcQuery(input) : null

  useEffect(() => {
    if (!loaded || query === null) return
    const url = new URL(window.location.href)
    if (url.search === `?${query}`) return
    url.search = query
    window.history.replaceState(window.history.state, '', url)
  }, [loaded, query])

  return (
    <section
      aria-labelledby={`${ids.bpm}-title`}
      className="grid gap-6 rounded-2xl border-2 bg-card p-4 sm:p-6"
    >
      <h2 id={`${ids.bpm}-title`} className="sr-only">
        Calculator
      </h2>
      <div className="grid gap-4">
        <div className="grid gap-1.5">
          <Label htmlFor={ids.bpm}>Tempo (BPM)</Label>
          <Input
            id={ids.bpm}
            type="number"
            inputMode="decimal"
            min={CALC_BPM_MIN}
            max={CALC_BPM_MAX}
            step="any"
            value={bpmText}
            onChange={(e) => setBpmText(e.target.value)}
            aria-invalid={!bpmOk}
            aria-describedby={ids.bpmHint}
            className="max-w-40 border-muted-foreground tabular-nums"
          />
          <p
            id={ids.bpmHint}
            className={
              bpmOk ? 'text-caption text-muted-foreground' : 'text-caption text-destructive'
            }
          >
            {bpmOk
              ? `${CALC_BPM_MIN}–${CALC_BPM_MAX} BPM`
              : `Enter a tempo from ${CALC_BPM_MIN} to ${CALC_BPM_MAX} BPM.`}
          </p>
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor={ids.beats}>Beats</Label>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              id={ids.beats}
              type="number"
              inputMode="numeric"
              min={CALC_BEATS_MIN}
              max={CALC_BEATS_MAX}
              step={1}
              value={beatsText}
              onChange={(e) => setBeatsText(e.target.value)}
              aria-invalid={!beatsOk}
              aria-describedby={ids.beatsHint}
              className="max-w-20 border-muted-foreground tabular-nums"
            />
            {/* 预设与输入框同一行时同高（鼠标 36、触屏 44）；放不下时五个预设整组换行 */}
            <div className="flex gap-2">
              {BEAT_CHOICES.map((n) => {
                const active = beatsOk && beats === n
                return (
                  <Button
                    key={n}
                    type="button"
                    variant={active ? 'primary' : 'secondary'}
                    aria-pressed={active}
                    aria-label={`${n} beats`}
                    onClick={() => setBeatsText(String(n))}
                  >
                    {n}
                  </Button>
                )
              })}
            </div>
          </div>
          <p
            id={ids.beatsHint}
            className={
              beatsOk ? 'text-caption text-muted-foreground' : 'text-caption text-destructive'
            }
          >
            {beatsOk
              ? 'Four beats make one bar in most songs.'
              : `Enter a whole number from ${CALC_BEATS_MIN} to ${CALC_BEATS_MAX}.`}
          </p>
        </div>

        <fieldset className="grid gap-1.5">
          <legend className="mb-1.5 font-medium text-body">Frame rate</legend>
          <div className="flex flex-wrap gap-2">
            {FPS_CHOICES.map((value) => (
              <Button
                key={value}
                type="button"
                size="sm"
                variant={fps === value ? 'primary' : 'secondary'}
                aria-pressed={fps === value}
                aria-label={`${value} fps`}
                onClick={() => setFps(value)}
              >
                {value} fps
              </Button>
            ))}
          </div>
          <p className="text-caption text-muted-foreground">
            The maker exports video at {EXPORT_FPS} fps.
          </p>
        </fieldset>
      </div>

      <div aria-live="polite" className="grid gap-4 border-t pt-6">
        {result && input ? (
          <>
            <dl className="grid gap-3 sm:grid-cols-2">
              <Stat label="Loop length" value={seconds3(result.loopSeconds)} />
              <Stat
                label="Rounded"
                value={`${result.frames} frames`}
                note={`Plays for ${seconds3(result.frameSeconds)}`}
              />
              <Stat label="One beat" value={`${fixed(result.beatMs, 1)} ms`} />
              <Stat
                label="Exact frames"
                value={fixed(result.exactFrames, 2)}
                note={`${fixed(result.framesPerBeat, 2)} frames per beat`}
              />
              <Stat
                label="Drift per loop"
                value={signedMs(result.driftMs)}
                note={`After ${LOOP_REPEATS} loops: ${signedMs(result.repeatDriftMs)}`}
              />
              <Stat
                label="GIF frame delay"
                value={`${result.gif.delayCs}/100 s (${result.gif.frameMs} ms)`}
                note={`A ${input.fps} fps frame is ${fixed(result.gif.idealFrameMs, 1)} ms. The GIF loop plays in ${seconds3(result.gif.loopSeconds)} (${signedMs(result.gif.driftMs)}).`}
              />
            </dl>
            <p className="text-body">
              {result.wholeFramesPerBeat
                ? `Clean loop: every beat is exactly ${fixed(result.framesPerBeat, 2)} frames.`
                : 'Beats fall between frames, so rounding shifts the loop slightly. Try a tempo from the clean list below, or more beats.'}
            </p>
            <p className="rounded-xl bg-muted p-3 font-mono text-caption text-muted-foreground">
              60 ÷ {fixed(input.bpm, 3)} = {fixed(result.beatMs / 1000, 4)} s per beat
              <br />
              {input.beats} × {fixed(result.beatMs / 1000, 4)} = {seconds3(result.loopSeconds)}
              <br />
              {result.loopSeconds.toFixed(3)} × {input.fps} = {fixed(result.exactFrames, 2)} frames
              → {result.frames}
            </p>
          </>
        ) : (
          <p className="text-body text-muted-foreground">
            Fix the highlighted field to see the loop length.
          </p>
        )}
      </div>

      <MakerAction bpm={bpmOk ? bpm : null} />
    </section>
  )
}

function Stat({ label, value, note }: { label: string; value: string; note?: ReactNode }) {
  return (
    <div className="grid content-start gap-1 rounded-xl border p-3">
      <dt className="text-caption text-muted-foreground">{label}</dt>
      <dd className="font-semibold text-title tabular-nums">{value}</dd>
      {note && <dd className="text-caption text-muted-foreground">{note}</dd>}
    </div>
  )
}

/** 打开工作台：工作台只接受 BPM_MIN–BPM_MAX，超出时如实说明会打开的速度，并给出减半或加倍的建议 */
function MakerAction({ bpm }: { bpm: number | null }) {
  if (bpm === null) {
    return (
      <div>
        <Button type="button" size="lg" disabled>
          Open in maker
        </Button>
      </div>
    )
  }
  const opened = makerBpm(bpm)
  const clamped = opened !== Math.round(bpm)
  const half = bpm / 2
  const double = bpm * 2
  const tip =
    bpm > BPM_MAX && half >= BPM_MIN
      ? ` For a fast song, try half-time: ${fixed(half, 1)} BPM.`
      : bpm < BPM_MIN && double <= BPM_MAX
        ? ` For a slow song, try double-time: ${fixed(double, 1)} BPM.`
        : ''
  return (
    <div className="grid gap-1.5">
      <div>
        <a href={makerLink(bpm)} data-link-zone="action" className={buttonVariants({ size: 'lg' })}>
          Open in maker at {opened} BPM
        </a>
      </div>
      {clamped && (
        <p className="text-caption text-muted-foreground">
          The maker’s Tempo goes from {BPM_MIN} to {BPM_MAX} BPM, so {fixed(bpm, 1)} BPM opens as{' '}
          {opened} BPM.{tip}
        </p>
      )}
    </div>
  )
}
