// 本地音频的迷你波形：画出整首的峰值，高亮将要导出的片段，播放时画播放头。
// 点击或拖动设置起点（与 Start at 滑杆双向同步）；键盘与读屏仍用滑杆，画布只作图片描述。
import { type PointerEvent, useEffect, useMemo, useRef } from 'react'
import { m } from '../../../paraglide/messages.js'
import { usePageLocale } from '../../i18n/page-locale.ts'
import { exportAudioSeconds } from './export-length.ts'
import { selectionCopy } from './selection-copy.ts'
import type { LocalAudio } from './use-sound.ts'
import {
  computePeaks,
  pointerToStart,
  resamplePeaks,
  selection,
  waveLayout,
} from './waveform-peaks.ts'

/** 同一段音频只扫一次；换宽度、重新挂载都复用 */
const peakCache = new WeakMap<AudioBuffer, Float32Array>()

function peaksOf(buffer: AudioBuffer) {
  let peaks = peakCache.get(buffer)
  if (!peaks) {
    const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) =>
      buffer.getChannelData(i),
    )
    peaks = computePeaks(channels)
    peakCache.set(buffer, peaks)
  }
  return peaks
}

/** 柱宽与间距（CSS 像素） */
const BAR = 2
const GAP = 1

interface Colors {
  band: string
  bar: string
  rest: string
  head: string
  empty: string
}

/** 从设计 token 取色：在画布旁放一个探针元素，读浏览器算好的颜色（工作台局部覆盖的变量也算进去） */
function readColors(anchor: HTMLElement): Colors {
  const probe = document.createElement('span')
  probe.style.display = 'none'
  const parent = anchor.parentElement ?? document.body
  parent.appendChild(probe)
  const read = (name: string) => {
    probe.style.color = `var(${name})`
    return getComputedStyle(probe).color
  }
  const colors = {
    band: read('--primary'),
    bar: read('--foreground'),
    rest: read('--muted-foreground'),
    head: read('--fluid-accent'),
    empty: read('--background'),
  }
  probe.remove()
  return colors
}

export function Waveform({
  file,
  startSec,
  segmentSeconds,
  onStart,
  loopTime,
  playing,
}: {
  file: LocalAudio
  startSec: number
  segmentSeconds: number
  onStart: (sec: number) => void
  loopTime: () => number | null
  playing: boolean
}) {
  const locale = usePageLocale()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const colorsRef = useRef<Colors | null>(null)
  const peaks = useMemo(() => peaksOf(file.buffer), [file.buffer])
  const duration = file.buffer.duration
  // 选段与导出同一规则：导出的音轨时长、按采样截取，静音不舍入
  const sel = selection(
    startSec,
    exportAudioSeconds(segmentSeconds),
    file.buffer.length,
    file.buffer.sampleRate,
  )

  // 画一帧：只读最新的 props（经 ref），供尺寸、像素密度、主题变化与播放动画共用
  const drawRef = useRef(() => {})
  drawRef.current = () => {
    const canvas = canvasRef.current
    if (!canvas) return
    const width = canvas.clientWidth
    const height = canvas.clientHeight
    if (!width || !height) return
    const dpr = window.devicePixelRatio || 1
    const w = Math.round(width * dpr)
    const h = Math.round(height * dpr)
    if (canvas.width !== w) canvas.width = w
    if (canvas.height !== h) canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    colorsRef.current ??= readColors(canvas)
    const colors = colorsRef.current
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, width, height)

    // 音频区在左、静音区固定在右端，波形柱、高亮、起点、播放头与指针换算都用同一个布局
    const lay = waveLayout(width, duration)
    const silent = sel.silent > 0
    const x0 = lay.x(startSec)
    const x1 = lay.x(startSec + sel.audioSeconds)
    ctx.globalAlpha = 0.5
    ctx.fillStyle = colors.band
    if (x1 > x0) ctx.fillRect(x0, 0, x1 - x0, height)

    const columns = Math.max(1, Math.floor(lay.audioWidth / (BAR + GAP)))
    const cols = resamplePeaks(peaks, columns)
    const step = lay.audioWidth / columns
    const mid = height / 2
    for (let c = 0; c < columns; c++) {
      const x = c * step + (step - BAR) / 2
      const inside = x + BAR > x0 && x < x1
      ctx.globalAlpha = inside ? 1 : 0.5
      ctx.fillStyle = inside ? colors.bar : colors.rest
      const bar = Math.max(1, (cols[c] ?? 0) * (height - 6))
      ctx.fillRect(x, mid - bar / 2, BAR, bar)
    }

    // 静音区：音频结束之后的位置。选段带静音时用高亮色斜纹，否则淡淡画出空位
    ctx.globalAlpha = 1
    ctx.fillStyle = colors.empty
    ctx.fillRect(lay.slotX, 0, width - lay.slotX, height)
    ctx.save()
    ctx.beginPath()
    ctx.rect(lay.slotX, 0, width - lay.slotX, height)
    ctx.clip()
    ctx.strokeStyle = silent ? colors.band : colors.rest
    ctx.lineWidth = 1.5
    ctx.globalAlpha = silent ? 0.8 : 0.25
    for (let x = lay.slotX - height; x < width; x += 5) {
      ctx.moveTo(x, height)
      ctx.lineTo(x + height, 0)
    }
    ctx.stroke()
    ctx.restore()

    // 起点线：前景色 3px 实线；播放头：强调色 2px 细线，上下带圆点，窄选段里两者也分得清
    ctx.globalAlpha = 1
    ctx.fillStyle = colors.bar
    ctx.fillRect(Math.min(x0, lay.audioWidth - 3), 0, 3, height)
    const t = loopTime()
    if (t !== null) {
      // 预览循环按理论拍长，导出按帧取整，差不到一帧；有声部分按音频坐标，之后进静音区
      const loop = Math.max(segmentSeconds, sel.audioSeconds)
      const xh =
        t < sel.audioSeconds || loop <= sel.audioSeconds
          ? lay.x(startSec + t)
          : lay.silentX((t - sel.audioSeconds) / (loop - sel.audioSeconds))
      const xc = Math.max(1, Math.min(width - 1, xh))
      ctx.fillStyle = colors.head
      ctx.fillRect(xc - 1, 0, 2, height)
      ctx.beginPath()
      ctx.arc(xc, 3, 3, 0, Math.PI * 2)
      ctx.arc(xc, height - 3, 3, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: 这些值变了就重画一帧，画法本身从 drawRef 读最新值
  useEffect(() => {
    drawRef.current()
  }, [peaks, startSec, sel.end, sel.audioSeconds])

  // 像素密度变化（拖到另一块屏幕、缩放）但 CSS 尺寸不变时也要重画：监听当前密度的媒体查询，变了按新密度重新订阅
  useEffect(() => {
    let query: MediaQueryList | null = null
    const onChange = () => {
      subscribe()
      drawRef.current()
    }
    function subscribe() {
      query?.removeEventListener('change', onChange)
      query = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`)
      query.addEventListener('change', onChange)
    }
    subscribe()
    return () => query?.removeEventListener('change', onChange)
  }, [])

  // 尺寸与深浅色变化时重画；换主题要重新取色
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const resize = new ResizeObserver(() => drawRef.current())
    resize.observe(canvas)
    const theme = new MutationObserver(() => {
      colorsRef.current = null
      drawRef.current()
    })
    theme.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'style'],
    })
    return () => {
      resize.disconnect()
      theme.disconnect()
    }
  }, [])

  // 播放时逐帧画播放头；停下后再画一帧把播放头擦掉
  useEffect(() => {
    if (!playing) {
      drawRef.current()
      return
    }
    let frame = 0
    const tick = () => {
      drawRef.current()
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing])

  function seek(e: PointerEvent<HTMLCanvasElement>) {
    const rect = e.currentTarget.getBoundingClientRect()
    onStart(pointerToStart(e.clientX - rect.left, rect.width, duration))
  }

  return (
    <canvas
      ref={canvasRef}
      role="img"
      aria-label={selectionCopy(sel, locale).label}
      data-testid="audio-waveform"
      className="block h-12 w-full cursor-pointer touch-none rounded-lg bg-muted"
      onPointerDown={(e) => {
        if (e.button !== 0) return
        e.currentTarget.setPointerCapture(e.pointerId)
        seek(e)
      }}
      onPointerMove={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) seek(e)
      }}
    />
  )
}
