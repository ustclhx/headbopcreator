// 本地音频的迷你波形：画出整首的峰值，高亮将要导出的片段，播放时画播放头。
// 点击或拖动设置起点（与 Start at 滑杆双向同步）；键盘与读屏仍用滑杆，画布只作图片描述。
import { type PointerEvent, useEffect, useMemo, useRef } from 'react'
import { m } from '../../../paraglide/messages.js'
import { usePageLocale } from '../../i18n/page-locale.ts'
import { formatSeconds, formatTime } from './format-time.ts'
import type { LocalAudio } from './use-sound.ts'
import { computePeaks, pointerToStart, resamplePeaks, selection } from './waveform-peaks.ts'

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

/** 选段超出音频末尾时，画布右端画出的静音区宽度（CSS 像素）：整首坐标固定不变，静音另画在末尾 */
const SILENT_CAP = 12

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
  const sel = selection(startSec, segmentSeconds, duration)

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

    const silent = sel.silent > 0
    const x0 = Math.min(width, (startSec / duration) * width)
    const x1 = silent ? width : (sel.audioEnd / duration) * width
    ctx.globalAlpha = 0.5
    ctx.fillStyle = colors.band
    ctx.fillRect(x0, 0, Math.max(1, x1 - x0), height)

    const columns = Math.max(1, Math.floor(width / (BAR + GAP)))
    const cols = resamplePeaks(peaks, columns)
    const step = width / columns
    const mid = height / 2
    for (let c = 0; c < columns; c++) {
      const x = c * step + (step - BAR) / 2
      const inside = x + BAR > x0 && x < x1
      ctx.globalAlpha = inside ? 1 : 0.5
      ctx.fillStyle = inside ? colors.bar : colors.rest
      const bar = Math.max(1, (cols[c] ?? 0) * (height - 6))
      ctx.fillRect(x, mid - bar / 2, BAR, bar)
    }

    // 静音尾部：右端单独画一块斜纹区，表示导出时这几秒补静音
    const capX = width - SILENT_CAP
    if (silent) {
      ctx.globalAlpha = 1
      ctx.fillStyle = colors.empty
      ctx.fillRect(capX, 0, SILENT_CAP, height)
      ctx.save()
      ctx.beginPath()
      ctx.rect(capX, 0, SILENT_CAP, height)
      ctx.clip()
      ctx.strokeStyle = colors.band
      ctx.lineWidth = 1.5
      ctx.globalAlpha = 0.7
      for (let x = capX - height; x < width; x += 5) {
        ctx.moveTo(x, height)
        ctx.lineTo(x + height, 0)
      }
      ctx.stroke()
      ctx.restore()
    }

    // 起点线：前景色 3px 实线；播放头：强调色 2px 细线，上下带圆点，窄选段里两者也分得清
    ctx.globalAlpha = 1
    ctx.fillStyle = colors.bar
    ctx.fillRect(Math.min(x0, width - 3), 0, 3, height)
    const t = loopTime()
    if (t !== null) {
      const audioPart = sel.audioEnd - startSec
      let xh: number
      if (silent && t >= audioPart) {
        xh = capX + ((t - audioPart) / sel.silent) * SILENT_CAP
      } else {
        xh = ((startSec + t) / duration) * width
        if (silent) xh = Math.min(xh, capX)
      }
      xh = Math.max(1, Math.min(width - 1, xh))
      ctx.fillStyle = colors.head
      ctx.fillRect(xh - 1, 0, 2, height)
      ctx.beginPath()
      ctx.arc(xh, 3, 3, 0, Math.PI * 2)
      ctx.arc(xh, height - 3, 3, 0, Math.PI * 2)
      ctx.fill()
    }
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: 这些值变了就重画一帧，画法本身从 drawRef 读最新值
  useEffect(() => {
    drawRef.current()
  }, [peaks, startSec, sel.end, sel.silent])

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
      aria-label={
        sel.silent > 0
          ? m.headbop_waveform_label_silent(
              {
                start: formatTime(sel.start),
                end: formatTime(sel.end),
                seconds: formatSeconds(sel.silent),
              },
              { locale },
            )
          : m.headbop_waveform_label(
              { start: formatTime(sel.start), end: formatTime(sel.end) },
              { locale },
            )
      }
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
