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
  isBpmInRange,
  isValidBeats,
  isValidBpm,
  LOOP_REPEATS,
  loopMath,
  type MakerGif,
  makerBpm,
  makerGif,
  makerLink,
  parseCalcQuery,
  seconds3,
  signedMs,
  withCalcQuery,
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
  const gif = input && makerGif(input.bpm)
  const qBpm = input?.bpm
  const qBeats = input?.beats
  const qFps = input?.fps

  useEffect(() => {
    if (!loaded || qBpm === undefined || qBeats === undefined || qFps === undefined) return
    const url = new URL(window.location.href)
    // 只改计算器自己的三个键，utm_* 等来源参数原样保留
    const search = withCalcQuery(url.search, { bpm: qBpm, beats: qBeats, fps: qFps })
    if (url.search === `?${search}`) return
    url.search = search
    window.history.replaceState(window.history.state, '', url)
  }, [loaded, qBpm, qBeats, qFps])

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
              : bpmText.trim() !== '' && isBpmInRange(bpm)
                ? 'Enter a tempo with up to two decimal places.'
                : `Enter a tempo from ${CALC_BPM_MIN} to ${CALC_BPM_MAX} BPM.`}
          </p>
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor={ids.beats}>Beats per loop</Label>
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
              ? `Enter ${CALC_BEATS_MIN}–${CALC_BEATS_MAX} whole beats. In 4/4 time, four beats make one bar.`
              : `Enter a whole number of beats from ${CALC_BEATS_MIN} to ${CALC_BEATS_MAX}.`}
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
        {result && input && gif ? (
          <>
            <dl className="grid gap-3 sm:grid-cols-2">
              <Stat stat="loop" label="Beat-aligned loop" value={seconds3(result.loopSeconds)} />
              <Stat
                stat="frames"
                label="Rounded video frames"
                value={`${result.frames} frames`}
                note={`Video length: ${seconds3(result.frameSeconds)}`}
              />
              <Stat stat="beat" label="One beat" value={`${fixed(result.beatMs, 1)} ms`} />
              <Stat
                stat="exact"
                label="Frames before rounding"
                value={`${fixed(result.exactFrames, 2)} frames`}
                note={`${result.signs.framesPerBeat === '=' ? '' : 'About '}${fixed(result.framesPerBeat, 2)} frames per beat`}
              />
              <Stat
                stat="drift"
                label="Video drift per loop"
                value={signedMs(result.driftMs)}
                note={`After ${LOOP_REPEATS} repeats: ${signedMs(result.repeatDriftMs)}${driftDirection(result.driftMs, result.videoOnTime)}`}
              />
              <Stat
                stat="gif"
                label={`Maker GIF at ${gif.bpm} BPM`}
                value={`${gif.frames} frames × ${gif.frameMs} ms`}
                note={gifNote(gif)}
              />
            </dl>
            <p className="text-body">
              {result.wholeFramesPerBeat
                ? 'Each beat lands on a video frame. This video loop has no rounding drift.'
                : result.videoOnTime
                  ? 'Some beats fall between frames, but the video loop ends on time.'
                  : 'Rounding shifts the video loop. Try a different beat count or one of the frame-aligned tempos below.'}
            </p>
            <p className="rounded-xl bg-muted p-3 font-mono text-caption text-muted-foreground">
              60 ÷ {fixed(input.bpm, 2)} {result.signs.beatSeconds} {fixed(result.beatMs / 1000, 4)}{' '}
              s per beat
              <br />({input.beats} × 60) ÷ {fixed(input.bpm, 2)} {result.signs.loopSeconds}{' '}
              {seconds3(result.loopSeconds)}
              <br />({input.beats} × 60 × {input.fps}) ÷ {fixed(input.bpm, 2)}{' '}
              {result.signs.exactFrames} {fixed(result.exactFrames, 2)} frames → {result.frames}
            </p>
          </>
        ) : (
          <p className="text-body text-muted-foreground">{invalidMessage(bpmOk, beatsOk)}</p>
        )}
      </div>

      <MakerAction bpm={input ? input.bpm : null} />
    </section>
  )
}

/** 出错时点名需要改的字段，礼貌播报区随出错字段变化 */
function invalidMessage(bpmOk: boolean, beatsOk: boolean) {
  if (!bpmOk && !beatsOk) return 'Enter a valid tempo and beat count to see the results.'
  return bpmOk
    ? 'Enter a valid beat count to see the results.'
    : 'Enter a valid tempo to see the results.'
}

/** 漂移方向：正数视频结束得晚，负数结束得早 */
function driftDirection(driftMs: number, onTime: boolean) {
  if (onTime) return ''
  return driftMs > 0 ? ', so the video ends late.' : ', so the video ends early.'
}

/** 工作台 GIF：几拍、实际时长与整段和每帧的误差（带方向） */
function gifNote(gif: MakerGif) {
  const played = `Plays ${gif.beats} beats in ${seconds3(gif.gifSeconds)}`
  if (gif.onBeat) return `${played}, exactly on the beat.`
  return `${played}: ${signedMs(gif.errorMs)} in total (${signedMs(gif.frameErrorMs)} per frame), so it runs ${gif.errorMs > 0 ? 'long' : 'short'}.`
}

function Stat({
  stat,
  label,
  value,
  note,
}: {
  stat: string
  label: string
  value: string
  note?: ReactNode
}) {
  return (
    // data-stat 给浏览器用例定位结果项
    <div data-stat={stat} className="grid content-start gap-1 rounded-xl border p-3">
      <dt className="text-caption text-muted-foreground">{label}</dt>
      <dd className="font-semibold text-title tabular-nums">{value}</dd>
      {note && <dd className="text-caption text-muted-foreground">{note}</dd>}
    </div>
  )
}

/**
 * 打开工作台：工作台只接受 BPM_MIN–BPM_MAX 的整数。实际打开的 BPM 与输入不同时（小数取整、超出范围）
 * 说明会打开的速度，超出范围时给出减半或加倍的手动设置；拍数和帧率不会带过去。任一字段无效时整组禁用。
 */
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
  const range = `The maker accepts whole-number tempos from ${BPM_MIN} to ${BPM_MAX} BPM.`
  const note =
    opened === bpm
      ? null
      : bpm > BPM_MAX
        ? `${range} It opens at ${opened} BPM. To nod on every other beat, set the maker to ${Math.round(bpm / 2)} BPM.`
        : bpm < BPM_MIN
          ? `${range} It opens at ${opened} BPM. To nod twice per beat, set the maker to ${Math.round(bpm * 2)} BPM.`
          : `${range} It rounds ${fixed(bpm, 3)} BPM to ${opened} BPM.`
  return (
    <div className="grid gap-1.5">
      <div>
        <a href={makerLink(bpm)} data-link-zone="action" className={buttonVariants({ size: 'lg' })}>
          Open in maker at {opened} BPM
        </a>
      </div>
      {note && (
        <p className="text-caption text-muted-foreground">
          {note} The beat count and frame rate don’t carry over.
        </p>
      )}
    </div>
  )
}
