// 渲染引擎：律动姿态、背景、粒子、字幕，全部是拍相位 p = t * bpm / 60 的函数。
// 所有周期都能整除 2 拍，所以任何偶数拍的片段首尾无缝。
import { BoundsPen, type Box, emptyBox, unionBox } from './characters/bounds-pen.ts'
import {
  type CharacterId,
  drawCharacter,
  drawFigureOutline,
  FEET_Y,
  HEAD_OFFSET,
  type PhotoHead,
  type Pose,
  REST_POSE,
} from './characters/index.ts'

export type StyleId = 'classic' | 'snappy' | 'groove' | 'bounce' | 'squash' | 'double'
export type BackgroundId = 'transparent' | 'solid' | 'radial' | 'grid' | 'gradient' | 'green'
export type RatioId = '1:1' | '9:16' | '16:9'

export const STYLES: { id: StyleId; name: string }[] = [
  { id: 'classic', name: 'Side-Tilt' },
  { id: 'snappy', name: 'Beat Nod' },
  { id: 'groove', name: 'Groove Sway' },
  { id: 'bounce', name: 'Bounce' },
  { id: 'squash', name: 'Squash & Stretch' },
  { id: 'double', name: 'Double-Beat' },
]

export const BACKGROUNDS: { id: BackgroundId; name: string }[] = [
  { id: 'transparent', name: 'Transparent' },
  { id: 'solid', name: 'Solid' },
  { id: 'radial', name: 'Retro' },
  { id: 'grid', name: 'Neon' },
  { id: 'gradient', name: 'Gradient' },
  { id: 'green', name: 'Green screen' },
]

/** 绿幕：标准抠像绿，剪辑软件里一键抠掉 */
export const GREEN_SCREEN = '#00b140'

export const SOLID_COLORS = [
  '#ffd84d',
  '#ff8fb1',
  '#7fd8ff',
  '#9be36b',
  '#b79cff',
  '#ffffff',
] as const

/** 纯色背景的可读名称（屏幕阅读器），顺序与 SOLID_COLORS 一致 */
export const SOLID_COLOR_NAMES = [
  'Yellow',
  'Pink',
  'Sky blue',
  'Green',
  'Lavender',
  'White',
] as const

export const RATIOS: { id: RatioId; w: number; h: number }[] = [
  { id: '1:1', w: 720, h: 720 },
  { id: '9:16', w: 540, h: 960 },
  { id: '16:9', w: 960, h: 540 },
]

export function ratioSize(r: RatioId) {
  return RATIOS.find((x) => x.id === r) ?? RATIOS[0]!
}

export interface Scene {
  character: CharacterId
  photo: PhotoHead | null
  style: StyleId
  bpm: number
  amp: number
  bg: BackgroundId
  solid: string
  top: string
  bot: string
  fx: boolean
}

const TAU = Math.PI * 2

function frac(x: number) {
  return x - Math.floor(x)
}

/** 拍头后衰减的包络：拍上为 1，向下一拍降到 0 */
function hit(b: number, k = 4) {
  return (1 - b) ** k
}

function blinkAt(p: number) {
  // 每 2 拍眨一次眼
  const q = frac(p / 2) * 2
  return q > 1.78 && q < 1.92 ? 1 : 0
}

export function poseAt(style: StyleId, p: number, amp: number): Pose {
  const a = amp
  const b = frac(p)
  const pose: Pose = { ...REST_POSE, blink: blinkAt(p), beat: p }
  switch (style) {
    case 'classic': {
      // 一拍左一拍右，拍点处到达最大角度，拍间平滑过渡
      const s = Math.cos(Math.PI * p)
      const eased = Math.sign(s) * Math.abs(s) ** 0.6
      pose.tilt = 0.3 * a * eased
      pose.headY = -8 * a * Math.abs(Math.sin(Math.PI * p))
      pose.headX = 6 * a * eased
      pose.arm = 0.15 * a * eased
      break
    }
    case 'snappy': {
      const e = hit(b, 3)
      pose.headY = 22 * a * e
      pose.headSY = 1 - 0.1 * a * e
      pose.headSX = 1 + 0.05 * a * e
      pose.tilt = 0.08 * a * e * (Math.floor(p) % 2 === 0 ? 1 : -1)
      pose.bodyY = 4 * a * e
      pose.arm = 0.25 * a * e
      break
    }
    case 'groove': {
      const s = Math.sin(Math.PI * p)
      pose.headX = 18 * a * s
      pose.bodyTilt = 0.07 * a * s
      pose.tilt = 0.22 * a * Math.sin(Math.PI * p - 0.7)
      pose.headY = 8 * a * Math.abs(Math.cos(Math.PI * p))
      pose.arm = 0.3 * a * Math.sin(Math.PI * p - 0.4)
      break
    }
    case 'bounce': {
      const up = Math.abs(Math.sin(Math.PI * p))
      pose.bodyY = -34 * a * up
      const land = hit(b, 6)
      pose.sy = 1 - 0.12 * a * land
      pose.sx = 1 + 0.1 * a * land
      pose.tilt = 0.06 * a * Math.sin(TAU * p)
      pose.arm = 0.5 * a * up
      pose.blink = Math.max(pose.blink, frac(p / 2) > 0.45 && frac(p / 2) < 0.52 ? 1 : 0)
      break
    }
    case 'squash': {
      const c = Math.cos(TAU * p)
      pose.sy = 1 - 0.14 * a * c
      pose.sx = 1 + 0.12 * a * c
      pose.headSY = 1 + 0.08 * a * c
      pose.headSX = 1 - 0.06 * a * c
      pose.headY = 10 * a * c
      pose.arm = 0.3 * a * -c
      break
    }
    case 'double': {
      const e = hit(frac(p * 2), 3)
      const side = Math.cos(Math.PI * p)
      pose.headY = 16 * a * e
      pose.tilt = 0.2 * a * side
      pose.headX = 8 * a * side
      pose.headSY = 1 - 0.06 * a * e
      pose.bodyY = 3 * a * e
      pose.arm = 0.4 * a * e
      break
    }
  }
  return pose
}

function drawChecker(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const s = Math.round(Math.min(w, h) / 24)
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, w, h)
  ctx.fillStyle = '#e6e6ee'
  for (let y = 0; y < h; y += s) {
    for (let x = (y / s) % 2 === 0 ? 0 : s; x < w; x += s * 2) ctx.fillRect(x, y, s, s)
  }
}

function drawBackground(
  ctx: CanvasRenderingContext2D,
  scene: Scene,
  w: number,
  h: number,
  p: number,
  preview: boolean,
) {
  switch (scene.bg) {
    case 'transparent':
      if (preview) drawChecker(ctx, w, h)
      return
    case 'solid':
      ctx.fillStyle = scene.solid
      ctx.fillRect(0, 0, w, h)
      return
    case 'green':
      ctx.fillStyle = GREEN_SCREEN
      ctx.fillRect(0, 0, w, h)
      return
    case 'radial': {
      const cx = w / 2
      const cy = h * 0.55
      ctx.fillStyle = '#ffb347'
      ctx.fillRect(0, 0, w, h)
      const rays = 16
      const step = TAU / rays
      // 每 2 拍转过一对光芒，首尾无缝
      const rot = frac(p / 2) * step * 2
      const R = Math.hypot(w, h)
      ctx.fillStyle = '#ffd56b'
      for (let i = 0; i < rays; i += 2) {
        const a0 = rot + i * step
        ctx.beginPath()
        ctx.moveTo(cx, cy)
        ctx.lineTo(cx + Math.cos(a0) * R, cy + Math.sin(a0) * R)
        ctx.lineTo(cx + Math.cos(a0 + step) * R, cy + Math.sin(a0 + step) * R)
        ctx.closePath()
        ctx.fill()
      }
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.min(w, h) * 0.45)
      g.addColorStop(0, 'rgba(255,255,255,0.55)')
      g.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, w, h)
      return
    }
    case 'grid': {
      const g = ctx.createLinearGradient(0, 0, 0, h)
      g.addColorStop(0, '#1a0b3d')
      g.addColorStop(0.6, '#3b0f6b')
      g.addColorStop(1, '#12042b')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, w, h)
      const horizon = h * 0.62
      // 落日
      const sr = Math.min(w, h) * 0.22
      const sg = ctx.createLinearGradient(0, horizon - sr, 0, horizon)
      sg.addColorStop(0, '#ffe156')
      sg.addColorStop(1, '#ff3fa4')
      ctx.save()
      ctx.beginPath()
      ctx.arc(w / 2, horizon, sr, Math.PI, 0)
      ctx.fillStyle = sg
      ctx.fill()
      ctx.restore()
      // 透视网格，每拍向前滚一格
      ctx.strokeStyle = '#ff4fd8'
      ctx.lineWidth = Math.max(1.5, w / 400)
      ctx.globalAlpha = 0.85
      ctx.beginPath()
      ctx.moveTo(0, horizon)
      ctx.lineTo(w, horizon)
      ctx.stroke()
      const off = frac(p)
      for (let i = 0; i < 10; i++) {
        const z = (i + 1 - off) / 10
        const y = horizon + (h - horizon) * z * z
        ctx.beginPath()
        ctx.moveTo(0, y)
        ctx.lineTo(w, y)
        ctx.stroke()
      }
      for (let i = -10; i <= 10; i++) {
        ctx.beginPath()
        ctx.moveTo(w / 2 + i * w * 0.03, horizon)
        ctx.lineTo(w / 2 + i * w * 0.18, h)
        ctx.stroke()
      }
      ctx.globalAlpha = 1
      return
    }
    case 'gradient': {
      const g = ctx.createLinearGradient(0, 0, w, h)
      g.addColorStop(0, '#ff9ad5')
      g.addColorStop(0.5, '#b79cff')
      g.addColorStop(1, '#7fd8ff')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, w, h)
      return
    }
  }
}

const FX_COLORS = ['#ff4f8b', '#ffd23f', '#3fd2ff', '#7cff6b', '#b46bff']

/** 确定性伪随机，粒子按拍号取种子，保证循环一致 */
function rand(seed: number) {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453
  return x - Math.floor(x)
}

function star(ctx: CanvasRenderingContext2D, r: number) {
  ctx.beginPath()
  for (let i = 0; i < 10; i++) {
    const rr = i % 2 === 0 ? r : r * 0.45
    const a = (i * Math.PI) / 5 - Math.PI / 2
    ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr)
  }
  ctx.closePath()
  ctx.fill()
}

function heart(ctx: CanvasRenderingContext2D, r: number) {
  ctx.beginPath()
  ctx.moveTo(0, r * 0.35)
  ctx.bezierCurveTo(-r * 1.2, -r * 0.4, -r * 0.4, -r * 1.2, 0, -r * 0.45)
  ctx.bezierCurveTo(r * 0.4, -r * 1.2, r * 1.2, -r * 0.4, 0, r * 0.35)
  ctx.fill()
}

function note(ctx: CanvasRenderingContext2D, r: number) {
  ctx.beginPath()
  ctx.ellipse(-r * 0.3, r * 0.5, r * 0.45, r * 0.34, -0.4, 0, TAU)
  ctx.fill()
  ctx.fillRect(r * 0.08, -r * 0.9, r * 0.18, r * 1.45)
  ctx.beginPath()
  ctx.moveTo(r * 0.26, -r * 0.9)
  ctx.quadraticCurveTo(r * 0.9, -r * 0.6, r * 0.7, -r * 0.1)
  ctx.quadraticCurveTo(r * 0.7, -r * 0.5, r * 0.26, -r * 0.55)
  ctx.fill()
}

function drawParticles(
  ctx: CanvasRenderingContext2D,
  p: number,
  cx: number,
  cy: number,
  unit: number,
) {
  const k0 = Math.floor(p)
  // 每个粒子活 2 拍；种子取拍号对 2 取模，2 拍一循环
  for (let k = k0 - 1; k <= k0; k++) {
    const age = p - k
    const seedBase = ((k % 2) + 2) % 2
    for (let i = 0; i < 8; i++) {
      const s = seedBase * 31 + i * 7
      const ang = rand(s) * TAU
      const sp = (140 + rand(s + 1) * 160) * unit
      const x = cx + Math.cos(ang) * sp * age * 0.6
      const y = cy + Math.sin(ang) * sp * age * 0.6 - age * age * 30 * unit
      const alpha = Math.max(0, 1 - age / 2)
      const r = (10 + rand(s + 2) * 12) * unit * (0.6 + 0.4 * hit(Math.min(age, 1), 2))
      ctx.save()
      ctx.globalAlpha = alpha
      ctx.translate(x, y)
      ctx.rotate(age * (rand(s + 3) - 0.5) * 4)
      ctx.fillStyle = FX_COLORS[(i + seedBase) % FX_COLORS.length]!
      const kind = Math.floor(rand(s + 4) * 3)
      if (kind === 0) star(ctx, r)
      else if (kind === 1) heart(ctx, r)
      else note(ctx, r)
      ctx.restore()
    }
  }
}

function drawCaption(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxW: number,
  size: number,
  pop: number,
) {
  if (!text) return
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(1 + 0.06 * pop, 1 + 0.06 * pop)
  let fs = size
  ctx.font = `900 ${fs}px "Arial Black", Impact, system-ui, sans-serif`
  const t = text.toUpperCase()
  const mw = ctx.measureText(t).width
  if (mw > maxW) {
    fs = Math.max(12, (fs * maxW) / mw)
    ctx.font = `900 ${fs}px "Arial Black", Impact, system-ui, sans-serif`
  }
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  ctx.lineWidth = fs * 0.22
  ctx.strokeStyle = '#1b1230'
  ctx.strokeText(t, 0, 0)
  ctx.fillStyle = '#ffffff'
  ctx.fillText(t, 0, 0)
  ctx.restore()
}

const boundsCache = new Map<string, Box>()
/** 每 2 拍采样的帧数：所有律动与小动作都以 2 拍为周期 */
const BOUND_SAMPLES = 96

/** 角色在当前律动与强度下、整个 2 拍循环里覆盖的范围（颈部为原点的角色单位），含描边与配饰 */
export function motionBounds(scene: Pick<Scene, 'character' | 'photo' | 'style' | 'amp'>): Box {
  const ph = scene.photo
  const who = ph ? `photo:${ph.shape}:${ph.outline}:${ph.body}` : scene.character
  const key = `${who}|${scene.style}|${scene.amp.toFixed(3)}`
  let box = boundsCache.get(key)
  if (!box) {
    box = emptyBox()
    for (let i = 0; i < BOUND_SAMPLES; i++) {
      const pen = new BoundsPen()
      const pose = poseAt(scene.style, (i * 2) / BOUND_SAMPLES, scene.amp)
      drawFigureOutline(pen, scene.character, pose, ph)
      box = unionBox(box, pen.box)
    }
    if (boundsCache.size > 500) boundsCache.clear()
    boundsCache.set(key, box)
  }
  return box
}

/** 字幕高度（含上下留白） */
export function captionSpace(w: number, h: number) {
  return Math.min(w, h) * 0.085 * 1.8
}

/**
 * 角色的缩放与位置：常规大小沿用原来的比例；整个运动范围放不下时整体缩小，
 * 颈部保持水平居中，运动范围在字幕之间的区域里垂直居中。一个循环内固定，预览与全部导出共用。
 */
export function figureLayout(
  scene: Pick<Scene, 'character' | 'photo' | 'style' | 'amp'>,
  w: number,
  h: number,
  hasTop: boolean,
  hasBot: boolean,
) {
  const cap = captionSpace(w, h)
  const topSpace = hasTop ? cap : 0
  const availH = h - topSpace - (hasBot ? cap : 0)
  const b = motionBounds(scene)
  const pad = Math.min(w, h) * 0.025
  const half = Math.max(-b.minX, b.maxX)
  const unit = Math.min(
    (w * 0.78) / 300,
    (availH * 0.82) / 400,
    (w / 2 - pad) / half,
    (availH - pad * 2) / (b.maxY - b.minY),
  )
  return { unit, cx: w / 2, neckY: topSpace + availH / 2 - ((b.minY + b.maxY) / 2) * unit }
}

export interface RenderOptions {
  /** 预览：画棋盘格与节拍脉冲环 */
  preview: boolean
  /** 只画角色（PNG 贴纸）：无背景、无字幕、无粒子 */
  stickerOnly?: boolean
}

/** 画一帧。w/h 为画布像素尺寸，t 为秒 */
export function renderFrame(
  ctx: CanvasRenderingContext2D,
  scene: Scene,
  w: number,
  h: number,
  t: number,
  opts: RenderOptions,
) {
  const p = (t * scene.bpm) / 60
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, w, h)
  if (!opts.stickerOnly) drawBackground(ctx, scene, w, h, p, opts.preview)

  const hasTop = !opts.stickerOnly && scene.top.trim() !== ''
  const hasBot = !opts.stickerOnly && scene.bot.trim() !== ''
  const capSize = Math.min(w, h) * 0.085
  const topSpace = hasTop ? captionSpace(w, h) : 0
  const botSpace = hasBot ? captionSpace(w, h) : 0
  const { unit, cx, neckY } = figureLayout(scene, w, h, hasTop, hasBot)

  if (opts.preview && !opts.stickerOnly) {
    // 节拍脉冲环
    const b = frac(p)
    const ringR = (130 + 90 * b) * unit
    ctx.save()
    ctx.globalAlpha = 0.5 * (1 - b)
    ctx.lineWidth = 10 * unit * (1 - b) + 2
    ctx.strokeStyle = scene.bg === 'grid' ? '#5ef0ff' : '#ffffff'
    ctx.beginPath()
    ctx.arc(cx, neckY - HEAD_OFFSET * unit * 0.6, ringR, 0, TAU)
    ctx.stroke()
    ctx.restore()
  }

  // 地面阴影（绿幕上不画，抠像会留下暗斑）
  if (
    !opts.stickerOnly &&
    scene.bg !== 'transparent' &&
    scene.bg !== 'green' &&
    (!scene.photo || scene.photo.body)
  ) {
    const pose0 = poseAt(scene.style, p, scene.amp)
    const lift = Math.max(0, -pose0.bodyY) / 40
    ctx.save()
    ctx.globalAlpha = 0.18 * (1 - lift * 0.5)
    ctx.fillStyle = '#1b1230'
    ctx.beginPath()
    ctx.ellipse(cx, neckY + FEET_Y * unit, 80 * unit * (1 - lift * 0.25), 14 * unit, 0, 0, TAU)
    ctx.fill()
    ctx.restore()
  }

  if (scene.fx && !opts.stickerOnly) drawParticles(ctx, p, cx, neckY - HEAD_OFFSET * unit, unit)

  ctx.save()
  ctx.translate(cx, neckY)
  ctx.scale(unit, unit)
  drawCharacter(ctx, scene.character, poseAt(scene.style, p, scene.amp), scene.photo)
  ctx.restore()

  const pop = hit(frac(p), 5)
  if (hasTop) drawCaption(ctx, scene.top, cx, topSpace * 0.55, w * 0.9, capSize, pop)
  if (hasBot) drawCaption(ctx, scene.bot, cx, h - botSpace * 0.55, w * 0.9, capSize, pop)
}

/** 把秒数取整到偶数拍（至少 2 拍），保证循环无缝 */
export function loopBeats(seconds: number, bpm: number) {
  const beats = Math.max(2, Math.round((seconds * bpm) / 60 / 2) * 2)
  return { beats, seconds: (beats * 60) / bpm }
}
