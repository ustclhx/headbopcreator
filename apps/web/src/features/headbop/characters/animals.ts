// Animals：圆润描边、腮红，每只有自己的配饰和小动作（摇尾巴、吐舌头、耳朵抖动、头顶小橘子）。
import {
  blush,
  type CharacterDef,
  catMouth,
  ellipse,
  eye,
  eyes,
  FEET_Y,
  fillOnly,
  fillStroke,
  frac,
  INK,
  LINE,
  type Pen,
  type Pose,
  poly,
  roundRect,
  softBody,
  strokeOnly,
  wave,
} from './pen.ts'

function triEar(ctx: Pen, side: 1 | -1, fill: string, inner: string, h = 70, wiggle = 0) {
  ctx.save()
  ctx.scale(side, 1)
  ctx.translate(56, -40)
  ctx.rotate(wiggle)
  ctx.translate(-56, 40)
  ctx.beginPath()
  ctx.moveTo(30, -58)
  ctx.quadraticCurveTo(52, -58 - h, 74, -58 - h + 4)
  ctx.quadraticCurveTo(82, -50, 80, -24)
  ctx.closePath()
  fillStroke(ctx, fill)
  ctx.beginPath()
  ctx.moveTo(44, -56)
  ctx.quadraticCurveTo(58, -50 - h * 0.75, 70, -54 - h * 0.6)
  ctx.quadraticCurveTo(74, -48, 72, -36)
  ctx.closePath()
  fillOnly(ctx, inner)
  ctx.restore()
}

/** 身体后面的尾巴：以 (x, y) 为根，随拍摆动 */
function tail(ctx: Pen, x: number, y: number, angle: number, draw: () => void) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  draw()
  ctx.restore()
}

const SHIBA = '#f2a541'
const CREAM = '#fff3dc'

export const shiba: CharacterDef<'shiba'> = {
  id: 'shiba',
  name: 'Shiba',
  category: 'animals',
  color: SHIBA,
  drawHead(ctx, pose) {
    const ear = 0.06 * wave(pose.beat, 2)
    triEar(ctx, -1, SHIBA, CREAM, 60, ear)
    triEar(ctx, 1, SHIBA, CREAM, 60, -ear)
    ellipse(ctx, 0, 0, 92, 80)
    fillStroke(ctx, SHIBA)
    // 奶油色口鼻区
    ctx.save()
    ellipse(ctx, 0, 0, 89, 77)
    ctx.clip()
    ctx.beginPath()
    ctx.moveTo(-95, 20)
    ctx.quadraticCurveTo(-40, -10, 0, 18)
    ctx.quadraticCurveTo(40, -10, 95, 20)
    ctx.lineTo(95, 90)
    ctx.lineTo(-95, 90)
    ctx.closePath()
    fillOnly(ctx, CREAM)
    ctx.restore()
    ellipse(ctx, -30, -40, 10, 6)
    fillOnly(ctx, CREAM)
    ellipse(ctx, 30, -40, 10, 6)
    fillOnly(ctx, CREAM)
    eyes(ctx, 32, -14, 11, pose.blink)
    ellipse(ctx, 0, 22, 12, 8)
    fillOnly(ctx, INK)
    catMouth(ctx, 32, 14)
    blush(ctx, 56, 18)
  },
  drawBody(ctx, pose) {
    // 卷尾巴，每拍摇一下
    tail(ctx, 46, 96, -0.5 + 0.35 * wave(pose.beat, 2), () => {
      ctx.beginPath()
      ctx.moveTo(0, 0)
      ctx.bezierCurveTo(40, -10, 62, -50, 36, -66)
      ctx.bezierCurveTo(18, -76, 6, -52, 24, -44)
      ctx.bezierCurveTo(30, -30, 14, -16, -6, -16)
      ctx.closePath()
      fillStroke(ctx, SHIBA)
    })
    softBody(ctx, pose, SHIBA, CREAM)
    // 红色三角领巾
    poly(ctx, [
      [-44, -6],
      [44, -6],
      [0, 36],
    ])
    fillStroke(ctx, '#e8423f', 5)
    ellipse(ctx, 0, 6, 7, 7)
    fillOnly(ctx, '#ffffff')
  },
}

const GINGER = '#f7924a'
const GINGER_DARK = '#d9662a'

export const cat: CharacterDef<'cat'> = {
  id: 'cat',
  name: 'Ginger Cat',
  category: 'animals',
  color: GINGER,
  drawHead(ctx, pose) {
    triEar(ctx, -1, GINGER, '#ffc2b0', 66)
    // 右耳每 2 拍抖一下
    triEar(ctx, 1, GINGER, '#ffc2b0', 66, frac(pose.beat / 2) < 0.12 ? -0.18 : 0)
    ellipse(ctx, 0, 4, 96, 78)
    fillStroke(ctx, GINGER)
    ctx.lineCap = 'round'
    for (const x of [-18, 0, 18]) {
      ctx.beginPath()
      ctx.moveTo(x, -70)
      ctx.lineTo(x * 0.8, -48)
      strokeOnly(ctx, 8, GINGER_DARK)
    }
    ellipse(ctx, 0, 34, 40, 26)
    fillOnly(ctx, '#fff0e0')
    eyes(ctx, 36, -6, 12, pose.blink)
    poly(ctx, [
      [-8, 20],
      [8, 20],
      [0, 29],
    ])
    fillOnly(ctx, '#ff7a8a')
    catMouth(ctx, 32, 12)
    for (const s of [-1, 1]) {
      for (const dy of [-4, 8]) {
        ctx.beginPath()
        ctx.moveTo(s * 52, 26 + dy)
        ctx.lineTo(s * 92, 20 + dy * 1.6)
        strokeOnly(ctx, 3)
      }
    }
    blush(ctx, 58, 14)
  },
  drawBody(ctx, pose) {
    // 长尾巴左右扫
    const sway = wave(pose.beat, 1)
    ctx.beginPath()
    ctx.moveTo(40, 120)
    ctx.bezierCurveTo(100, 130, 96 + sway * 20, 60, 120 + sway * 30, 20)
    strokeOnly(ctx, 26)
    ctx.beginPath()
    ctx.moveTo(40, 120)
    ctx.bezierCurveTo(100, 130, 96 + sway * 20, 60, 120 + sway * 30, 20)
    strokeOnly(ctx, 16, GINGER)
    softBody(ctx, pose, GINGER, '#fff0e0')
    // 铃铛项圈
    roundRect(ctx, -42, -4, 84, 14, 7)
    fillStroke(ctx, '#4fb3ff', 4)
    ellipse(ctx, 0, 18, 9, 9)
    fillStroke(ctx, '#ffd23f', 4)
  },
}

const FROG = '#6cc65a'

export const frog: CharacterDef<'frog'> = {
  id: 'frog',
  name: 'Frog',
  category: 'animals',
  color: FROG,
  drawHead(ctx, pose) {
    for (const s of [-1, 1]) {
      ellipse(ctx, s * 44, -48, 34, 32)
      fillStroke(ctx, FROG)
    }
    ellipse(ctx, 0, 10, 100, 66)
    fillStroke(ctx, FROG)
    ellipse(ctx, 0, 8, 96, 62)
    fillOnly(ctx, FROG)
    for (const s of [-1, 1]) {
      ellipse(ctx, s * 44, -50, 22, 22)
      fillStroke(ctx, '#ffffff', 4)
      eye(ctx, s * 44, -48, 11, pose.blink)
    }
    // 每 2 拍吐一次舌头
    const q = frac(pose.beat / 2)
    if (q < 0.18) {
      const len = Math.sin((q / 0.18) * Math.PI) * 60
      ctx.beginPath()
      ctx.moveTo(10, 30)
      ctx.quadraticCurveTo(40, 40 + len * 0.3, 30 + len, 24 + len * 0.4)
      strokeOnly(ctx, 12, '#ff5d8a')
      ellipse(ctx, 30 + len, 24 + len * 0.4, 10, 10)
      fillOnly(ctx, '#ff5d8a')
    }
    ctx.beginPath()
    ctx.arc(0, -4, 56, Math.PI * 0.2, Math.PI * 0.8)
    ctx.lineCap = 'round'
    strokeOnly(ctx, LINE)
    blush(ctx, 66, 24, 12)
  },
  drawBody(ctx, pose) {
    softBody(ctx, pose, FROG, '#e6f7c8')
    // 肚子上的斑点
    for (const [x, y, r] of [
      [-40, 40, 7],
      [44, 60, 9],
      [-46, 104, 6],
    ] as const) {
      ellipse(ctx, x, y, r, r)
      fillOnly(ctx, '#4fa63f')
    }
  },
}

const DUCK = '#ffd44a'

export const duck: CharacterDef<'duck'> = {
  id: 'duck',
  name: 'Chubby Duck',
  category: 'animals',
  color: DUCK,
  drawHead(ctx, pose) {
    // 呆毛随拍弹动
    ctx.save()
    ctx.translate(0, -80)
    ctx.rotate(0.25 * wave(pose.beat, 2))
    ctx.beginPath()
    ctx.moveTo(-4, 2)
    ctx.quadraticCurveTo(-20, -36, 6, -32)
    ctx.quadraticCurveTo(-6, -16, 10, 0)
    ctx.closePath()
    fillStroke(ctx, DUCK)
    ctx.restore()
    ellipse(ctx, 0, 0, 92, 84)
    fillStroke(ctx, DUCK)
    eyes(ctx, 34, -16, 11, pose.blink)
    ellipse(ctx, 0, 26, 40, 17)
    fillStroke(ctx, '#ff9a3c')
    ctx.beginPath()
    ctx.moveTo(-36, 26)
    ctx.quadraticCurveTo(0, 34, 36, 26)
    strokeOnly(ctx, 4)
    blush(ctx, 62, 14)
  },
  drawBody(ctx, pose) {
    for (const s of [-1, 1]) {
      poly(ctx, [
        [s * 22, FEET_Y - 14],
        [s * 60, FEET_Y - 4],
        [s * 16, FEET_Y + 2],
      ])
      fillStroke(ctx, '#ff9a3c')
    }
    // 胖：比别的角色宽一圈的梨形身体
    ctx.beginPath()
    ctx.moveTo(-40, -30)
    ctx.bezierCurveTo(-100, 0, -110, 130, -40, 146)
    ctx.quadraticCurveTo(0, 154, 40, 146)
    ctx.bezierCurveTo(110, 130, 100, 0, 40, -30)
    ctx.closePath()
    fillStroke(ctx, DUCK)
    ellipse(ctx, 0, 100, 50, 38)
    fillOnly(ctx, '#fff1b8')
    for (const side of [-1, 1] as const) {
      ctx.save()
      ctx.translate(side * 78, 50)
      ctx.rotate(side * (0.9 + pose.arm * 1.4))
      ellipse(ctx, 0, 20, 16, 34)
      fillStroke(ctx, '#ffc61f')
      ctx.restore()
    }
    // 水手领结
    for (const s of [-1, 1]) {
      poly(ctx, [
        [0, 4],
        [s * 30, -8],
        [s * 30, 18],
      ])
      fillStroke(ctx, '#3f7cff', 4)
    }
    ellipse(ctx, 0, 5, 8, 8)
    fillStroke(ctx, '#3f7cff', 4)
  },
}

const PANDA_DARK = '#2f2a36'

export const panda: CharacterDef<'panda'> = {
  id: 'panda',
  name: 'Panda',
  category: 'animals',
  color: '#f4f4f4',
  drawHead(ctx, pose) {
    for (const s of [-1, 1]) {
      ellipse(ctx, s * 66, -60, 28, 28)
      fillStroke(ctx, PANDA_DARK)
    }
    ellipse(ctx, 0, 0, 96, 82)
    fillStroke(ctx, '#ffffff')
    for (const s of [-1, 1]) {
      ellipse(ctx, s * 36, -6, 24, 30, s * 0.5)
      fillOnly(ctx, PANDA_DARK)
      if (pose.blink > 0.5) {
        ctx.beginPath()
        ctx.arc(s * 36, -8, 9, Math.PI * 0.15, Math.PI * 0.85)
        strokeOnly(ctx, 4, '#ffffff')
      } else {
        ellipse(ctx, s * 36, -8, 9, 10)
        fillOnly(ctx, '#ffffff')
        ellipse(ctx, s * 38, -8, 5, 6)
        fillOnly(ctx, INK)
      }
    }
    ellipse(ctx, 0, 24, 13, 9)
    fillOnly(ctx, INK)
    catMouth(ctx, 34, 12)
    blush(ctx, 62, 26)
  },
  drawBody(ctx, pose) {
    softBody(ctx, pose, PANDA_DARK, '#f7f7f7')
    // 手里一根竹子，跟着手臂摆
    ctx.save()
    ctx.translate(58, 44)
    ctx.rotate(0.55 + pose.arm)
    ctx.translate(0, 40)
    ctx.rotate(-0.9)
    roundRect(ctx, -7, -70, 14, 110, 6)
    fillStroke(ctx, '#7ccf5a', 4)
    for (const y of [-40, -6]) {
      ctx.beginPath()
      ctx.moveTo(-7, y)
      ctx.lineTo(7, y)
      strokeOnly(ctx, 4)
    }
    ellipse(ctx, 18, -60, 16, 7, -0.5)
    fillStroke(ctx, '#7ccf5a', 4)
    ctx.restore()
  },
}

export const bunny: CharacterDef<'bunny'> = {
  id: 'bunny',
  name: 'Bunny',
  category: 'animals',
  color: '#ffd6e4',
  faceBox: [-125, -185, 270],
  drawHead(ctx, pose) {
    for (const s of [-1, 1]) {
      // 耳朵交替抖动
      ctx.save()
      ctx.translate(s * 30, -60)
      ctx.rotate(s * 0.14 + 0.12 * wave(pose.beat, 2, s > 0 ? Math.PI : 0))
      ellipse(ctx, 0, -50, 22, 62)
      fillStroke(ctx, '#fff4f8')
      ellipse(ctx, 0, -44, 10, 44)
      fillOnly(ctx, '#ffb3cc')
      ctx.restore()
    }
    ellipse(ctx, 0, 0, 90, 80)
    fillStroke(ctx, '#fff4f8')
    eyes(ctx, 34, -10, 11, pose.blink)
    poly(ctx, [
      [-8, 16],
      [8, 16],
      [0, 24],
    ])
    fillOnly(ctx, '#ff7a9c')
    catMouth(ctx, 28, 11)
    roundRect(ctx, -7, 32, 14, 12, 3)
    fillStroke(ctx, '#ffffff', 3)
    blush(ctx, 56, 18)
  },
  drawBody(ctx, pose) {
    // 绒球尾巴
    ellipse(ctx, 58, 118, 22, 22)
    fillStroke(ctx, '#ffffff')
    softBody(ctx, pose, '#fff4f8', '#ffe3ee')
  },
}

const CAPY = '#b8865a'
const CAPY_DARK = '#9c6e46'

export const capybara: CharacterDef<'capybara'> = {
  id: 'capybara',
  name: 'Capybara',
  category: 'animals',
  color: CAPY,
  drawHead(ctx, pose) {
    for (const s of [-1, 1]) {
      ellipse(ctx, s * 64, -62, 16, 13)
      fillStroke(ctx, CAPY_DARK)
    }
    roundRect(ctx, -86, -72, 172, 146, 58)
    fillStroke(ctx, CAPY)
    // 头顶的小橘子，慢半拍晃
    ctx.save()
    ctx.translate(0, -74)
    ctx.rotate(0.12 * wave(pose.beat, 1, -0.8))
    ellipse(ctx, 0, -26, 28, 26)
    fillStroke(ctx, '#ff9a1f')
    ellipse(ctx, 0, -50, 5, 4)
    fillOnly(ctx, '#7a4a1e')
    ellipse(ctx, 14, -58, 14, 6, -0.5)
    fillStroke(ctx, '#6cc65a', 4)
    ctx.restore()
    roundRect(ctx, -56, 4, 112, 64, 30)
    fillStroke(ctx, CAPY_DARK)
    ellipse(ctx, -18, 24, 7, 10)
    fillOnly(ctx, INK)
    ellipse(ctx, 18, 24, 7, 10)
    fillOnly(ctx, INK)
    ctx.beginPath()
    ctx.moveTo(-12, 50)
    ctx.quadraticCurveTo(0, 56, 12, 50)
    strokeOnly(ctx, 4)
    // 半眯眼，淡定
    for (const s of [-1, 1]) {
      if (pose.blink > 0.5) {
        ctx.beginPath()
        ctx.moveTo(s * 26, -22)
        ctx.lineTo(s * 50, -22)
        strokeOnly(ctx, LINE * 0.8)
      } else {
        ctx.beginPath()
        ctx.arc(s * 38, -24, 11, 0, Math.PI)
        ctx.closePath()
        fillOnly(ctx, INK)
      }
    }
    blush(ctx, 66, 4, 10)
  },
  drawBody(ctx, pose) {
    // 敦实的方身体
    for (const s of [-1, 1]) {
      roundRect(ctx, s * 36 - 20, FEET_Y - 30, 40, 30, 12)
      fillStroke(ctx, CAPY_DARK)
    }
    roundRect(ctx, -72, -30, 144, 166, 54)
    fillStroke(ctx, CAPY)
    for (const side of [-1, 1] as const) {
      ctx.save()
      ctx.translate(side * 66, 40)
      ctx.rotate(side * (0.3 + pose.arm * 0.6))
      roundRect(ctx, -14, 0, 28, 50, 14)
      fillStroke(ctx, CAPY_DARK)
      ctx.restore()
    }
    // 毛巾搭在肩上
    roundRect(ctx, -60, -6, 120, 20, 10)
    fillStroke(ctx, '#ffffff', 4)
    for (const x of [-30, 0, 30]) {
      ctx.beginPath()
      ctx.moveTo(x, -4)
      ctx.lineTo(x, 12)
      strokeOnly(ctx, 3, '#7fd8ff')
    }
  },
}

const SLOTH = '#a89580'
const SLOTH_FACE = '#efe2cc'

export const sloth: CharacterDef<'sloth'> = {
  id: 'sloth',
  name: 'Sloth',
  category: 'animals',
  color: SLOTH,
  drawHead(ctx, pose) {
    // 毛茸茸的头：一圈小弧拼出的毛边
    ctx.beginPath()
    const tufts = 14
    for (let i = 0; i <= tufts; i++) {
      const a = (i / tufts) * Math.PI * 2
      const x = Math.cos(a) * 92
      const y = Math.sin(a) * 82
      if (i === 0) ctx.moveTo(x, y)
      else {
        const am = ((i - 0.5) / tufts) * Math.PI * 2
        ctx.quadraticCurveTo(Math.cos(am) * 104, Math.sin(am) * 94, x, y)
      }
    }
    ctx.closePath()
    fillStroke(ctx, SLOTH)
    // 浅色脸盘，像一颗横放的花生
    ctx.beginPath()
    ctx.moveTo(-70, -6)
    ctx.bezierCurveTo(-70, -50, -20, -40, 0, -26)
    ctx.bezierCurveTo(20, -40, 70, -50, 70, -6)
    ctx.bezierCurveTo(70, 50, 30, 64, 0, 64)
    ctx.bezierCurveTo(-30, 64, -70, 50, -70, -6)
    ctx.closePath()
    fillOnly(ctx, SLOTH_FACE)
    // 下垂的深色眼斑
    for (const s of [-1, 1]) {
      ctx.save()
      ctx.translate(s * 34, 0)
      ctx.rotate(s * -0.45)
      ellipse(ctx, 0, 0, 30, 15)
      fillOnly(ctx, '#5b4636')
      ctx.restore()
      // 永远半闭的慢眼睛，眨眼时全闭
      if (pose.blink > 0.5) {
        ctx.beginPath()
        ctx.moveTo(s * 26, 2)
        ctx.lineTo(s * 42, 2)
        strokeOnly(ctx, 4, '#ffffff')
      } else {
        ctx.beginPath()
        ctx.arc(s * 34, -2, 8, 0, Math.PI)
        ctx.closePath()
        fillOnly(ctx, '#ffffff')
        ellipse(ctx, s * 34, 2, 4, 4)
        fillOnly(ctx, INK)
      }
    }
    roundRect(ctx, -12, 14, 24, 14, 7)
    fillOnly(ctx, '#3a2a22')
    ctx.beginPath()
    ctx.arc(0, 26, 22, Math.PI * 0.2, Math.PI * 0.8)
    strokeOnly(ctx, 5)
    blush(ctx, 50, 34, 8)
  },
  drawBody(ctx, pose) {
    // 长长的手臂，慢慢荡
    const sway = 0.18 * wave(pose.beat, 1)
    for (const side of [-1, 1] as const) {
      ctx.save()
      ctx.translate(side * 46, 10)
      ctx.scale(side, 1)
      ctx.rotate(0.25 + sway * side + pose.arm * 0.4)
      ctx.beginPath()
      ctx.moveTo(-12, 0)
      ctx.quadraticCurveTo(40, 70, 18, 122)
      ctx.lineTo(42, 112)
      ctx.quadraticCurveTo(58, 60, 14, 0)
      ctx.closePath()
      fillStroke(ctx, SLOTH)
      // 三根爪子
      for (const k of [0, 1, 2]) {
        ctx.beginPath()
        ctx.moveTo(20 + k * 8, 116 - k * 3)
        ctx.quadraticCurveTo(18 + k * 8, 134, 10 + k * 8, 138)
        strokeOnly(ctx, 4, '#f2ead8')
      }
      ctx.restore()
    }
    ellipse(ctx, -26, FEET_Y - 8, 20, 12)
    fillStroke(ctx, SLOTH)
    ellipse(ctx, 26, FEET_Y - 8, 20, 12)
    fillStroke(ctx, SLOTH)
    ctx.beginPath()
    ctx.moveTo(-36, -30)
    ctx.bezierCurveTo(-64, 30, -64, 120, -40, 140)
    ctx.quadraticCurveTo(0, 152, 40, 140)
    ctx.bezierCurveTo(64, 120, 64, 30, 36, -30)
    ctx.closePath()
    fillStroke(ctx, SLOTH)
    // 胸前抱着的一片叶子
    ellipse(ctx, 0, 70, 22, 34, 0.3)
    fillStroke(ctx, '#7ccf5a', 4)
    ctx.beginPath()
    ctx.moveTo(-8, 100)
    ctx.lineTo(8, 40)
    strokeOnly(ctx, 3)
  },
}
