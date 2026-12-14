// Headbop 工作台：Canvas 预览 + 控制面板 + 导出（GIF / WebM / PNG / 分享链接）。
// SSR 安全：首渲染只读路由里的查询串，不碰 window/document；Canvas 在 effect 里启动。
import { Button, cn, Input, Switch, Tabs, TabsItem } from '@headbopcreator/ui'
import { useLocation } from '@tanstack/react-router'
import {
  type ChangeEvent,
  type PointerEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react'
import { AI_MODES, AI_OPEN, AI_PHOTO_KEY, type AiMode, creditsText } from './ai/models.ts'
import { ACCENT_DOT, SELECTED_TILE, STAGE_FRAME, STUDIO_THEME } from './art-colors.ts'
import { CHARACTER_IDS, CHARACTERS, type CharacterId, type PhotoHead } from './characters.ts'
import { BPM_MAX, BPM_MIN } from './content.ts'
import {
  BACKGROUNDS,
  type BackgroundId,
  loopBeats,
  RATIOS,
  type RatioId,
  ratioSize,
  renderFrame,
  type Scene,
  SOLID_COLOR_NAMES,
  SOLID_COLORS,
  STYLES,
  type StyleId,
} from './engine.ts'
import { encodeGif } from './gif.ts'
import { CharacterFace } from './PresetThumb.tsx'
import { canEncodeOffline, encodeWebmOffline } from './webm-encode.ts'

interface Settings {
  c: CharacterId
  s: StyleId
  bpm: number
  amp: number
  bg: BackgroundId
  bc: string
  r: RatioId
  top: string
  bot: string
  fx: boolean
}

const DEFAULTS: Settings = {
  c: 'shiba',
  s: 'classic',
  bpm: 120,
  amp: 1,
  bg: 'radial',
  bc: SOLID_COLORS[0],
  r: '1:1',
  top: '',
  bot: '',
  fx: false,
}

function clamp(v: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, v))
}

function parseSettings(searchStr: string): Settings {
  const q = new URLSearchParams(searchStr)
  const pick = <T extends string>(key: string, list: readonly T[], fallback: T): T => {
    const v = q.get(key)
    return v !== null && (list as readonly string[]).includes(v) ? (v as T) : fallback
  }
  const num = (key: string, fallback: number, lo: number, hi: number) => {
    const v = Number(q.get(key))
    return q.get(key) !== null && Number.isFinite(v) ? clamp(v, lo, hi) : fallback
  }
  const bc = q.get('bc')
  return {
    c: pick('c', CHARACTER_IDS, DEFAULTS.c),
    s: pick(
      's',
      STYLES.map((x) => x.id),
      DEFAULTS.s,
    ),
    bpm: Math.round(num('bpm', DEFAULTS.bpm, BPM_MIN, BPM_MAX)),
    amp: Math.round(num('amp', DEFAULTS.amp, 0.2, 2) * 100) / 100,
    bg: pick(
      'bg',
      BACKGROUNDS.map((x) => x.id),
      DEFAULTS.bg,
    ),
    bc: bc && /^#[0-9a-f]{6}$/i.test(bc) ? bc.toLowerCase() : DEFAULTS.bc,
    r: pick(
      'r',
      RATIOS.map((x) => x.id),
      DEFAULTS.r,
    ),
    top: (q.get('top') ?? '').slice(0, 40),
    bot: (q.get('bot') ?? '').slice(0, 40),
    fx: q.get('fx') === '1',
  }
}

function toQuery(s: Settings) {
  const q = new URLSearchParams()
  q.set('c', s.c)
  q.set('s', s.s)
  q.set('bpm', String(s.bpm))
  if (s.amp !== DEFAULTS.amp) q.set('amp', String(s.amp))
  q.set('bg', s.bg)
  if (s.bg === 'solid') q.set('bc', s.bc)
  if (s.r !== DEFAULTS.r) q.set('r', s.r)
  if (s.top) q.set('top', s.top)
  if (s.bot) q.set('bot', s.bot)
  if (s.fx) q.set('fx', '1')
  return q.toString()
}

const TEMPO_PRESETS: { label: string; bpm: number; style?: StyleId }[] = [
  { label: 'Chill', bpm: 95 },
  { label: 'Pop', bpm: 120 },
  { label: 'Phonk', bpm: 135 },
  { label: 'Hyper', bpm: 160 },
  { label: 'Double-Beat', bpm: 128, style: 'double' },
]

const VIDEO_SECONDS = [3, 5, 8] as const

interface PhotoState {
  url: string
  img: HTMLImageElement
  shape: 'circle' | 'oval'
  offX: number
  offY: number
  zoom: number
  outline: boolean
  body: boolean
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}

function pickVideoMime() {
  if (typeof MediaRecorder === 'undefined') return null
  for (const t of ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']) {
    if (MediaRecorder.isTypeSupported(t)) return t
  }
  return null
}

function Group({
  title,
  children,
  aside,
}: {
  title: string
  children: ReactNode
  aside?: ReactNode
}) {
  return (
    <section className="grid gap-3 rounded-2xl border-2 bg-card p-3 sm:p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-black text-caption uppercase tracking-wider">
          <span aria-hidden="true" className="size-3 rounded-full border-2" style={ACCENT_DOT} />
          {title}
        </h3>
        {aside}
      </div>
      {children}
    </section>
  )
}

function Range({
  label,
  value,
  min,
  max,
  step,
  onChange,
  display,
}: {
  label: string
  value: number
  min: number
  max: number
  step: number
  onChange: (v: number) => void
  display: string
}) {
  return (
    <label className="grid gap-1">
      <span className="flex items-center justify-between text-body">
        <span>{label}</span>
        <span className="font-semibold tabular-nums">{display}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-8 w-full cursor-pointer accent-primary pointer-coarse:h-11"
      />
    </label>
  )
}

function Chip({
  active,
  onClick,
  children,
  label,
}: {
  active: boolean
  onClick: () => void
  children: ReactNode
  label?: string
}) {
  return (
    <Button
      type="button"
      size="sm"
      variant={active ? 'primary' : 'secondary'}
      aria-pressed={active}
      aria-label={label}
      onClick={onClick}
    >
      {children}
    </Button>
  )
}

export default function HeadbopStudio() {
  const searchStr = useLocation({ select: (l) => l.searchStr })
  // 首轮渲染用默认值，与预渲染的 HTML 一致；挂载后再读查询串（避免水合不一致）
  const [settings, setSettings] = useState<Settings>(DEFAULTS)
  const [applied, setApplied] = useState(false)
  const [mode, setMode] = useState<'character' | 'photo'>('character')
  const [photo, setPhoto] = useState<PhotoState | null>(null)
  const [aiTab, setAiTab] = useState(false)
  const [videoSec, setVideoSec] = useState<(typeof VIDEO_SECONDS)[number]>(5)
  const [busy, setBusy] = useState<null | 'gif' | 'webm' | 'png'>(null)
  const [status, setStatus] = useState('')
  const [beatFlash, setBeatFlash] = useState(false)

  const canvasRef = useRef<HTMLCanvasElement>(null)
  const miniRef = useRef<HTMLCanvasElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const [showMini, setShowMini] = useState(false)
  const sceneRef = useRef<Scene | null>(null)
  const phaseRef = useRef(0)
  const tapsRef = useRef<number[]>([])
  const dragRef = useRef<{ x: number; y: number } | null>(null)
  const lastSearch = useRef<string | null>(null)

  const set = <K extends keyof Settings>(key: K, value: Settings[K]) =>
    setSettings((s) => ({ ...s, [key]: value }))

  // 挂载后应用查询串；之后站内跳转（如点预设）改变查询串时重新读取
  useEffect(() => {
    if (searchStr === lastSearch.current) return
    const first = lastSearch.current === null
    lastSearch.current = searchStr
    setSettings(parseSettings(searchStr))
    if (!first) setMode('character')
    setApplied(true)
  }, [searchStr])

  // 参数写回地址栏（不产生历史记录）；查询串应用之前不回写
  useEffect(() => {
    if (!applied) return
    const qs = toQuery(settings)
    const id = setTimeout(() => {
      const url = `${window.location.pathname}?${qs}${window.location.hash}`
      window.history.replaceState(window.history.state, '', url)
    }, 250)
    return () => clearTimeout(id)
  }, [settings, applied])

  const photoHead: PhotoHead | null =
    mode === 'photo' && photo
      ? {
          image: photo.img,
          imgW: photo.img.naturalWidth,
          imgH: photo.img.naturalHeight,
          shape: photo.shape,
          offX: photo.offX,
          offY: photo.offY,
          zoom: photo.zoom,
          outline: photo.outline,
          body: photo.body,
        }
      : null

  const scene: Scene = {
    character: settings.c,
    photo: photoHead,
    style: settings.s,
    bpm: settings.bpm,
    amp: settings.amp,
    bg: settings.bg,
    solid: settings.bc,
    top: settings.top,
    bot: settings.bot,
    fx: settings.fx,
  }
  sceneRef.current = scene

  const size = ratioSize(settings.r)

  // 预览循环：拍相位累加，改 BPM 时相位连续
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    let raf = 0
    let last = performance.now()
    let lastBeat = -1
    const loop = (now: number) => {
      const sc = sceneRef.current
      if (sc) {
        const dt = Math.min(0.1, (now - last) / 1000)
        phaseRef.current += (dt * sc.bpm) / 60
        const beat = Math.floor(phaseRef.current)
        if (beat !== lastBeat) {
          lastBeat = beat
          setBeatFlash((f) => !f)
        }
        renderFrame(ctx, sc, canvas.width, canvas.height, (phaseRef.current * 60) / sc.bpm, {
          preview: true,
        })
        // 手机上预览滚出屏幕时，顶部缩小预览直接复制主画布
        const mini = miniRef.current
        if (mini && mini.offsetParent !== null) {
          const mctx = mini.getContext('2d')
          if (mctx) {
            if (mini.width !== canvas.width / 4 || mini.height !== canvas.height / 4) {
              mini.width = canvas.width / 4
              mini.height = canvas.height / 4
            }
            mctx.clearRect(0, 0, mini.width, mini.height)
            mctx.drawImage(canvas, 0, 0, mini.width, mini.height)
          }
        }
      }
      last = now
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [])

  // 预览滚出视口、编辑区仍在屏幕上时显示顶部缩小预览；离开编辑区收起
  useEffect(() => {
    const stage = stageRef.current
    const root = rootRef.current
    if (!stage || !root) return
    let stageVisible = true
    let rootVisible = true
    let stageAbove = false
    const update = () => setShowMini(!stageVisible && stageAbove && rootVisible)
    const so = new IntersectionObserver(([e]) => {
      if (!e) return
      stageVisible = e.isIntersecting
      stageAbove = e.boundingClientRect.top < 0
      update()
    })
    // 编辑区底部还要留出缩小预览的高度才算在屏幕上
    const ro = new IntersectionObserver(
      ([e]) => {
        if (!e) return
        rootVisible = e.isIntersecting
        update()
      },
      { rootMargin: '-140px 0px 0px 0px' },
    )
    so.observe(stage)
    ro.observe(root)
    return () => {
      so.disconnect()
      ro.disconnect()
    }
  }, [])

  // 释放上传图片的对象地址
  useEffect(() => {
    return () => {
      if (photo) URL.revokeObjectURL(photo.url)
    }
  }, [photo])

  function tap() {
    const now = performance.now()
    const taps = tapsRef.current.filter((t) => now - t < 2500)
    taps.push(now)
    tapsRef.current = taps.slice(-8)
    if (taps.length >= 2) {
      const span = (taps[taps.length - 1]! - taps[0]!) / (taps.length - 1)
      set('bpm', Math.round(clamp(60000 / span, BPM_MIN, BPM_MAX)))
    }
  }

  function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (file) loadPhoto(file)
  }

  function loadPhoto(file: Blob) {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      setPhoto((prev) => ({
        url,
        img,
        shape: prev?.shape ?? 'circle',
        offX: 0,
        offY: 0,
        zoom: 1,
        outline: prev?.outline ?? true,
        body: prev?.body ?? true,
      }))
      setMode('photo')
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      setStatus('Couldn’t open that image. Try a PNG, JPG, or WebP.')
    }
    img.src = url
  }

  // AI 生成页「Load into 2D studio」把头像地址放在 sessionStorage，回到首页后载入照片模式
  // biome-ignore lint/correctness/useExhaustiveDependencies: 只在挂载时读一次
  useEffect(() => {
    const url = sessionStorage.getItem(AI_PHOTO_KEY)
    if (!url) return
    sessionStorage.removeItem(AI_PHOTO_KEY)
    fetch(url)
      .then((res) => (res.ok ? res.blob() : Promise.reject(new Error(String(res.status)))))
      .then(loadPhoto)
      .catch(() =>
        setStatus(
          'Couldn’t load your AI avatar. Go back to download it, then upload it under Your photo.',
        ),
      )
  }, [])

  function updatePhoto(patch: Partial<PhotoState>) {
    setPhoto((p) => (p ? { ...p, ...patch } : p))
  }

  function onPointerDown(e: PointerEvent<HTMLCanvasElement>) {
    if (mode !== 'photo' || !photo) return
    dragRef.current = { x: e.clientX, y: e.clientY }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  function onPointerMove(e: PointerEvent<HTMLCanvasElement>) {
    const d = dragRef.current
    if (!d || !photo) return
    const rect = e.currentTarget.getBoundingClientRect()
    const k = 4 / Math.min(rect.width, rect.height)
    updatePhoto({
      offX: clamp(photo.offX + (e.clientX - d.x) * k, -1.5, 1.5),
      offY: clamp(photo.offY + (e.clientY - d.y) * k, -1.5, 1.5),
    })
    dragRef.current = { x: e.clientX, y: e.clientY }
  }
  function onPointerUp() {
    dragRef.current = null
  }

  const baseName = `headbop-${mode === 'photo' ? 'photo' : settings.c}-${settings.bpm}bpm`

  async function exportGif() {
    setBusy('gif')
    setStatus('Creating GIF…')
    try {
      const sc = sceneRef.current!
      const scale = 480 / Math.max(size.w, size.h)
      const w = Math.round(size.w * scale)
      const h = Math.round(size.h * scale)
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!
      const { seconds } = loopBeats(sc.bpm >= 120 ? 2 : 1.5, sc.bpm)
      const n = Math.max(2, Math.round(seconds * 25))
      const frames = []
      for (let i = 0; i < n; i++) {
        renderFrame(ctx, sc, w, h, (i * seconds) / n, { preview: false })
        frames.push({ data: ctx.getImageData(0, 0, w, h).data })
      }
      const blob = await encodeGif(
        frames,
        {
          width: w,
          height: h,
          delayCs: Math.max(2, Math.round((seconds * 100) / n)),
          transparent: sc.bg === 'transparent',
        },
        (r) => setStatus(`Creating GIF… ${Math.round(r * 100)}%`),
      )
      download(blob, `${baseName}.gif`)
      setStatus(`GIF saved · ${n} frames · ${(blob.size / 1024).toFixed(0)} KB`)
    } catch {
      setStatus('Couldn’t export GIF. Try again or use another browser.')
    } finally {
      setBusy(null)
    }
  }

  async function exportWebm() {
    // 优先离线逐帧编码（webm-encode.ts）：帧数、帧间隔与时长固定，不受设备忙或切后台影响
    if (canEncodeOffline()) {
      setBusy('webm')
      try {
        const base = sceneRef.current!
        const sc: Scene =
          base.bg === 'transparent' ? { ...base, bg: 'solid', solid: SOLID_COLORS[5] } : base
        const { seconds, beats } = loopBeats(videoSec, sc.bpm)
        const FPS = 30
        const blob = await encodeWebmOffline({
          width: size.w,
          height: size.h,
          fps: FPS,
          frames: Math.round(seconds * FPS),
          draw: (ctx, i) => renderFrame(ctx, sc, size.w, size.h, i / FPS, { preview: false }),
          onProgress: (r) => setStatus(`Creating WebM… ${Math.round(r * 100)}%`),
        })
        if (blob) {
          download(blob, `${baseName}.webm`)
          setStatus(
            `WebM saved · ${beats} beats · ~${seconds.toFixed(1)}s${base.bg === 'transparent' ? ' (white background)' : ''}`,
          )
          return
        }
      } catch {
        setStatus('Couldn’t export WebM. Try downloading a GIF instead.')
        return
      } finally {
        setBusy(null)
      }
    }
    // 不支持 WebCodecs 的浏览器：退回实时录制
    const mime = pickVideoMime()
    const probe = document.createElement('canvas')
    if (!mime || typeof probe.captureStream !== 'function') {
      setStatus(
        'This browser can’t export WebM. Try Chrome, Edge, or Firefox—or download a GIF instead.',
      )
      return
    }
    setBusy('webm')
    try {
      const base = sceneRef.current!
      const sc: Scene =
        base.bg === 'transparent' ? { ...base, bg: 'solid', solid: SOLID_COLORS[5] } : base
      const { seconds, beats } = loopBeats(videoSec, sc.bpm)
      const canvas = document.createElement('canvas')
      canvas.width = size.w
      canvas.height = size.h
      const ctx = canvas.getContext('2d')!
      renderFrame(ctx, sc, size.w, size.h, 0, { preview: false })
      // 逐帧推帧：画面按帧号取时间，帧数固定，不依赖 requestAnimationFrame 的实际频率
      const FPS = 30
      const total = Math.round(seconds * FPS)
      const stream = canvas.captureStream(0)
      const track = stream.getVideoTracks()[0] as CanvasCaptureMediaStreamTrack | undefined
      if (!track || typeof track.requestFrame !== 'function') throw new Error('requestFrame')
      const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 6_000_000 })
      const chunks: Blob[] = []
      rec.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data)
      }
      const done = new Promise<void>((resolve) => {
        rec.onstop = () => resolve()
      })
      // 录制中切到后台会被浏览器限速，画面会断：立即中止
      let hidden = document.visibilityState === 'hidden'
      const onVis = () => {
        if (document.visibilityState === 'hidden') hidden = true
      }
      document.addEventListener('visibilitychange', onVis)
      setStatus(`Creating WebM (${beats} beats)…`)
      rec.start(250)
      const start = performance.now()
      let pushed = 0
      // 记录每次推帧时刻：相邻间隔过大说明录出的视频会卡顿
      let maxGap = 0
      let lastPush = start
      const push = () => {
        track.requestFrame()
        const t = performance.now()
        maxGap = Math.max(maxGap, t - lastPush)
        lastPush = t
      }
      try {
        for (let i = 0; i < total && !hidden; i++) {
          const due = start + (i * 1000) / FPS
          const wait = due - performance.now()
          if (wait > 1) await new Promise((r) => setTimeout(r, wait))
          renderFrame(ctx, sc, size.w, size.h, i / FPS, { preview: false })
          push()
          pushed++
        }
        // MediaRecorder 停止时会丢掉最后推入的一帧：到点后再推一帧（循环的首帧，与第 total 帧相同），
        // 让第 total - 1 帧完整保留一帧时长，然后再停
        if (!hidden) {
          const due = start + (total * 1000) / FPS
          const wait = due - performance.now()
          if (wait > 1) await new Promise((r) => setTimeout(r, wait))
          renderFrame(ctx, sc, size.w, size.h, total / FPS, { preview: false })
          push()
        }
        await new Promise((r) => setTimeout(r, 1000 / FPS))
      } finally {
        document.removeEventListener('visibilitychange', onVis)
        rec.stop()
        await done
        for (const t of stream.getTracks()) t.stop()
      }
      const elapsed = (performance.now() - start) / 1000
      if (hidden) {
        setStatus(
          'WebM export stopped because the tab was hidden. Keep this tab open and try again.',
        )
        return
      }
      // 实际耗时远超片长说明推帧严重落后，视频会卡顿变慢：不下载
      const blob = new Blob(chunks, { type: 'video/webm' })
      if (pushed < total || maxGap > 100 || elapsed > seconds * 1.5 || blob.size === 0) {
        setStatus('Couldn’t export WebM smoothly. Try again or download a GIF instead.')
        return
      }
      download(blob, `${baseName}.webm`)
      setStatus(
        `WebM saved · ${beats} beats · ~${seconds.toFixed(1)}s${base.bg === 'transparent' ? ' (white background)' : ''}`,
      )
    } catch {
      setStatus('Couldn’t export WebM. Try downloading a GIF instead.')
    } finally {
      setBusy(null)
    }
  }

  async function exportPng() {
    setBusy('png')
    try {
      const sc = sceneRef.current!
      const canvas = document.createElement('canvas')
      canvas.width = 1024
      canvas.height = 1024
      const ctx = canvas.getContext('2d')!
      renderFrame(ctx, sc, 1024, 1024, (phaseRef.current * 60) / sc.bpm, {
        preview: false,
        stickerOnly: true,
      })
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'))
      if (!blob) throw new Error('png')
      download(blob, `${baseName}-sticker.png`)
      setStatus('PNG sticker saved')
    } catch {
      setStatus('Couldn’t export PNG. Try again.')
    } finally {
      setBusy(null)
    }
  }

  async function copyLink() {
    const url = `${window.location.origin}${window.location.pathname}?${toQuery(settings)}`
    try {
      await navigator.clipboard.writeText(url)
      setStatus(mode === 'photo' ? 'Link copied (your photo isn’t included)' : 'Link copied')
    } catch {
      setStatus(`Copy this link: ${url}`)
    }
  }

  const stageWidth =
    settings.r === '9:16'
      ? 'max-w-52 sm:max-w-sm'
      : settings.r === '1:1'
        ? 'max-w-72 sm:max-w-xl'
        : 'max-w-full'

  return (
    <div ref={rootRef} className="grid w-full gap-4 lg:grid-cols-5" style={STUDIO_THEME}>
      {/* 手机：预览滚出屏幕时固定在顶部的缩小预览 */}
      <div
        aria-hidden="true"
        className={cn(
          'fixed inset-x-0 top-0 z-40 flex h-32 items-center justify-center gap-4 border-b-2 bg-background/95 p-2 backdrop-blur transition-transform duration-200 lg:hidden',
          showMini ? 'translate-y-0' : '-translate-y-full',
        )}
        style={{ borderColor: STAGE_FRAME.borderColor }}
      >
        <canvas
          ref={miniRef}
          className="h-full w-auto rounded-xl border-2"
          style={{ aspectRatio: `${size.w} / ${size.h}`, borderColor: STAGE_FRAME.borderColor }}
        />
        <span className="font-black text-title tabular-nums">
          {settings.bpm} <span className="font-normal text-caption text-muted-foreground">BPM</span>
        </span>
      </div>
      {/* 舞台：桌面上随右栏滚动保持可见 */}
      <div className="grid min-w-0 content-start gap-3 lg:sticky lg:top-4 lg:col-span-3 lg:self-start">
        <div ref={stageRef} className="rounded-3xl border-2 p-2 sm:p-3" style={STAGE_FRAME}>
          <div
            className={cn('relative mx-auto w-full overflow-hidden rounded-2xl', stageWidth)}
            style={{ aspectRatio: `${size.w} / ${size.h}` }}
          >
            <canvas
              ref={canvasRef}
              width={size.w}
              height={size.h}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              className={cn(
                'absolute inset-0 size-full touch-none',
                mode === 'photo' && photo && 'cursor-grab',
              )}
              aria-label="Headbop preview"
              role="img"
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-baseline gap-1">
            <span
              className={cn(
                'font-black text-heading-lg tabular-nums transition-transform duration-100',
                beatFlash ? 'scale-110' : 'scale-100',
              )}
            >
              {settings.bpm}
            </span>
            <span className="text-caption text-muted-foreground">BPM</span>
          </div>
          <Button type="button" variant="outline" onClick={tap}>
            Tap tempo
          </Button>
          <Button
            type="button"
            variant="primary"
            className="ml-auto font-bold"
            disabled={busy !== null}
            aria-busy={busy === 'gif'}
            onClick={exportGif}
          >
            Download GIF
          </Button>
        </div>
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 lg:mx-0 lg:px-0">
          {TEMPO_PRESETS.map((t) => (
            <Chip
              key={t.label}
              active={settings.bpm === t.bpm && (!t.style || settings.s === t.style)}
              onClick={() =>
                setSettings((s) => ({ ...s, bpm: t.bpm, ...(t.style && { s: t.style }) }))
              }
            >
              {t.label}
            </Chip>
          ))}
        </div>
      </div>

      {/* 控制面板 */}
      <div className="grid min-w-0 content-start gap-3 lg:col-span-2">
        <Group title="Character">
          <Tabs
            aria-label="Head source"
            idPrefix="hb-mode"
            selectedIndex={aiTab ? 2 : mode === 'character' ? 0 : 1}
            onSelect={(i) => {
              setAiTab(i === 2)
              if (i < 2) setMode(i === 0 ? 'character' : 'photo')
            }}
          >
            <TabsItem index={0} label="Built-in" />
            <TabsItem index={1} label="Your photo" />
            <TabsItem index={2} label="AI" />
          </Tabs>
          {aiTab ? (
            <AiPanel />
          ) : mode === 'character' ? (
            <div className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-1 sm:mx-0 sm:grid sm:grid-cols-5 sm:px-0">
              {CHARACTERS.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  aria-pressed={settings.c === ch.id}
                  aria-label={ch.name}
                  title={ch.name}
                  onClick={() => set('c', ch.id)}
                  className={cn(
                    'grid aspect-square size-16 shrink-0 place-items-center rounded-xl border-2 border-transparent bg-background p-1 transition-transform hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-(--focus-ring) sm:size-auto',
                    settings.c === ch.id && 'scale-105',
                  )}
                  style={settings.c === ch.id ? SELECTED_TILE : undefined}
                >
                  <CharacterFace id={ch.id} className="size-full" />
                </button>
              ))}
            </div>
          ) : (
            <div className="grid gap-3">
              <label className="grid cursor-pointer place-items-center rounded-xl border-2 border-dashed p-4 text-center text-body hover:bg-hover">
                <span className="font-semibold">{photo ? 'Change photo' : 'Choose a photo'}</span>
                <span className="text-caption text-muted-foreground">Stays on your device</span>
                <input type="file" accept="image/*" className="sr-only" onChange={onFile} />
              </label>
              {photo && (
                <>
                  <div className="flex flex-wrap gap-2">
                    <Chip
                      active={photo.shape === 'circle'}
                      onClick={() => updatePhoto({ shape: 'circle' })}
                    >
                      Circle
                    </Chip>
                    <Chip
                      active={photo.shape === 'oval'}
                      onClick={() => updatePhoto({ shape: 'oval' })}
                    >
                      Oval
                    </Chip>
                    <span className="self-center text-caption text-muted-foreground">
                      Drag preview to reposition
                    </span>
                  </div>
                  <Range
                    label="Zoom"
                    value={photo.zoom}
                    min={0.5}
                    max={3}
                    step={0.05}
                    onChange={(v) => updatePhoto({ zoom: v })}
                    display={`${photo.zoom.toFixed(2)}×`}
                  />
                  <Switch
                    checked={photo.outline}
                    onToggle={() => updatePhoto({ outline: !photo.outline })}
                    label="Sticker outline"
                  />
                  <Switch
                    checked={photo.body}
                    onToggle={() => updatePhoto({ body: !photo.body })}
                    label="Cartoon body"
                  />
                </>
              )}
            </div>
          )}
        </Group>

        <Group title="Motion">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {STYLES.map((st) => (
              <Chip key={st.id} active={settings.s === st.id} onClick={() => set('s', st.id)}>
                {st.name}
              </Chip>
            ))}
          </div>
          <Range
            label="Tempo"
            value={settings.bpm}
            min={BPM_MIN}
            max={BPM_MAX}
            step={1}
            onChange={(v) => set('bpm', v)}
            display={`${settings.bpm} BPM`}
          />
          <Range
            label="Intensity"
            value={settings.amp}
            min={0.2}
            max={2}
            step={0.05}
            onChange={(v) => set('amp', v)}
            display={`${Math.round(settings.amp * 100)}%`}
          />
        </Group>

        <Group title="Look">
          <Tabs
            aria-label="Aspect ratio"
            idPrefix="hb-ratio"
            selectedIndex={RATIOS.findIndex((r) => r.id === settings.r)}
            onSelect={(i) => set('r', RATIOS[i]!.id)}
          >
            {RATIOS.map((r, i) => (
              <TabsItem key={r.id} index={i} label={r.id} />
            ))}
          </Tabs>
          <div className="flex flex-wrap gap-2">
            {BACKGROUNDS.map((b) => (
              <Chip key={b.id} active={settings.bg === b.id} onClick={() => set('bg', b.id)}>
                {b.name}
              </Chip>
            ))}
          </div>
          {settings.bg === 'solid' && (
            <div className="flex flex-wrap gap-2">
              {SOLID_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={SOLID_COLOR_NAMES[SOLID_COLORS.indexOf(c)]}
                  aria-pressed={settings.bc === c}
                  onClick={() => set('bc', c)}
                  className={cn(
                    'size-9 rounded-full border-2 pointer-coarse:size-11',
                    settings.bc === c ? 'border-foreground' : 'border-border',
                  )}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          )}
          <div className="grid gap-2 sm:grid-cols-2">
            <Input
              aria-label="Top caption"
              placeholder="Top text"
              maxLength={40}
              value={settings.top}
              onChange={(e) => set('top', e.target.value)}
            />
            <Input
              aria-label="Bottom caption"
              placeholder="Bottom text"
              maxLength={40}
              value={settings.bot}
              onChange={(e) => set('bot', e.target.value)}
            />
          </div>
          <Switch
            checked={settings.fx}
            onToggle={() => set('fx', !settings.fx)}
            label="Beat sparkles"
          />
        </Group>

        <Group title="Export">
          <div className="grid grid-cols-2 gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={busy !== null}
              aria-busy={busy === 'gif'}
              onClick={exportGif}
            >
              Download GIF
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={busy !== null}
              aria-busy={busy === 'png'}
              onClick={exportPng}
            >
              PNG sticker
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {VIDEO_SECONDS.map((sec) => (
              <Chip
                key={sec}
                active={videoSec === sec}
                onClick={() => setVideoSec(sec)}
                label={`${sec} seconds`}
              >
                {sec}s
              </Chip>
            ))}
            <Button
              type="button"
              variant="secondary"
              className="grow"
              disabled={busy !== null}
              aria-busy={busy === 'webm'}
              onClick={exportWebm}
            >
              Download WebM
            </Button>
          </div>
          <Button type="button" variant="outline" onClick={copyLink}>
            Copy share link
          </Button>
          <p aria-live="polite" className="min-h-5 break-all text-caption text-muted-foreground">
            {status}
          </p>
        </Group>
      </div>
    </div>
  )
}

/** 「AI」页签：两种 AI 功能的入口，生成在需要登录的 /create 页完成。
 *  打开页签时才查一次登录状态与余额（动态导入，首页首屏不带这段请求代码）；AI 未开放时只显示暂不可用。 */
function AiPanel() {
  if (!AI_OPEN)
    return (
      <div className="grid gap-2">
        {(Object.keys(AI_MODES) as AiMode[]).map((key) => (
          <AiCard key={key} mode={key} />
        ))}
        <p className="text-caption text-muted-foreground" role="status">
          AI modes are coming soon. The 2D maker is free to use now.
        </p>
      </div>
    )
  return <AiPanelOpen />
}

function AiCard({ mode, href }: { mode: AiMode; href?: string }) {
  const body = (
    <>
      <span className="flex items-center justify-between gap-2">
        <span className="font-semibold">{AI_MODES[mode].name}</span>
        <span className="whitespace-nowrap text-caption text-muted-foreground">
          {AI_MODES[mode].credits} credits
        </span>
      </span>
      <span className="text-caption text-muted-foreground">{AI_MODES[mode].line}</span>
    </>
  )
  return href ? (
    <a
      href={href}
      className="grid gap-1 rounded-xl border bg-background p-3 hover:bg-hover focus-visible:outline-2 focus-visible:outline-(--focus-ring)"
    >
      {body}
    </a>
  ) : (
    <div className="grid gap-1 rounded-xl border bg-background p-3">{body}</div>
  )
}

function AiPanelOpen() {
  const [account, setAccount] = useState<{ credits: number } | null | undefined>(undefined)
  const [pending, setPending] = useState(false)
  useEffect(() => {
    let alive = true
    import('./ai/create.functions.ts')
      .then(({ getHeadbopCreate }) => getHeadbopCreate({ data: {} }))
      .then((page) => alive && setAccount({ credits: page.credits }))
      .catch(() => alive && setAccount(null))
    return () => {
      alive = false
    }
  }, [])

  async function signIn() {
    setPending(true)
    try {
      const res = await fetch('/api/auth/sign-in/social', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: 'google',
          callbackURL: '/create',
          errorCallbackURL: '/login',
        }),
      })
      const body = (await res.json()) as { url?: string }
      if (body.url) {
        window.location.assign(body.url)
        return
      }
    } catch {}
    window.location.assign('/login?redirect=%2Fcreate')
  }

  const pricing = (
    <a href="/pricing" className="underline underline-offset-2">
      Pricing
    </a>
  )
  return (
    <div className="grid gap-2">
      {(Object.keys(AI_MODES) as AiMode[]).map((key) => (
        <AiCard key={key} mode={key} href={`/create?mode=${key}`} />
      ))}
      {account === null ? (
        <div className="grid gap-1">
          <Button
            variant="outline"
            disabled={pending}
            aria-busy={pending}
            onClick={() => void signIn()}
          >
            Continue with Google
          </Button>
          <span className="text-caption text-muted-foreground">
            New accounts get 10 free credits. {pricing}
          </span>
        </div>
      ) : account ? (
        <p className="text-caption text-muted-foreground">
          {creditsText(account.credits)} left · {pricing}
        </p>
      ) : null}
    </div>
  )
}
