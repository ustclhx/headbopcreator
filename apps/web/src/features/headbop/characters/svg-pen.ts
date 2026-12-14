// 把 Pen 上的绘制录成静态 SVG 节点：角色缩略图与 Canvas 动画共用同一份绘制代码，服务端可直接渲染。
// 只实现 pen.ts 里 Pen 接口的那部分 Canvas 语义；一条路径按 beginPath 时的变换输出。
import type { Pen } from './pen.ts'

type Matrix = [number, number, number, number, number, number]

interface PaintStyle {
  transform: string
  opacity: number
}

export type SvgNode =
  | ({
      kind: 'path'
      d: string
      fill?: string
      stroke?: string
      strokeWidth?: number
      cap?: CanvasLineCap
      join?: CanvasLineJoin
    } & PaintStyle)
  | ({ kind: 'rect'; x: number; y: number; w: number; h: number; fill: string } & PaintStyle)
  | { kind: 'clip'; clip: number; children: SvgNode[] }

export interface SvgDrawing {
  nodes: SvgNode[]
  clips: { id: number; d: string; transform: string }[]
}

interface State {
  m: Matrix
  fillStyle: string
  strokeStyle: string
  lineWidth: number
  lineCap: CanvasLineCap
  lineJoin: CanvasLineJoin
  globalAlpha: number
  /** 本层 save 之后 clip 打开的分组数 */
  clips: number
}

const n = (v: number) => {
  const r = Math.round(v * 100) / 100
  return Object.is(r, -0) ? '0' : String(r)
}

class SvgPen implements Pen {
  private st: State = {
    m: [1, 0, 0, 1, 0, 0],
    fillStyle: '#000000',
    strokeStyle: '#000000',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    globalAlpha: 1,
    clips: 0,
  }
  private stack: State[] = []
  private d = ''
  private pathM: Matrix = [1, 0, 0, 1, 0, 0]
  private hasPoint = false
  readonly root: SvgNode[] = []
  private out: SvgNode[][] = [this.root]
  readonly clipDefs: SvgDrawing['clips'] = []

  get fillStyle() {
    return this.st.fillStyle
  }
  set fillStyle(v: string | CanvasGradient | CanvasPattern) {
    this.st.fillStyle = String(v)
  }
  get strokeStyle() {
    return this.st.strokeStyle
  }
  set strokeStyle(v: string | CanvasGradient | CanvasPattern) {
    this.st.strokeStyle = String(v)
  }
  get lineWidth() {
    return this.st.lineWidth
  }
  set lineWidth(v: number) {
    this.st.lineWidth = v
  }
  get lineCap() {
    return this.st.lineCap
  }
  set lineCap(v: CanvasLineCap) {
    this.st.lineCap = v
  }
  get lineJoin() {
    return this.st.lineJoin
  }
  set lineJoin(v: CanvasLineJoin) {
    this.st.lineJoin = v
  }
  get globalAlpha() {
    return this.st.globalAlpha
  }
  set globalAlpha(v: number) {
    this.st.globalAlpha = v
  }

  save() {
    this.stack.push({ ...this.st, m: [...this.st.m] })
    // 新的一层从 0 个分组算起，restore 时只关闭本层打开的分组
    this.st.clips = 0
  }
  restore() {
    for (let i = 0; i < this.st.clips; i++) this.out.pop()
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

  beginPath() {
    this.d = ''
    this.hasPoint = false
    this.pathM = [...this.st.m]
  }
  closePath() {
    this.d += 'Z'
  }
  moveTo(x: number, y: number) {
    this.d += `M${n(x)} ${n(y)}`
    this.hasPoint = true
  }
  lineTo(x: number, y: number) {
    this.d += `${this.hasPoint ? 'L' : 'M'}${n(x)} ${n(y)}`
    this.hasPoint = true
  }
  quadraticCurveTo(cx: number, cy: number, x: number, y: number) {
    if (!this.hasPoint) this.moveTo(cx, cy)
    this.d += `Q${n(cx)} ${n(cy)} ${n(x)} ${n(y)}`
  }
  bezierCurveTo(c1x: number, c1y: number, c2x: number, c2y: number, x: number, y: number) {
    if (!this.hasPoint) this.moveTo(c1x, c1y)
    this.d += `C${n(c1x)} ${n(c1y)} ${n(c2x)} ${n(c2y)} ${n(x)} ${n(y)}`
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
    let sweep: number
    if (!ccw) {
      sweep = a1 - a0 >= TAU ? TAU : (((a1 - a0) % TAU) + TAU) % TAU
    } else {
      sweep = a0 - a1 >= TAU ? -TAU : -((((a0 - a1) % TAU) + TAU) % TAU)
    }
    const cr = Math.cos(rot)
    const sr = Math.sin(rot)
    const at = (t: number) => {
      const px = rx * Math.cos(t)
      const py = ry * Math.sin(t)
      return [x + px * cr - py * sr, y + px * sr + py * cr] as const
    }
    const [sx, sy] = at(a0)
    this.lineTo(sx, sy)
    // 分段输出，每段不超过 90°，避免大弧标志的歧义
    const segs = Math.max(1, Math.ceil(Math.abs(sweep) / (Math.PI / 2)))
    const deg = (rot * 180) / Math.PI
    for (let i = 1; i <= segs; i++) {
      const [ex, ey] = at(a0 + (sweep * i) / segs)
      this.d += `A${n(rx)} ${n(ry)} ${n(deg)} 0 ${sweep > 0 ? 1 : 0} ${n(ex)} ${n(ey)}`
    }
  }
  rect(x: number, y: number, w: number, h: number) {
    this.d += `M${n(x)} ${n(y)}h${n(w)}v${n(h)}h${n(-w)}Z`
    this.hasPoint = true
  }
  roundRect(x: number, y: number, w: number, h: number, r: number) {
    const k = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2)
    const a = `A${n(k)} ${n(k)} 0 0 1`
    this.d +=
      `M${n(x + k)} ${n(y)}H${n(x + w - k)}${a} ${n(x + w)} ${n(y + k)}V${n(y + h - k)}` +
      `${a} ${n(x + w - k)} ${n(y + h)}H${n(x + k)}${a} ${n(x)} ${n(y + h - k)}V${n(y + k)}` +
      `${a} ${n(x + k)} ${n(y)}Z`
    this.hasPoint = true
  }

  private paint(): PaintStyle {
    return { transform: `matrix(${this.pathM.map(n).join(' ')})`, opacity: this.st.globalAlpha }
  }
  private emit(node: SvgNode) {
    this.out[this.out.length - 1]!.push(node)
  }
  fill() {
    if (!this.d) return
    this.emit({ kind: 'path', d: this.d, fill: this.st.fillStyle, ...this.paint() })
  }
  stroke() {
    if (!this.d) return
    this.emit({
      kind: 'path',
      d: this.d,
      stroke: this.st.strokeStyle,
      strokeWidth: this.st.lineWidth,
      cap: this.st.lineCap,
      join: this.st.lineJoin,
      ...this.paint(),
    })
  }
  clip() {
    const id = this.clipDefs.length
    this.clipDefs.push({ id, d: this.d, transform: this.paint().transform })
    const group: SvgNode = { kind: 'clip', clip: id, children: [] }
    this.emit(group)
    this.out.push(group.children)
    this.st.clips++
  }
  fillRect(x: number, y: number, w: number, h: number) {
    this.emit({
      kind: 'rect',
      x,
      y,
      w,
      h,
      fill: this.st.fillStyle,
      transform: `matrix(${this.st.m.map(n).join(' ')})`,
      opacity: this.st.globalAlpha,
    })
  }
}

export function recordSvg(draw: (pen: Pen) => void): SvgDrawing {
  const pen = new SvgPen()
  draw(pen)
  return { nodes: pen.root, clips: pen.clipDefs }
}
