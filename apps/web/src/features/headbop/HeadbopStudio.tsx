// Headbop 工作台：Canvas 预览 + 控制面板 + 导出（GIF / WebM / PNG / 分享链接）。
// SSR 安全：首渲染只读路由里的查询串，不碰 window/document；Canvas 在 effect 里启动。
import { Button, cn, Input, Switch, Tabs, TabsItem } from '@headbopcreator/ui'
import { ScriptOnce, useLocation } from '@tanstack/react-router'
import {
  type ChangeEvent,
  type ComponentType,
  lazy,
  type PointerEvent,
  Suspense,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { m } from '../../paraglide/messages.js'
import { templateConfig } from '../../server/template-config.ts'
import { trackPvuvEvent } from '../analytics/track.ts'
import { usePageLocale } from '../i18n/page-locale.ts'
import { ShareEarn } from '../referral/share-earn.tsx'
import { AI_MODES, AI_OPEN, AI_PHOTO_KEY, type AiMode, creditsText } from './ai/models.ts'
import { SELECTED_TILE, STAGE_FRAME, STUDIO_THEME } from './art-colors.ts'
import { EXPORT_FPS, exportAudioSeconds, exportFrames, studioGif } from './audio/export-length.ts'
import { SoundPanel } from './audio/SoundPanel.tsx'
import { useSound } from './audio/use-sound.ts'
import {
  type Container,
  canEncodeAudioTrack,
  canEncodeMp4Video,
  canEncodeOffline,
  exportVideo,
} from './audio/video-export.ts'
import {
  CATEGORIES,
  type CategoryId,
  type CharacterId,
  charactersIn,
  getCharacter,
  type PhotoHead,
  resolveCharacterId,
} from './characters/index.ts'
import { Chip, Group, Range } from './controls.tsx'
import {
  BACKGROUNDS,
  type BackgroundId,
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
import { ExportGate } from './export-gate.ts'
import { startGoogleSignIn } from './google-sign-in.ts'
import { PostExportCard } from './PostExportCard.tsx'
import { CharacterFace } from './PresetThumb.tsx'
import {
  BPM_MAX,
  BPM_MIN,
  clamp,
  DEFAULTS,
  GIF_SIZES,
  gifDimensions,
  isOwnQueryWrite,
  PRESET_PENDING_ATTR,
  parseSettings,
  parseStartMode,
  presetPendingScript,
  type Settings,
  toQuery,
} from './settings.ts'

const TEMPO_PRESETS: { label: string; bpm: number; style?: StyleId }[] = [
  { label: 'Chill', bpm: 95 },
  { label: 'Pop', bpm: 120 },
  { label: 'Phonk', bpm: 135 },
  { label: 'Hyper', bpm: 160 },
  { label: 'Double-Beat', bpm: 128, style: 'double' },
]

/** 视频导出的拍数；时长 = 拍数 × 60 / BPM */
const EXPORT_BEATS = [8, 16, 24] as const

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

// 通知条、应用内预览与交付逻辑含动效库：第一次导出时才加载
const loadFeedback = () => import('./ExportFeedback.tsx')
// 分包加载失败时通知层不显示，交付由 deliver 退回直接下载，页面不报错
const ExportFeedback = lazy(
  (): Promise<{ default: ComponentType<{ gate: ExportGate<ExportFormat>; exported: boolean }> }> =>
    loadFeedback().catch(() => ({ default: () => null })),
)

type ExportFormat = 'gif' | Container | 'png'

const FORMAT_LABEL: Record<ExportFormat, string> = {
  gif: 'GIF',
  png: 'PNG',
  webm: 'WebM',
  mp4: 'MP4',
}

/** 一次导出产出的文件；details 接在导出区状态与下载通知后面 */
interface Produced {
  blob: Blob
  name: string
  withAudio: boolean
  details: string
}

function pickVideoMime() {
  if (typeof MediaRecorder === 'undefined') return null
  for (const t of ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']) {
    if (MediaRecorder.isTypeSupported(t)) return t
  }
  return null
}

export default function HeadbopStudio() {
  const locale = usePageLocale()
  const searchStr = useLocation({ select: (l) => l.searchStr })
  // 首轮渲染用默认值，与预渲染的 HTML 一致；挂载后再读查询串（避免水合不一致）。
  // 地址带工作台参数时，受预设影响的控件在应用参数之前由首帧标记隐藏（presetPendingScript）
  const [settings, setSettings] = useState<Settings>(DEFAULTS)
  const [applied, setApplied] = useState(false)
  const [mode, setMode] = useState<'character' | 'photo'>('character')
  // 品类标签：没手动切换时跟随当前角色所在品类
  const [pickedCategory, setPickedCategory] = useState<CategoryId | null>(null)
  const category = pickedCategory ?? getCharacter(settings.c).category
  const [photo, setPhoto] = useState<PhotoState | null>(null)
  const [aiTab, setAiTab] = useState(false)
  const [exportBeats, setExportBeats] = useState<(typeof EXPORT_BEATS)[number]>(8)
  const [canMp4, setCanMp4] = useState(false)
  // 首轮按能写音轨处理，挂载后探测；不支持时导出区改说明为无声
  const [canAudio, setCanAudio] = useState(true)
  const [busy, setBusy] = useState<null | ExportFormat>(null)
  const [status, showStatus] = useState('')
  // 失败时要把同一句话也弹到点击位置附近，记下最近一句
  const statusRef = useRef('')
  const statusEl = useRef<HTMLParagraphElement>(null)
  const setStatus = (text: string) => {
    statusRef.current = text
    showStatus(text)
  }
  // 本次页面免费导出成功过（文件已下载）；关闭提示卡后不再出现
  const [exported, setExported] = useState(false)
  const [bridgeDismissed, setBridgeDismissed] = useState(false)
  const [doneTitle, setDoneTitle] = useState<string>()
  const [beatFlash, setBeatFlash] = useState(false)
  // 第一次导出时挂载通知条与预览层
  const [feedbackOn, setFeedbackOn] = useState(false)
  const gateRef = useRef(new ExportGate<ExportFormat>())
  const detailsRef = useRef(new WeakMap<File, string>())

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
  // 最近一次写回地址栏、还没被路由回报的参数
  const writtenQuery = useRef<string | null>(null)
  const videoExportRef = useRef<HTMLDivElement>(null)

  const set = <K extends keyof Settings>(key: K, value: Settings[K]) =>
    setSettings((s) => ({ ...s, [key]: value }))

  // 挂载后应用查询串；之后站内跳转（如点预设）改变查询串时重新读取。
  // 本页自己写回的参数会被路由回报一次，跳过它，否则载入的照片会被切回内置角色。
  // 用 layout effect：站内跳转进来时在绘制前就换成参数档，不先画一帧默认档
  useLayoutEffect(() => {
    if (searchStr === lastSearch.current) return
    const first = lastSearch.current === null
    lastSearch.current = searchStr
    if (!first && isOwnQueryWrite(searchStr, writtenQuery.current)) {
      writtenQuery.current = null
      return
    }
    setSettings(parseSettings(searchStr))
    setPickedCategory(null)
    // 带 mode=photo 进入时直接切到照片模式（如 /photo-headbop-maker 的主按钮），其余站内跳转回到内置角色
    if (parseStartMode(searchStr) === 'photo') {
      setMode('photo')
      setAiTab(false)
    } else if (!first) setMode('character')
    setApplied(true)
  }, [searchStr])

  // 参数已应用的这次提交里、绘制之前移除首帧标记，控件第一次可见时就是参数档
  useLayoutEffect(() => {
    if (applied) document.documentElement.removeAttribute(PRESET_PENDING_ATTR)
  }, [applied])

  // 参数写回地址栏（不产生历史记录）；查询串应用之前不回写
  useEffect(() => {
    if (!applied) return
    const qs = toQuery(settings)
    const id = setTimeout(() => {
      const url = `${window.location.pathname}?${qs}${window.location.hash}`
      writtenQuery.current = qs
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

  const sound = useSound({
    bpm: settings.bpm,
    beats: exportBeats,
    onTempo: (bpm, style) =>
      setSettings((s) => ({
        ...s,
        bpm: Math.round(clamp(bpm, BPM_MIN, BPM_MAX)),
        ...(style && { s: style }),
      })),
  })
  const soundRef = useRef(sound)
  soundRef.current = sound

  // 画面、时长或声音变了，之前导出的文件不再对应当前设置：再点就重新导出
  // biome-ignore lint/correctness/useExhaustiveDependencies: 这些值只作为失效信号
  useEffect(() => {
    gateRef.current.invalidate()
  }, [
    settings,
    mode,
    photo,
    exportBeats,
    sound.choice,
    sound.file,
    sound.startSec,
    sound.offsetMs,
    sound.volume,
  ])

  useEffect(() => {
    void canEncodeAudioTrack().then(setCanAudio)
  }, [])

  // MP4 只在浏览器能编 H.264 时提供
  useEffect(() => {
    let alive = true
    void canEncodeMp4Video(size.w, size.h).then((ok) => {
      if (alive) setCanMp4(ok)
    })
    return () => {
      alive = false
    }
  }, [size.w, size.h])

  // 预览循环：拍相位累加，改 BPM 时相位连续；有声音在播时直接用音频时钟的相位，画面与声音同拍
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
        const heard = soundRef.current.phase()
        if (heard !== null) phaseRef.current = heard
        else phaseRef.current += (dt * sc.bpm) / 60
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

  /**
   * pvuv 的 studio_export：文件已经下载才发，每次导出一次。audio 记写进文件的声音：
   * GIF、PNG 与没录进声音的视频都是 none，上传的音乐是 upload，内置节拍是 builtin。
   */
  function reportExport(format: ExportFormat, withAudio: boolean) {
    setExported(true)
    trackPvuvEvent('studio_export', {
      format,
      source: mode === 'photo' && photo ? 'photo' : 'character',
      audio:
        !withAudio || sound.choice === 'mute'
          ? 'none'
          : sound.choice === 'file'
            ? 'upload'
            : 'builtin',
    })
  }

  /**
   * 交付文件：手机能分享走分享面板，iOS 应用内浏览器给预览，其余照常下载（ExportFeedback 懒加载）。
   * 分包加载失败时退回原来的直接下载；交付之后才调 report（统计 studio_export）。
   */
  function deliver(format: ExportFormat, file: File, report?: () => void) {
    const label = FORMAT_LABEL[format]
    const details = detailsRef.current.get(file)
    // 状态行与导出后提示卡按实际交付路线说（已开始下载、已打开分享、已打开预览）
    const note = (text: string, title?: string) => {
      setStatus(text)
      setDoneTitle(title)
    }
    loadFeedback().then(
      ({ deliverExport }) => {
        void deliverExport({ file, format: label, details, locale, note })
        report?.()
      },
      () => {
        const url = URL.createObjectURL(file)
        const a = document.createElement('a')
        a.href = url
        a.download = file.name
        a.click()
        setTimeout(() => URL.revokeObjectURL(url), 4000)
        note(`${m.headbop_export_downloaded({ format: label }, { locale })} · ${details}`)
        report?.()
      },
    )
  }

  /**
   * 所有导出入口的公共流程：同步上锁防连点；刚导出过同一格式就再交一次那份文件；
   * 真正产出文件才统计一次 studio_export。
   */
  async function runExport(format: ExportFormat, produce: () => Promise<Produced | null>) {
    const gate = gateRef.current
    const decision = gate.begin(format, Date.now())
    if (decision.kind === 'busy') return
    setFeedbackOn(true)
    if (decision.kind === 'repeat') {
      deliver(format, decision.file)
      return
    }
    setBusy(format)
    // 新一轮导出开始：收起上一次的结果卡，本次交付后再按路线显示（失败就只留失败提示）
    setDoneTitle('')
    let out: Produced | null = null
    try {
      out = await produce()
    } finally {
      gate.end()
      setBusy(null)
    }
    if (!out) return fail()
    const file = new File([out.blob], out.name, { type: out.blob.type })
    detailsRef.current.set(file, out.details)
    // 导出途中改了设置：不交付、不统计这份旧文件，请用户按新设置再导出
    if (!gate.succeed(format, file, Date.now())) {
      setStatus(m.headbop_export_stale({}, { locale }))
      return fail()
    }
    const { withAudio } = out
    deliver(format, file, () => reportExport(format, withAudio))
  }

  /** 失败或作废：状态行那句话同时弹到屏幕上；通知层也加载不了时把状态行滚到眼前 */
  function fail() {
    loadFeedback().then(
      ({ notifyFailure }) => notifyFailure(statusRef.current),
      () => statusEl.current?.scrollIntoView({ block: 'center' }),
    )
  }

  const exportGif = () => runExport('gif', produceGif)

  async function produceGif(): Promise<Produced | null> {
    setStatus('Creating GIF…')
    try {
      const sc = sceneRef.current!
      // 按所选长边直接绘制矢量画面，不缩放位图：边缘清晰，透明 GIF 也不会混进黑边
      const { w, h } = gifDimensions(size, settings.gif)
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!
      // 缩到表情尺寸时照片按高质量缩小；默认尺寸不改，导出与以前逐字节一致
      if (settings.gif !== DEFAULTS.gif) ctx.imageSmoothingQuality = 'high'
      const { seconds, frames: n, delayCs } = studioGif(sc.bpm)
      const frames = []
      for (let i = 0; i < n; i++) {
        renderFrame(ctx, sc, w, h, (i * seconds) / n, { preview: false })
        frames.push({ data: ctx.getImageData(0, 0, w, h).data })
      }
      // GIF 编码器只在导出时加载，首页首屏不带
      const { encodeGif } = await import('./gif.ts')
      const blob = await encodeGif(
        frames,
        {
          width: w,
          height: h,
          delayCs,
          transparent: sc.bg === 'transparent',
        },
        (r) => setStatus(`Creating GIF… ${Math.round(r * 100)}%`),
      )
      const details = `${w} × ${h} px · ${n} frames · ${(blob.size / 1024).toFixed(0)} KB${sound.choice === 'mute' ? '' : ' · no sound'}`
      return {
        blob,
        name: `${baseName}.gif`,
        withAudio: false,
        details,
      }
    } catch {
      setStatus('Couldn’t export GIF. Try again or use another browser.')
      return null
    }
  }

  /** 「Export video」：滚到视频导出的拍数与格式，并把焦点放到当前拍数上 */
  function showVideoExport() {
    const el = videoExportRef.current
    if (!el) return
    el.scrollIntoView({ behavior: 'smooth', block: 'center' })
    el.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')?.focus({
      preventScroll: true,
    })
  }

  const exportClip = (container: Container) => runExport(container, () => produceClip(container))

  async function produceClip(container: Container): Promise<Produced | null> {
    const label = container === 'mp4' ? 'MP4' : 'WebM'
    const base = sceneRef.current!
    // 视频没有透明通道：透明背景换成白底
    const sc: Scene =
      base.bg === 'transparent' ? { ...base, bg: 'solid', solid: SOLID_COLORS[5] } : base
    const beats = exportBeats
    const FPS = EXPORT_FPS
    // 视频按帧取整；音轨取理论拍长与视频长的较短者（与波形选段共用 export-length.ts）
    const { frames, seconds } = exportFrames(beats, sc.bpm)
    const audioSeconds = exportAudioSeconds(beats, sc.bpm)
    const whiteNote = base.bg === 'transparent' ? ' (white background)' : ''
    // 优先离线逐帧编码：帧数、帧间隔与时长固定，不受设备忙或切后台影响；声音一起写进去
    if (canEncodeOffline()) {
      try {
        setStatus(`Creating ${label}…`)
        const audio = await sound.renderForExport(audioSeconds)
        const result = await exportVideo({
          container,
          width: size.w,
          height: size.h,
          fps: FPS,
          frames,
          audio,
          draw: (ctx, i) =>
            renderFrame(ctx, sc, size.w, size.h, sound.exportTime(i / FPS), { preview: false }),
          onProgress: (r) => setStatus(`Creating ${label}… ${Math.round(r * 100)}%`),
        })
        if (result) {
          const silent =
            audio && !result.withAudio ? ' · no sound (this browser can’t export audio)' : ''
          const details = `${beats} beats · ${seconds.toFixed(1)}s${whiteNote}${silent}`
          return {
            blob: result.blob,
            name: `${baseName}.${container}`,
            withAudio: Boolean(audio && result.withAudio),
            details,
          }
        }
      } catch {
        setStatus(
          container === 'mp4'
            ? 'Couldn’t export MP4. Try WebM or GIF instead.'
            : 'Couldn’t export WebM. Try GIF instead.',
        )
        return null
      }
    }
    if (container === 'mp4') {
      setStatus('This browser can’t export MP4. Try WebM or GIF instead.')
      return null
    }
    // 不支持 WebCodecs 的浏览器：退回实时录制（无声）
    const mime = pickVideoMime()
    const probe = document.createElement('canvas')
    if (!mime || typeof probe.captureStream !== 'function') {
      setStatus(
        'This browser can’t export WebM. Try Chrome, Edge, or Firefox—or download a GIF instead.',
      )
      return null
    }
    try {
      const canvas = document.createElement('canvas')
      canvas.width = size.w
      canvas.height = size.h
      const ctx = canvas.getContext('2d')!
      renderFrame(ctx, sc, size.w, size.h, 0, { preview: false })
      // 逐帧推帧：画面按帧号取时间，帧数固定，不依赖 requestAnimationFrame 的实际频率
      const total = frames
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
        return null
      }
      // 实际耗时远超片长说明推帧严重落后，视频会卡顿变慢：不下载
      const blob = new Blob(chunks, { type: 'video/webm' })
      if (pushed < total || maxGap > 100 || elapsed > seconds * 1.5 || blob.size === 0) {
        setStatus('Couldn’t export WebM smoothly. Try again or download a GIF instead.')
        return null
      }
      const silent = sound.choice === 'mute' ? '' : ' · no sound (this browser can’t export audio)'
      const details = `${beats} beats · ${seconds.toFixed(1)}s${whiteNote}${silent}`
      return {
        blob,
        name: `${baseName}.webm`,
        withAudio: false,
        details,
      }
    } catch {
      setStatus('Couldn’t export WebM. Try GIF instead.')
      return null
    }
  }

  const exportPng = () => runExport('png', producePng)

  async function producePng(): Promise<Produced | null> {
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
      return {
        blob,
        name: `${baseName}-sticker.png`,
        withAudio: false,
        details: '1024 × 1024 px',
      }
    } catch {
      setStatus(m.headbop_export_png_failed({}, { locale }))
      return null
    }
  }

  /** 分享链接：当前设置写进查询串（邀请码由 ShareEarn 加上） */
  function shareLink() {
    return `${window.location.origin}${window.location.pathname}?${toQuery(settings)}`
  }

  /** 照片与声音都不进链接，复制时提示一下 */
  function copiedMessage() {
    const left = [
      mode === 'photo' && photo && 'your photo',
      sound.choice !== 'mute' && 'sound',
    ].filter(Boolean)
    return left.length
      ? `Link copied (${left.join(' and ')} ${left.length > 1 ? 'aren’t' : 'isn’t'} included)`
      : 'Link copied'
  }

  const stageWidth =
    settings.r === '9:16'
      ? 'max-w-52 sm:max-w-sm'
      : settings.r === '1:1'
        ? 'max-w-72 sm:max-w-xl'
        : 'max-w-full'

  return (
    <div ref={rootRef} className="grid w-full gap-4 lg:grid-cols-5" style={STUDIO_THEME}>
      {/* 仅服务端输出、执行后自删：首帧前给带工作台参数的地址打标记，水合时不留节点 */}
      <ScriptOnce>{presetPendingScript()}</ScriptOnce>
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
          <div className="flex items-baseline gap-1 preset-pending:invisible">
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
          {sound.choice === 'mute' ? (
            <Button
              type="button"
              variant="primary"
              className="ml-auto font-bold"
              data-testid="studio-export-gif-top"
              disabled={busy !== null}
              loading={busy === 'gif'}
              onClick={exportGif}
            >
              Download GIF
            </Button>
          ) : (
            // 有声音时主按钮带到视频导出（拍数与格式），GIF 没有声音
            <Button
              type="button"
              variant="primary"
              className="ml-auto font-bold"
              disabled={busy !== null}
              onClick={showVideoExport}
            >
              Export video
            </Button>
          )}
        </div>
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 preset-pending:invisible lg:mx-0 lg:px-0">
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
        <Group title="Character" preset>
          <Tabs
            aria-label="Head source"
            idPrefix="hb-mode"
            selectedIndex={aiTab ? 2 : mode === 'character' ? 0 : 1}
            onSelect={(i) => {
              if (i === 2 && !aiTab) trackPvuvEvent('ai_tab_click')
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
            <>
              <fieldset aria-label="Character style" className="grid grid-cols-3 gap-2">
                {CATEGORIES.map((c) => (
                  <Chip
                    key={c.id}
                    active={c.id === category}
                    onClick={() => setPickedCategory(c.id)}
                    label={c.name}
                  >
                    {c.short}
                  </Chip>
                ))}
              </fieldset>
              <div className="-mx-3 flex gap-2 overflow-x-auto px-3 py-1 sm:mx-0 sm:grid sm:grid-cols-4 sm:overflow-visible sm:px-0">
                {charactersIn(category).map((ch) => (
                  <button
                    key={ch.id}
                    type="button"
                    aria-pressed={settings.c === ch.id}
                    aria-label={ch.name}
                    title={ch.name}
                    onClick={() => set('c', ch.id)}
                    className={cn(
                      'grid aspect-square size-16 shrink-0 place-items-center rounded-xl bg-background p-1 transition-transform hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-(--focus-ring) sm:size-auto',
                    )}
                    style={settings.c === ch.id ? SELECTED_TILE : undefined}
                  >
                    <CharacterFace id={ch.id} className="size-full" />
                  </button>
                ))}
              </div>
            </>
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

        <Group title="Motion" preset>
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

        <Group title="Sound">
          <SoundPanel sound={sound} />
        </Group>

        <Group title="Look" preset>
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
              data-testid="studio-export-gif"
              disabled={busy !== null}
              loading={busy === 'gif'}
              onClick={exportGif}
            >
              Download GIF
            </Button>
            <Button
              type="button"
              variant="secondary"
              data-testid="studio-export-png"
              disabled={busy !== null}
              loading={busy === 'png'}
              onClick={exportPng}
            >
              PNG sticker
            </Button>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span id="hb-gif-size" className="text-body">
              GIF size
            </span>
            <fieldset aria-labelledby="hb-gif-size" className="flex gap-2 preset-pending:invisible">
              {GIF_SIZES.map((n) => (
                <Chip key={n} active={settings.gif === n} onClick={() => set('gif', n)}>
                  {n} px
                </Chip>
              ))}
            </fieldset>
          </div>
          <div ref={videoExportRef} className="grid scroll-mt-36 gap-2">
            <div className="flex items-center justify-between gap-2 text-body">
              <span>Video length</span>
              <span className="font-semibold tabular-nums preset-pending:invisible">
                {((exportBeats * 60) / settings.bpm).toFixed(1)}s
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {EXPORT_BEATS.map((n) => (
                <Chip key={n} active={exportBeats === n} onClick={() => setExportBeats(n)}>
                  {n} beats
                </Chip>
              ))}
            </div>
          </div>
          <div className={cn('grid gap-2', canMp4 && 'grid-cols-2')}>
            <Button
              type="button"
              variant="secondary"
              disabled={busy !== null}
              loading={busy === 'webm'}
              onClick={() => exportClip('webm')}
            >
              Download WebM
            </Button>
            {canMp4 && (
              <Button
                type="button"
                variant="secondary"
                disabled={busy !== null}
                loading={busy === 'mp4'}
                onClick={() => exportClip('mp4')}
              >
                Download MP4
              </Button>
            )}
          </div>
          {sound.choice !== 'mute' && (
            <p className="text-caption text-muted-foreground">
              {canAudio
                ? `GIFs are silent. Download ${canMp4 ? 'WebM or MP4' : 'WebM'} to keep the sound.`
                : 'This browser can’t add sound to videos, so videos and GIFs download without sound. Try a recent Chrome or Edge for sound.'}
            </p>
          )}
          <p
            ref={statusEl}
            aria-live="polite"
            className="flex min-h-5 flex-wrap gap-x-1 text-caption text-muted-foreground"
          >
            {/* 状态与参数分组：窄屏状态独占一行；尺寸、帧数、大小各自不断开，分隔点跟在前一组后面 */}
            {status.split(' · ').map((part, i, all) => (
              <span key={part} className={i ? 'whitespace-nowrap' : 'basis-full sm:basis-auto'}>
                {part}
                {i < all.length - 1 && ' ·'}
              </span>
            ))}
          </p>
          {exported && !bridgeDismissed && (
            // 隐藏而不卸载：卡片不重新查身份
            <div hidden={doneTitle === ''}>
              <PostExportCard
                aiOpen={AI_OPEN}
                title={doneTitle}
                onDismiss={() => setBridgeDismissed(true)}
              />
            </div>
          )}
          <ShareEarn
            text="I made a headbop animation with Headbop Creator"
            link={shareLink}
            copiedMessage={copiedMessage}
          />
          {/* 放在分享按钮之后：里面的选填问题晚一步出来，不会把正要点的按钮往下推 */}
          {feedbackOn && (
            <Suspense fallback={null}>
              <ExportFeedback gate={gateRef.current} exported={exported} />
            </Suspense>
          )}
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
    await startGoogleSignIn('/create')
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
            New accounts get {templateConfig.billing.signupBonusCredits} free credits. {pricing}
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
