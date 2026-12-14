// Pop Shapes：几何形、撞色、粗描边加错位硬阴影；小动作是弹簧伸缩、霓虹闪电、火苗跳动。
import {
  type CharacterDef,
  ellipse,
  eyes,
  FEET_Y,
  fillOnly,
  fillStroke,
  frac,
  INK,
  neonStroke,
  type Pen,
  poly,
  roundRect,
  smile,
  strokeOnly,
  TAU,
  wave,
} from './pen.ts'

const LW = 7
const SHADOW = 9

/** 先画错位的深色硬阴影，再画本体 */
function popShape(ctx: Pen, shape: () => void, fill: string, lw = LW) {
  ctx.save()
  ctx.translate(SHADOW, SHADOW)
  shape()
  fillOnly(ctx, INK)
  ctx.restore()
  shape()
  fillStroke(ctx, fill, lw)
}

// —— 波普几何脸 ——
export const popFace: CharacterDef<'pop-face'> = {
  id: 'pop-face',
  name: 'Pop Art Face',
  category: 'pop',
  color: '#ff4f5e',
  drawHead(ctx, pose) {
    popShape(
      ctx,
      () => {
        ctx.save()
        ctx.rotate(0.08)
        ctx.beginPath()
        ctx.rect(-86, -86, 172, 172)
        ctx.restore()
      },
      '#ff4f5e',
    )
    // 半调网点
    ctx.save()
    ctx.rotate(0.08)
    for (let y = -70; y <= 70; y += 20) {
      for (let x = -70; x <= 70; x += 20) {
        if ((x + y) % 40 !== 0) continue
        ellipse(ctx, x, y, 4, 4)
        fillOnly(ctx, '#ff8a94')
      }
    }
    ctx.restore()
    // 一只圆眼、一只三角眼
    ellipse(ctx, -34, -20, 22, 22)
    fillStroke(ctx, '#ffffff', 6)
    ellipse(ctx, -30, -18, pose.blink > 0.5 ? 10 : 10, pose.blink > 0.5 ? 2 : 10)
    fillOnly(ctx, INK)
    poly(ctx, [
      [20, -6],
      [56, -6],
      [38, -40],
    ])
    fillStroke(ctx, '#ffd23f', 6)
    if (pose.blink <= 0.5) {
      ellipse(ctx, 38, -16, 6, 6)
      fillOnly(ctx, INK)
    }
    // 蓝色三角鼻
    poly(ctx, [
      [0, -4],
      [-14, 26],
      [14, 26],
    ])
    fillStroke(ctx, '#3a86ff', 6)
    // 半圆嘴，拍上张大
    const open = 10 + 14 * (1 - frac(pose.beat)) ** 2
    ctx.beginPath()
    ctx.moveTo(-34, 44)
    ctx.lineTo(34, 44)
    ctx.ellipse(0, 44, 34, open, 0, 0, Math.PI)
    ctx.closePath()
    fillStroke(ctx, INK, 6)
    // 斜插的一道黄色闪光条
    ctx.save()
    ctx.translate(70, -78)
    ctx.rotate(wave(pose.beat, 2) * 0.2)
    poly(ctx, [
      [-10, -20],
      [14, -20],
      [2, 0],
      [16, 0],
      [-10, 30],
      [-2, 6],
      [-14, 6],
    ])
    fillStroke(ctx, '#ffd23f', 5)
    ctx.restore()
  },
  drawBody(ctx, pose) {
    for (const s of [-1, 1]) {
      ctx.save()
      ctx.translate(s * 50, 20)
      ctx.rotate(-s * (0.5 + pose.arm))
      roundRect(ctx, -9, 0, 18, 60, 9)
      fillStroke(ctx, '#3a86ff', 6)
      popShape(
        ctx,
        () => {
          ctx.beginPath()
          ctx.rect(-16, 56, 32, 32)
        },
        '#ffd23f',
        6,
      )
      ctx.restore()
      roundRect(ctx, s * 30 - 22, FEET_Y - 24, 44, 24, 4)
      fillStroke(ctx, '#ff4f5e', 6)
    }
    // 倒三角上衣
    popShape(
      ctx,
      () =>
        poly(ctx, [
          [-74, -20],
          [74, -20],
          [0, FEET_Y - 16],
        ]),
      '#3a86ff',
    )
    ellipse(ctx, 0, 30, 18, 18)
    fillStroke(ctx, '#ffffff', 6)
  },
}

// —— 弹性笑脸球 ——
const BALL = '#ffd23f'

export const springSmile: CharacterDef<'spring-smile'> = {
  id: 'spring-smile',
  name: 'Spring Smile',
  category: 'pop',
  color: BALL,
  drawHead(ctx, pose) {
    // 自带一点拍上压扁
    const e = (1 - frac(pose.beat)) ** 4
    ctx.save()
    ctx.translate(0, 80)
    ctx.scale(1 + 0.08 * e, 1 - 0.08 * e)
    ctx.translate(0, -80)
    popShape(ctx, () => ellipse(ctx, 0, 0, 86, 86), BALL)
    ellipse(ctx, -40, -46, 18, 10, -0.7)
    fillOnly(ctx, '#fff7c2')
    // 椭圆竖眼
    for (const s of [-1, 1]) {
      if (pose.blink > 0.5) {
        ctx.beginPath()
        ctx.moveTo(s * 28 - 10, -14)
        ctx.lineTo(s * 28 + 10, -14)
        strokeOnly(ctx, LW)
      } else {
        ellipse(ctx, s * 28, -16, 9, 20)
        fillOnly(ctx, INK)
      }
    }
    ctx.beginPath()
    ctx.arc(0, 4, 50, Math.PI * 0.18, Math.PI * 0.82)
    strokeOnly(ctx, LW)
    for (const s of [-1, 1]) {
      ctx.beginPath()
      ctx.moveTo(s * 50, 26)
      ctx.lineTo(s * 40, 34)
      strokeOnly(ctx, LW)
    }
    ctx.restore()
  },
  drawBody(ctx, pose) {
    // 底座 + 弹簧：弹簧随律动伸缩，顶端藏在球后
    popShape(ctx, () => ellipse(ctx, 0, FEET_Y - 10, 62, 16), '#ff4f8b')
    const coils = 6
    const top = -30
    const bottom = FEET_Y - 16
    ctx.beginPath()
    ctx.moveTo(0, bottom)
    for (let i = 0; i <= coils * 2; i++) {
      const y = bottom - ((bottom - top) * i) / (coils * 2)
      ctx.lineTo(i % 2 === 0 ? -30 : 30, y)
    }
    strokeOnly(ctx, 16)
    ctx.beginPath()
    ctx.moveTo(0, bottom)
    for (let i = 0; i <= coils * 2; i++) {
      const y = bottom - ((bottom - top) * i) / (coils * 2)
      ctx.lineTo(i % 2 === 0 ? -30 : 30, y)
    }
    strokeOnly(ctx, 7, '#c3cede')
    // 两只白手套从弹簧上伸出
    for (const s of [-1, 1]) {
      ctx.save()
      ctx.translate(s * 30, 40)
      ctx.rotate(-s * (0.6 + pose.arm))
      ctx.beginPath()
      ctx.moveTo(0, 0)
      ctx.lineTo(0, 44)
      strokeOnly(ctx, 8)
      ellipse(ctx, 0, 52, 15, 14)
      fillStroke(ctx, '#ffffff', 5)
      ctx.restore()
    }
  },
}

// —— 霓虹云朵 ——
const CLOUD = '#f1ecff'
const NEON_PINK = '#ff4fd8'
const NEON_CYAN = '#3fe0ff'

function cloudPath(ctx: Pen, w: number, h: number) {
  ctx.beginPath()
  ctx.moveTo(-w, h * 0.4)
  ctx.bezierCurveTo(-w * 1.25, h * 0.4, -w * 1.25, -h * 0.4, -w * 0.82, -h * 0.35)
  ctx.bezierCurveTo(-w * 0.8, -h * 1.05, -w * 0.15, -h * 1.2, 0, -h * 0.75)
  ctx.bezierCurveTo(w * 0.2, -h * 1.25, w * 0.95, -h * 1.05, w * 0.85, -h * 0.3)
  ctx.bezierCurveTo(w * 1.3, -h * 0.35, w * 1.3, h * 0.45, w, h * 0.45)
  ctx.closePath()
}

export const neonCloud: CharacterDef<'neon-cloud'> = {
  id: 'neon-cloud',
  name: 'Neon Cloud',
  category: 'pop',
  color: NEON_PINK,
  drawHead(ctx, pose) {
    cloudPath(ctx, 92, 80)
    fillOnly(ctx, CLOUD)
    neonStroke(ctx, NEON_PINK, 6)
    eyes(ctx, 30, 0, 10, pose.blink)
    smile(ctx, 26, 14, 5)
    for (const s of [-1, 1]) {
      ellipse(ctx, s * 54, 22, 11, 6)
      fillOnly(ctx, 'rgba(255,79,216,0.35)')
    }
    // 小彩虹发带
    ctx.save()
    ctx.translate(0, -58)
    ;['#ff4f5e', '#ffd23f', NEON_CYAN].forEach((c, i) => {
      ctx.beginPath()
      ctx.arc(-46, 0, 26 - i * 8, Math.PI, Math.PI * 1.9)
      strokeOnly(ctx, 7, c)
    })
    ctx.restore()
  },
  drawBody(ctx, pose) {
    // 雨滴：2 拍内落下
    for (let i = 0; i < 4; i++) {
      const q = frac(pose.beat / 2 + i / 4)
      const x = -54 + i * 36
      const y = 70 + q * 80
      ctx.save()
      ctx.globalAlpha = 1 - q
      ctx.beginPath()
      ctx.moveTo(x, y - 10)
      ctx.quadraticCurveTo(x + 8, y + 4, x, y + 8)
      ctx.quadraticCurveTo(x - 8, y + 4, x, y - 10)
      fillOnly(ctx, NEON_CYAN)
      ctx.restore()
    }
    // 小云朵身体
    ctx.save()
    ctx.translate(0, 30)
    cloudPath(ctx, 54, 44)
    fillOnly(ctx, CLOUD)
    neonStroke(ctx, NEON_CYAN, 5)
    ctx.restore()
    for (const s of [-1, 1]) {
      ctx.save()
      ctx.translate(s * 60, 30)
      ctx.rotate(-s * (0.7 + pose.arm))
      ellipse(ctx, 0, 18, 12, 18)
      fillOnly(ctx, CLOUD)
      neonStroke(ctx, NEON_CYAN, 4)
      ctx.restore()
    }
    // 闪电：每拍亮一下
    const flash = frac(pose.beat) < 0.25
    ctx.save()
    ctx.translate(76, 80)
    ctx.globalAlpha = flash ? 1 : 0.25
    poly(ctx, [
      [0, -26],
      [16, -26],
      [6, -4],
      [18, -4],
      [-6, 30],
      [0, 6],
      [-10, 6],
    ])
    fillOnly(ctx, '#ffe156')
    neonStroke(ctx, '#ffb000', 3)
    ctx.restore()
  },
}

// —— 火焰精灵 ——
function flamePath(ctx: Pen, w: number, h: number, beat: number, k: number) {
  // 三个火舌尖，各自按不同相位跳动
  const t1 = wave(beat, 2, k) * 10
  const t2 = wave(beat, 4, k + 1) * 14
  const t3 = wave(beat, 2, k + 2) * 10
  ctx.beginPath()
  ctx.moveTo(0, h * 0.5)
  ctx.bezierCurveTo(-w * 1.1, h * 0.5, -w * 1.1, -h * 0.2, -w * 0.6, -h * 0.55 + t1)
  ctx.quadraticCurveTo(-w * 0.5, -h * 0.25, -w * 0.25, -h * 0.4)
  ctx.quadraticCurveTo(-w * 0.2, -h * 0.85, w * 0.05, -h * 1.1 + t2)
  ctx.quadraticCurveTo(w * 0.15, -h * 0.6, w * 0.4, -h * 0.45)
  ctx.quadraticCurveTo(w * 0.5, -h * 0.7, w * 0.7, -h * 0.75 + t3)
  ctx.bezierCurveTo(w * 1.2, -h * 0.2, w * 1.1, h * 0.5, 0, h * 0.5)
  ctx.closePath()
}

export const flame: CharacterDef<'flame'> = {
  id: 'flame',
  name: 'Flame Sprite',
  category: 'pop',
  color: '#ff7b25',
  faceBox: [-130, -175, 270],
  drawHead(ctx, pose) {
    ctx.save()
    ctx.translate(SHADOW, SHADOW)
    flamePath(ctx, 92, 150, pose.beat, 0)
    fillOnly(ctx, INK)
    ctx.restore()
    flamePath(ctx, 92, 150, pose.beat, 0)
    fillStroke(ctx, '#ff7b25', LW)
    ctx.save()
    ctx.translate(0, 18)
    flamePath(ctx, 60, 100, pose.beat, 1.3)
    fillOnly(ctx, '#ffd23f')
    ctx.restore()
    eyes(ctx, 24, 20, 10, pose.blink)
    // 拍上张嘴
    const open = 4 + 10 * (1 - frac(pose.beat)) ** 2
    ellipse(ctx, 0, 46, 12, open)
    fillOnly(ctx, '#a3261a')
  },
  drawBody(ctx, pose) {
    // 火星往上飘
    for (let i = 0; i < 5; i++) {
      const q = frac(pose.beat / 2 + i / 5)
      const x = Math.sin(i * 2.4) * 70 + Math.sin(q * TAU) * 10
      ctx.save()
      ctx.globalAlpha = 1 - q
      ellipse(ctx, x, 120 - q * 200, 5, 5)
      fillOnly(ctx, i % 2 ? '#ffd23f' : '#ff7b25')
      ctx.restore()
    }
    // 向下收尖的火焰尾巴
    const sway = wave(pose.beat, 1) * 16
    ctx.beginPath()
    ctx.moveTo(-58, -30)
    ctx.bezierCurveTo(-70, 40, -30 + sway, 90, sway * 1.5, FEET_Y)
    ctx.bezierCurveTo(30 + sway, 90, 70, 40, 58, -30)
    ctx.closePath()
    fillStroke(ctx, '#ff4f2e', LW)
    for (const s of [-1, 1]) {
      ctx.save()
      ctx.translate(s * 56, 10)
      ctx.rotate(-s * (0.6 + pose.arm))
      ctx.beginPath()
      ctx.moveTo(-10, 0)
      ctx.quadraticCurveTo(-14, 40, 0, 60)
      ctx.quadraticCurveTo(14, 40, 10, 0)
      ctx.closePath()
      fillStroke(ctx, '#ff7b25', 6)
      ctx.restore()
    }
  },
}
