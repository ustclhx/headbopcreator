// 角色绘制的公共部分：画笔接口、姿态、坐标常量与常用笔画。
// 坐标单位：颈部为原点，y 向下；头部局部坐标以头中心为原点，头中心在颈部上方 HEAD_OFFSET。
// 插画用色是常量，不属于页面主题。
//
// 角色只经 Pen 画图：Canvas 2D 上下文天然满足它，svg-pen.ts 的录制器也实现它，
// 这样同一份绘制代码既能逐帧画动画，也能在服务端输出静态 SVG 缩略图。
// 约定：一条路径从 beginPath 到 fill/stroke/clip 之间不改变换（录制器按 beginPath 时的变换输出）。

export interface Pen {
  fillStyle: string | CanvasGradient | CanvasPattern
  strokeStyle: string | CanvasGradient | CanvasPattern
  lineWidth: number
  lineCap: CanvasLineCap
  lineJoin: CanvasLineJoin
  globalAlpha: number
  save(): void
  restore(): void
  translate(x: number, y: number): void
  rotate(a: number): void
  scale(x: number, y: number): void
  beginPath(): void
  closePath(): void
  moveTo(x: number, y: number): void
  lineTo(x: number, y: number): void
  quadraticCurveTo(cpx: number, cpy: number, x: number, y: number): void
  bezierCurveTo(c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number): void
  arc(x: number, y: number, r: number, a0: number, a1: number, ccw?: boolean): void
  ellipse(
    x: number,
    y: number,
    rx: number,
    ry: number,
    rot: number,
    a0: number,
    a1: number,
    ccw?: boolean,
  ): void
  rect(x: number, y: number, w: number, h: number): void
  roundRect(x: number, y: number, w: number, h: number, r: number): void
  fill(): void
  stroke(): void
  clip(): void
  fillRect(x: number, y: number, w: number, h: number): void
}

export interface Pose {
  /** 头绕颈部的旋转（弧度） */
  tilt: number
  /** 头相对颈部的位移 */
  headX: number
  headY: number
  /** 头的缩放（压扁/拉长） */
  headSX: number
  headSY: number
  /** 整体（身体）上下位移与倾斜 */
  bodyY: number
  bodyTilt: number
  /** 整体压扁拉长，以脚底为锚点 */
  sx: number
  sy: number
  /** 0 睁眼，1 闭眼 */
  blink: number
  /** 手臂摆动 */
  arm: number
  /** 拍相位（拍数）：小动作（蒸汽、火苗、线条抖动）按它取值，周期整除 2 拍 */
  beat: number
}

export const REST_POSE: Pose = {
  tilt: 0,
  headX: 0,
  headY: 0,
  headSX: 1,
  headSY: 1,
  bodyY: 0,
  bodyTilt: 0,
  sx: 1,
  sy: 1,
  blink: 0,
  arm: 0,
  beat: 0,
}

export const INK = '#2a1f3d'
export const LINE = 6
export const BLUSH = 'rgba(255,120,140,0.55)'
export const HEAD_OFFSET = 92
/** 脚底相对颈部的 y */
export const FEET_Y = 150
export const TAU = Math.PI * 2

export type CategoryId = 'animals' | 'pixel' | 'doodle' | 'cyber' | 'food' | 'pop'

export interface CharacterDef<Id extends string = string> {
  id: Id
  name: string
  category: CategoryId
  /** 缩略图与界面强调用的主色 */
  color: string
  /** view 为 'face' 时画选角色按钮的小头像，可省掉太小看不清的装饰 */
  drawHead: (ctx: Pen, pose: Pose, view?: 'face') => void
  drawBody: (ctx: Pen, pose: Pose) => void
  /** 头像缩略图的视框（头部局部坐标，正方形）；默认见 FACE_BOX */
  faceBox?: readonly [number, number, number]
}

export const FACE_BOX = [-125, -140, 250] as const

export function frac(x: number) {
  return x - Math.floor(x)
}

/** 2 拍一循环的正弦：k 为 2 拍内的周期数（整数，保证首尾无缝） */
export function wave(beat: number, k = 1, phase = 0) {
  return Math.sin(Math.PI * beat * k + phase)
}

/** 确定性伪随机 */
export function rand(seed: number) {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453
  return x - Math.floor(x)
}

export function fillStroke(ctx: Pen, fill: string, lw = LINE, ink = INK) {
  ctx.fillStyle = fill
  ctx.fill()
  ctx.lineWidth = lw
  ctx.strokeStyle = ink
  ctx.stroke()
}

export function strokeOnly(ctx: Pen, lw = LINE, ink = INK) {
  ctx.lineWidth = lw
  ctx.strokeStyle = ink
  ctx.stroke()
}

export function fillOnly(ctx: Pen, fill: string) {
  ctx.fillStyle = fill
  ctx.fill()
}

export function ellipse(ctx: Pen, x: number, y: number, rx: number, ry: number, rot = 0) {
  ctx.beginPath()
  ctx.ellipse(x, y, rx, ry, rot, 0, TAU)
}

export function roundRect(ctx: Pen, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
}

export function poly(ctx: Pen, pts: readonly (readonly [number, number])[]) {
  ctx.beginPath()
  pts.forEach(([x, y], i) => {
    if (i === 0) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  })
  ctx.closePath()
}

export function line(ctx: Pen, x0: number, y0: number, x1: number, y1: number, lw = LINE) {
  ctx.beginPath()
  ctx.moveTo(x0, y0)
  ctx.lineTo(x1, y1)
  strokeOnly(ctx, lw)
}

export function eye(ctx: Pen, x: number, y: number, r: number, blink: number) {
  if (blink > 0.5) {
    ctx.beginPath()
    ctx.arc(x, y - r * 0.2, r * 0.9, Math.PI * 0.15, Math.PI * 0.85)
    strokeOnly(ctx, LINE * 0.8)
    return
  }
  ellipse(ctx, x, y, r * 0.85, r)
  fillOnly(ctx, INK)
  ellipse(ctx, x + r * 0.3, y - r * 0.35, r * 0.32, r * 0.32)
  fillOnly(ctx, '#ffffff')
}

export function eyes(ctx: Pen, dx: number, y: number, r: number, blink: number) {
  eye(ctx, -dx, y, r, blink)
  eye(ctx, dx, y, r, blink)
}

export function blush(ctx: Pen, dx: number, y: number, r = 11) {
  ellipse(ctx, -dx, y, r * 1.3, r * 0.8)
  fillOnly(ctx, BLUSH)
  ellipse(ctx, dx, y, r * 1.3, r * 0.8)
  fillOnly(ctx, BLUSH)
}

export function smile(ctx: Pen, y: number, w: number, lw = LINE * 0.8) {
  ctx.beginPath()
  ctx.arc(0, y - w * 0.6, w, Math.PI * 0.2, Math.PI * 0.8)
  strokeOnly(ctx, lw)
}

export function catMouth(ctx: Pen, y: number, w: number) {
  ctx.beginPath()
  ctx.arc(-w / 2, y, w / 2, 0, Math.PI)
  ctx.moveTo(w, y)
  ctx.arc(w / 2, y, w / 2, 0, Math.PI)
  strokeOnly(ctx, LINE * 0.75)
}

/** 墨镜：两片圆角镜片加横梁，镜片上一道反光 */
export function shades(ctx: Pen, y: number, dx: number, w: number, h: number, lens = INK) {
  ctx.beginPath()
  ctx.moveTo(-dx + w / 2, y - h * 0.3)
  ctx.lineTo(dx - w / 2, y - h * 0.3)
  strokeOnly(ctx, 6)
  for (const s of [-1, 1]) {
    roundRect(ctx, s * dx - w / 2, y - h / 2, w, h, h * 0.35)
    fillStroke(ctx, lens, 5)
    ctx.beginPath()
    ctx.moveTo(s * dx - w * 0.3, y - h * 0.15)
    ctx.lineTo(s * dx - w * 0.05, y - h * 0.32)
    strokeOnly(ctx, 4, 'rgba(255,255,255,0.75)')
  }
}

/** 通用身体：圆润的躯干、两只小手和小脚 */
export function softBody(ctx: Pen, pose: Pose, fill: string, belly?: string, lw = LINE) {
  ellipse(ctx, -32, FEET_Y - 8, 24, 13)
  fillStroke(ctx, fill, lw)
  ellipse(ctx, 32, FEET_Y - 8, 24, 13)
  fillStroke(ctx, fill, lw)
  // 躯干顶端藏在头后面，头转动时颈部不露缝
  ctx.beginPath()
  ctx.moveTo(-40, -30)
  ctx.bezierCurveTo(-66, 20, -76, 110, -58, 136)
  ctx.quadraticCurveTo(0, 156, 58, 136)
  ctx.bezierCurveTo(76, 110, 66, 20, 40, -30)
  ctx.closePath()
  fillStroke(ctx, fill, lw)
  if (belly) {
    ellipse(ctx, 0, 92, 36, 38)
    fillOnly(ctx, belly)
  }
  for (const side of [-1, 1] as const) {
    ctx.save()
    ctx.translate(side * 58, 44)
    ctx.rotate(side * (0.55 + pose.arm))
    ellipse(ctx, 0, 22, 14, 28)
    fillStroke(ctx, fill, lw)
    ctx.restore()
  }
}

/** 橡皮管四肢：细墨线手脚、白手套与小球鞋，给食物、物件类角色用 */
export function hoseLimbs(ctx: Pen, pose: Pose, shoe: string, torsoTop = 10) {
  const swing = pose.arm
  for (const s of [-1, 1] as const) {
    // 腿
    ctx.beginPath()
    ctx.moveTo(s * 18, torsoTop - 10)
    ctx.quadraticCurveTo(s * 28, 80, s * 24, FEET_Y - 14)
    strokeOnly(ctx, 9)
    roundRect(ctx, s * 24 - (s > 0 ? 6 : 30), FEET_Y - 22, 36, 20, 10)
    fillStroke(ctx, shoe, 5)
    // 手臂：从身体两侧伸出，随拍摆动
    ctx.save()
    ctx.translate(s * 30, torsoTop)
    ctx.rotate(-s * (0.5 + swing))
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.quadraticCurveTo(s * 22, 30, s * 10, 62)
    strokeOnly(ctx, 9)
    ellipse(ctx, s * 10, 68, 14, 13)
    fillStroke(ctx, '#ffffff', 5)
    ctx.restore()
  }
}

/** 像素块：按字符栅格画方块，字符到颜色的映射由调用方给出，空格与 . 透明 */
export function pixels(
  ctx: Pen,
  rows: readonly string[],
  size: number,
  palette: Readonly<Record<string, string>>,
  ox?: number,
  oy?: number,
) {
  const w = Math.max(...rows.map((r) => r.length))
  const x0 = ox ?? (-w * size) / 2
  const y0 = oy ?? (-rows.length * size) / 2
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      const c = palette[row[i]!]
      if (!c) continue
      ctx.fillStyle = c
      // 每块多画 0.5 单位，避免抗锯齿留下的细缝
      ctx.fillRect(x0 + i * size, y0 + j * size, size + 0.5, size + 0.5)
    }
  })
}

/** 手绘抖动线：线条每半拍换一次抖动，2 拍一循环（经典"线条沸腾"效果） */
export function boilSeed(beat: number) {
  return ((Math.floor(beat * 2) % 4) + 4) % 4
}

/** 抖动的闭合圆/椭圆 */
export function wobblyEllipse(
  ctx: Pen,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  seed: number,
  amt = 4,
) {
  const n = 18
  ctx.beginPath()
  const pts: [number, number][] = []
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU
    const j = (rand(seed * 53 + i) - 0.5) * 2 * amt
    pts.push([cx + Math.cos(a) * (rx + j), cy + Math.sin(a) * (ry + j)])
  }
  // 用中点二次曲线连成平滑闭合曲线
  const mid = (a: [number, number], b: [number, number]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
  const m0 = mid(pts[n - 1]!, pts[0]!)
  ctx.moveTo(m0[0]!, m0[1]!)
  for (let i = 0; i < n; i++) {
    const p = pts[i]!
    const m = mid(p, pts[(i + 1) % n]!)
    ctx.quadraticCurveTo(p[0], p[1], m[0]!, m[1]!)
  }
  ctx.closePath()
}

/** 抖动的折线（不闭合），手绘笔触 */
export function wobblyLine(
  ctx: Pen,
  pts: readonly (readonly [number, number])[],
  seed: number,
  amt = 3,
) {
  ctx.beginPath()
  pts.forEach(([x, y], i) => {
    const jx = (rand(seed * 31 + i * 3) - 0.5) * 2 * amt
    const jy = (rand(seed * 31 + i * 3 + 1) - 0.5) * 2 * amt
    if (i === 0) ctx.moveTo(x + jx, y + jy)
    else ctx.lineTo(x + jx, y + jy)
  })
}

/** 霓虹描边：先画半透明粗线当光晕，再画细亮线 */
export function neonStroke(ctx: Pen, color: string, lw = 5) {
  ctx.globalAlpha = 0.3
  strokeOnly(ctx, lw * 3, color)
  ctx.globalAlpha = 1
  strokeOnly(ctx, lw, color)
}
