// Doodle：粗黑笔、纸白底、线条每半拍抖一次（手绘"沸腾"效果），火柴人身体。
import {
  boilSeed,
  type CharacterDef,
  ellipse,
  FEET_Y,
  fillOnly,
  fillStroke,
  frac,
  INK,
  type Pen,
  type Pose,
  rand,
  shades,
  strokeOnly,
  wave,
  wobblyEllipse,
  wobblyLine,
} from './pen.ts'

const PAPER = '#fffdf5'
const PEN = 9

/** 火柴人身体：抖动的躯干、手臂和腿，手脚末端是涂鸦圆 */
function stickBody(ctx: Pen, pose: Pose, seed: number, opts: { fist?: string; shoe?: string }) {
  const s = boilSeed(pose.beat) + seed
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  wobblyLine(
    ctx,
    [
      [0, -30],
      [2, 30],
      [0, 80],
    ],
    s,
  )
  strokeOnly(ctx, PEN)
  for (const side of [-1, 1] as const) {
    // 腿
    wobblyLine(
      ctx,
      [
        [0, 78],
        [side * 20, 112],
        [side * 30, FEET_Y - 8],
      ],
      s + side * 7,
    )
    strokeOnly(ctx, PEN)
    wobblyEllipse(ctx, side * 40, FEET_Y - 6, 18, 9, s + side * 11, 2)
    fillStroke(ctx, opts.shoe ?? INK, 6)
    // 手臂：肩在 y=10，随拍摆动
    ctx.save()
    ctx.translate(0, 10)
    ctx.rotate(side * (0.9 + pose.arm * 1.3))
    wobblyLine(
      ctx,
      [
        [0, 0],
        [side * 6, 34],
        [0, 64],
      ],
      s + side * 13,
    )
    strokeOnly(ctx, PEN)
    wobblyEllipse(ctx, 0, 70, 11, 11, s + side * 17, 2)
    fillStroke(ctx, opts.fist ?? PAPER, 6)
    ctx.restore()
  }
}

export const stickman: CharacterDef<'stickman'> = {
  id: 'stickman',
  name: 'Stick Buddy',
  category: 'doodle',
  color: '#ffe066',
  drawHead(ctx, pose) {
    const s = boilSeed(pose.beat)
    // 头发：几根乱翘的笔画
    for (let i = 0; i < 5; i++) {
      const x = -36 + i * 18
      wobblyLine(
        ctx,
        [
          [x, -60],
          [x + (rand(i) - 0.5) * 30, -96 - rand(i + 9) * 18],
        ],
        s + i,
        2,
      )
      strokeOnly(ctx, PEN)
    }
    wobblyEllipse(ctx, 0, 0, 78, 74, s, 4)
    fillStroke(ctx, PAPER, PEN)
    // 小圆点眼睛
    for (const x of [-26, 26]) {
      if (pose.blink > 0.5) {
        wobblyLine(
          ctx,
          [
            [x - 10, -8],
            [x + 10, -8],
          ],
          s + x,
          1.5,
        )
        strokeOnly(ctx, 7)
      } else {
        wobblyEllipse(ctx, x, -8, 8, 10, s + x, 1.5)
        fillOnly(ctx, INK)
      }
    }
    // 歪嘴大笑
    ctx.beginPath()
    ctx.moveTo(-30, 22)
    ctx.quadraticCurveTo(0, 60 + wave(pose.beat, 2) * 4, 34, 18)
    ctx.closePath()
    fillStroke(ctx, '#ff6b6b', 7)
    // 腮红斜线
    for (const x of [-52, 52]) {
      for (const k of [0, 1, 2]) {
        ctx.beginPath()
        ctx.moveTo(x - 10 + k * 8, 26)
        ctx.lineTo(x - 4 + k * 8, 14)
        strokeOnly(ctx, 3, '#ff6b6b')
      }
    }
  },
  drawBody(ctx, pose) {
    stickBody(ctx, pose, 3, { shoe: '#ff6b6b' })
  },
}

export const rageDoodle: CharacterDef<'rage-doodle'> = {
  id: 'rage-doodle',
  name: 'Rage Scribble',
  category: 'doodle',
  color: '#ff7a59',
  drawHead(ctx, pose) {
    const s = boilSeed(pose.beat) + 20
    // 锯齿状的炸毛轮廓
    ctx.beginPath()
    const spikes = 16
    for (let i = 0; i <= spikes * 2; i++) {
      const a = (i / (spikes * 2)) * Math.PI * 2
      const r = (i % 2 === 0 ? 96 : 80) + (rand(s * 7 + i) - 0.5) * 10
      const x = Math.cos(a) * r
      const y = Math.sin(a) * r * 0.9
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    ctx.closePath()
    fillStroke(ctx, '#ff7a59', 8)
    // 怒眉
    for (const side of [-1, 1]) {
      wobblyLine(
        ctx,
        [
          [side * 52, -38],
          [side * 10, -14],
        ],
        s + side,
        2,
      )
      strokeOnly(ctx, 12)
      if (pose.blink > 0.5) {
        wobblyLine(
          ctx,
          [
            [side * 44, -4],
            [side * 18, -4],
          ],
          s + side * 3,
          1.5,
        )
        strokeOnly(ctx, 6)
      } else {
        wobblyEllipse(ctx, side * 30, -2, 14, 12, s + side * 5, 1.5)
        fillStroke(ctx, '#ffffff', 5)
        ellipse(ctx, side * 26, 0, 5, 5)
        fillOnly(ctx, INK)
      }
    }
    // 咬紧的牙
    ctx.beginPath()
    ctx.rect(-40, 28, 80, 30)
    fillStroke(ctx, '#ffffff', 7)
    for (const x of [-20, 0, 20]) {
      ctx.beginPath()
      ctx.moveTo(x, 28)
      ctx.lineTo(x, 58)
      strokeOnly(ctx, 4)
    }
    ctx.beginPath()
    ctx.moveTo(-40, 43)
    ctx.lineTo(40, 43)
    strokeOnly(ctx, 4)
    // 额角的青筋符号，拍上鼓起
    const pump = 1 + 0.35 * (1 - frac(pose.beat)) ** 3
    ctx.save()
    ctx.translate(56, -62)
    ctx.scale(pump, pump)
    for (const a of [0, 1, 2, 3]) {
      ctx.save()
      ctx.rotate((a * Math.PI) / 2)
      ctx.beginPath()
      ctx.moveTo(5, -16)
      ctx.quadraticCurveTo(5, -5, 16, -5)
      strokeOnly(ctx, 6, '#d62839')
      ctx.restore()
    }
    ctx.restore()
  },
  drawBody(ctx, pose) {
    stickBody(ctx, pose, 23, { fist: '#ff7a59', shoe: INK })
  },
}

export const shadesDoodle: CharacterDef<'shades-doodle'> = {
  id: 'shades-doodle',
  name: 'Chill Doodle',
  category: 'doodle',
  color: '#7bdff2',
  drawHead(ctx, pose) {
    const s = boilSeed(pose.beat) + 40
    // 反戴的棒球帽：帽檐朝后伸出
    wobblyEllipse(ctx, -64, -54, 44, 14, s + 1, 2)
    fillStroke(ctx, '#3a86ff', PEN)
    wobblyEllipse(ctx, 0, 6, 84, 80, s, 4)
    fillStroke(ctx, PAPER, PEN)
    ctx.save()
    wobblyEllipse(ctx, 0, 6, 80, 76, s, 4)
    ctx.clip()
    ctx.beginPath()
    ctx.rect(-100, -100, 200, 64)
    fillOnly(ctx, '#3a86ff')
    ctx.restore()
    wobblyLine(
      ctx,
      [
        [-80, -36],
        [80, -36],
      ],
      s + 2,
      2,
    )
    strokeOnly(ctx, PEN)
    shades(ctx, -2, 34, 56, 34)
    // 吹泡泡糖：2 拍里慢慢变大，到头"啪"一下消失
    const q = frac(pose.beat / 2)
    const r = q < 0.85 ? 6 + q * 34 : 0
    ctx.beginPath()
    ctx.moveTo(-22, 38)
    ctx.quadraticCurveTo(0, 46, 20, 34)
    strokeOnly(ctx, 7)
    if (r > 0) {
      wobblyEllipse(ctx, 30, 46, r, r, s + 3, 1.5)
      fillStroke(ctx, '#ff8fc7', 6)
      ellipse(ctx, 30 - r * 0.4, 46 - r * 0.4, r * 0.18, r * 0.18)
      fillOnly(ctx, '#ffffff')
    }
  },
  drawBody(ctx, pose) {
    const s = boilSeed(pose.beat) + 50
    stickBody(ctx, pose, 53, { shoe: '#3a86ff' })
    // 涂鸦卫衣：抖动的梯形套在躯干上
    ctx.beginPath()
    const pts = [
      [-34, -24],
      [34, -24],
      [50, 84],
      [-50, 84],
    ] as const
    pts.forEach(([x, y], i) => {
      const jx = (rand(s + i * 2) - 0.5) * 6
      const jy = (rand(s + i * 2 + 1) - 0.5) * 6
      if (i === 0) ctx.moveTo(x + jx, y + jy)
      else ctx.lineTo(x + jx, y + jy)
    })
    ctx.closePath()
    fillStroke(ctx, '#7bdff2', PEN)
    ellipse(ctx, 0, 50, 22, 12)
    strokeOnly(ctx, 5)
  },
}

export const ghost: CharacterDef<'ghost'> = {
  id: 'ghost',
  name: 'Doodle Ghost',
  category: 'doodle',
  color: '#f3efff',
  drawHead(ctx, pose) {
    const s = boilSeed(pose.beat) + 60
    wobblyEllipse(ctx, 0, 6, 88, 86, s, 4)
    fillStroke(ctx, '#f3efff', PEN)
    for (const x of [-30, 30]) {
      if (pose.blink > 0.5) {
        wobblyLine(
          ctx,
          [
            [x - 12, -4],
            [x + 12, -4],
          ],
          s + x,
          1.5,
        )
        strokeOnly(ctx, 7)
      } else {
        wobblyEllipse(ctx, x, -4, 12, 16, s + x, 1.5)
        fillOnly(ctx, INK)
        ellipse(ctx, x + 4, -10, 4, 4)
        fillOnly(ctx, '#ffffff')
      }
    }
    // 吐舌头
    wobblyEllipse(ctx, 0, 30, 18, 12, s + 4, 1.5)
    fillStroke(ctx, INK, 5)
    wobblyEllipse(ctx, 6, 42, 10, 12, s + 5, 1.5)
    fillStroke(ctx, '#ff6b8f', 5)
    // 头顶的手绘小星星
    ctx.save()
    ctx.translate(58, -78)
    ctx.rotate(wave(pose.beat, 1) * 0.4)
    ctx.beginPath()
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? 16 : 7
      const a = (i * Math.PI) / 5 - Math.PI / 2
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r)
    }
    ctx.closePath()
    fillStroke(ctx, '#ffe066', 5)
    ctx.restore()
  },
  drawBody(ctx, pose) {
    const s = boilSeed(pose.beat) + 70
    // 飘带式身体，下摆随节拍摆动
    const w = wave(pose.beat, 2) * 14
    ctx.beginPath()
    ctx.moveTo(-54, -40)
    ctx.bezierCurveTo(-72, 40, -66, 110, -58 + w, 132)
    const hem = [-30, -6, 18, 42, 60]
    hem.forEach((x, i) => {
      const y = i % 2 === 0 ? 116 + rand(s + i) * 8 : 142 + rand(s + i) * 8
      ctx.quadraticCurveTo(x - 10 + w, y + 12, x + w * (1 - i / 5), y)
    })
    ctx.bezierCurveTo(70, 110, 72, 40, 54, -40)
    ctx.closePath()
    fillStroke(ctx, '#f3efff', PEN)
    for (const side of [-1, 1] as const) {
      ctx.save()
      ctx.translate(side * 62, 40)
      ctx.rotate(side * (0.9 + pose.arm))
      wobblyEllipse(ctx, 0, 18, 12, 24, s + side, 2)
      fillStroke(ctx, '#f3efff', 7)
      ctx.restore()
    }
  },
}
