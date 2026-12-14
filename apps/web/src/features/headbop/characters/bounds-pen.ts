// 量出一次绘制覆盖的范围：跟踪变换，把路径点、曲线控制点和弧线采样点并入外框，描边再外扩半个线宽。
// 控制点包住曲线，所以结果只会偏大不会偏小；用来给角色定缩放和位置，保证不出画布。
import type { Pen } from './pen.ts'

type Matrix = [number, number, number, number, number, number]

export interface Box {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

export function emptyBox(): Box {
  return { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }
}

export function unionBox(a: Box, b: Box): Box {
  return {
    minX: Math.min(a.minX, b.minX),
    minY: Math.min(a.minY, b.minY),
    maxX: Math.max(a.maxX, b.maxX),
    maxY: Math.max(a.maxY, b.maxY),
  }
}

interface State {
  m: Matrix
  lineWidth: number
}

export class BoundsPen implements Pen {
  fillStyle: string | CanvasGradient | CanvasPattern = '#000000'
  strokeStyle: string | CanvasGradient | CanvasPattern = '#000000'
  lineCap: CanvasLineCap = 'butt'
  lineJoin: CanvasLineJoin = 'miter'
  globalAlpha = 1
  readonly box: Box = emptyBox()
  private st: State = { m: [1, 0, 0, 1, 0, 0], lineWidth: 1 }
  private stack: State[] = []
  /** 当前路径已变换到画布坐标的点 */
  private pts: number[] = []
  private pathM: Matrix = [1, 0, 0, 1, 0, 0]

  get lineWidth() {
    return this.st.lineWidth
  }
  set lineWidth(v: number) {
    this.st.lineWidth = v
  }
  save() {
    this.stack.push({ m: [...this.st.m], lineWidth: this.st.lineWidth })
  }
  restore() {
    const prev = this.stack.pop()
    if (prev) this.st = prev
  }
  translate(x: number, y: number) {
    const m = this.st.m
    m[4] += m[0] * x + m[2] * y
    m[5] += m[1] * x + m[3] * y
  }
  scale(x: number, y: number) {
    const m = this.st.m
    m[0] *= x
    m[1] *= x
    m[2] *= y
    m[3] *= y
  }
  rotate(t: number) {
    const [a, b, c, d] = this.st.m
    const cs = Math.cos(t)
    const sn = Math.sin(t)
    this.st.m[0] = a * cs + c * sn
    this.st.m[1] = b * cs + d * sn
    this.st.m[2] = c * cs - a * sn
    this.st.m[3] = d * cs - b * sn
  }

  private add(x: number, y: number, m: Matrix = this.pathM) {
    this.pts.push(m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5])
  }
  beginPath() {
    this.pts = []
    this.pathM = [...this.st.m]
  }
  closePath() {}
  moveTo(x: number, y: number) {
    this.add(x, y)
  }
  lineTo(x: number, y: number) {
    this.moveTo(x, y)
  }
  quadraticCurveTo(cx: number, cy: number, x: number, y: number) {
    this.add(cx, cy)
    this.moveTo(x, y)
  }
  bezierCurveTo(c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number) {
    this.add(c1x, c1y)
    this.add(c2x, c2y)
    this.moveTo(x, y)
  }
  arc(x: number, y: number, r: number, a0: number, a1: number, ccw = false) {
    this.ellipse(x, y, r, r, 0, a0, a1, ccw)
  }
  ellipse(
    x: number,
    y: number,
    rx: number,
    ry: number,
    rot: number,
    a0: number,
    a1: number,
    ccw = false,
  ) {
    const TAU = Math.PI * 2
    const sweep = ccw
      ? a0 - a1 >= TAU
        ? -TAU
        : -((((a0 - a1) % TAU) + TAU) % TAU)
      : a1 - a0 >= TAU
        ? TAU
        : (((a1 - a0) % TAU) + TAU) % TAU
    const cr = Math.cos(rot)
    const sr = Math.sin(rot)
    // 按 3° 一步采样；弦的外扩误差不到半径的 0.2%，下面整体再放 1% 余量
    const n = Math.max(2, Math.ceil(Math.abs(sweep) / (Math.PI / 60)))
    for (let i = 0; i <= n; i++) {
      const t = a0 + (sweep * i) / n
      const px = rx * Math.cos(t) * 1.01
      const py = ry * Math.sin(t) * 1.01
      this.moveTo(x + px * cr - py * sr, y + px * sr + py * cr)
    }
  }
  rect(x: number, y: number, w: number, h: number) {
    this.add(x, y)
    this.add(x + w, y)
    this.add(x + w, y + h)
    this.moveTo(x, y + h)
  }
  roundRect(x: number, y: number, w: number, h: number, _r: number) {
    this.rect(x, y, w, h)
  }
  private merge(pad: number) {
    const p = this.pts
    for (let i = 0; i < p.length; i += 2) {
      const x = p[i] as number
      const y = p[i + 1] as number
      this.box.minX = Math.min(this.box.minX, x - pad)
      this.box.maxX = Math.max(this.box.maxX, x + pad)
      this.box.minY = Math.min(this.box.minY, y - pad)
      this.box.maxY = Math.max(this.box.maxY, y + pad)
    }
  }
  fill() {
    this.merge(0)
  }
  stroke() {
    // 半个线宽乘以变换里较大的那个缩放；线帽和尖角再给一点余量
    const m = this.pathM
    const k = Math.max(Math.hypot(m[0], m[1]), Math.hypot(m[2], m[3]))
    this.merge(this.st.lineWidth * k * 0.75)
  }
  clip() {}
  fillRect(x: number, y: number, w: number, h: number) {
    const keep = this.pts
    const m = this.st.m
    this.pts = []
    this.add(x, y, m)
    this.add(x + w, y, m)
    this.add(x + w, y + h, m)
    this.add(x, y + h, m)
    this.merge(0)
    this.pts = keep
  }
}
