// Cyber & Street：硬边轮廓、深色金属与霓虹发光线，街头卫衣身体；小动作是扫描灯、雪花屏、信号灯闪烁。
import {
  type CharacterDef,
  ellipse,
  FEET_Y,
  fillOnly,
  fillStroke,
  frac,
  INK,
  neonStroke,
  type Pen,
  type Pose,
  poly,
  roundRect,
  strokeOnly,
  wave,
} from './pen.ts'

const LW = 5

/** 街头卫衣：连帽搭在肩后，袖子随拍摆，袋鼠兜和抽绳 */
function hoodieBody(ctx: Pen, pose: Pose, fill: string, trim: string, shoe = '#f5f5f5') {
  for (const s of [-1, 1]) {
    roundRect(ctx, s * 32 - 26, FEET_Y - 22, 52, 22, 10)
    fillStroke(ctx, shoe, LW)
    ctx.beginPath()
    ctx.moveTo(s * 32 - 24, FEET_Y - 8)
    ctx.lineTo(s * 32 + 24, FEET_Y - 8)
    strokeOnly(ctx, 3, trim)
  }
  // 裤腿
  for (const s of [-1, 1]) {
    roundRect(ctx, s * 32 - 18, 100, 36, 34, 6)
    fillStroke(ctx, '#2b2d42', LW)
  }
  for (const side of [-1, 1] as const) {
    ctx.save()
    ctx.translate(side * 52, 8)
    ctx.rotate(-side * (0.4 + pose.arm))
    roundRect(ctx, -16, 0, 32, 72, 14)
    fillStroke(ctx, fill, LW)
    roundRect(ctx, -16, 60, 32, 12, 5)
    fillOnly(ctx, trim)
    ellipse(ctx, 0, 86, 13, 13)
    fillStroke(ctx, '#e8b98f', LW)
    ctx.restore()
  }
  // 帽兜
  ellipse(ctx, 0, -18, 52, 26)
  fillStroke(ctx, fill, LW)
  ctx.beginPath()
  ctx.moveTo(-50, -20)
  ctx.lineTo(-62, 110)
  ctx.lineTo(62, 110)
  ctx.lineTo(50, -20)
  ctx.closePath()
  fillStroke(ctx, fill, LW)
  roundRect(ctx, -62, 100, 124, 16, 6)
  fillStroke(ctx, trim, LW)
  roundRect(ctx, -32, 54, 64, 34, 10)
  strokeOnly(ctx, 4)
  for (const s of [-1, 1]) {
    ctx.beginPath()
    ctx.moveTo(s * 14, -4)
    ctx.lineTo(s * 16, 30 + wave(pose.beat, 2, s) * 4)
    strokeOnly(ctx, 4, trim)
  }
}

// —— 复古 CRT 电视头 ——
const CRT_SHELL = '#e9dcc0'
const CRT_GLOW = '#5ef0ff'

export const crtTv: CharacterDef<'crt-tv'> = {
  id: 'crt-tv',
  name: 'Retro TV',
  category: 'cyber',
  color: '#3ad0ff',
  faceBox: [-130, -160, 260],
  drawHead(ctx, pose) {
    // 兔耳天线，交替抖动
    for (const s of [-1, 1]) {
      ctx.save()
      ctx.translate(0, -72)
      ctx.rotate(s * (0.5 + 0.08 * wave(pose.beat, 2, s > 0 ? 0 : Math.PI)))
      ctx.beginPath()
      ctx.moveTo(0, 0)
      ctx.lineTo(0, -70)
      strokeOnly(ctx, 5)
      ellipse(ctx, 0, -72, 7, 7)
      fillStroke(ctx, '#ff4f8b', 4)
      ctx.restore()
    }
    roundRect(ctx, -110, -76, 220, 160, 26)
    fillStroke(ctx, CRT_SHELL, LW)
    // 木纹侧板
    roundRect(ctx, 64, -60, 34, 128, 10)
    fillStroke(ctx, '#b0703e', 4)
    for (const y of [-30, 4]) {
      ellipse(ctx, 81, y, 10, 10)
      fillStroke(ctx, '#2b2d42', 4)
      ctx.beginPath()
      ctx.moveTo(81, y)
      ctx.lineTo(81 + Math.cos(pose.beat * Math.PI) * 8, y - 6)
      strokeOnly(ctx, 3, '#ffffff')
    }
    for (const y of [36, 46, 56]) {
      ctx.beginPath()
      ctx.moveTo(70, y)
      ctx.lineTo(92, y)
      strokeOnly(ctx, 3)
    }
    // 鼓出的屏幕
    roundRect(ctx, -94, -60, 146, 128, 34)
    fillStroke(ctx, '#102a43', LW)
    ctx.save()
    roundRect(ctx, -90, -56, 138, 120, 32)
    ctx.clip()
    // 滚动的雪花条
    const off = frac(pose.beat / 2) * 120
    ctx.globalAlpha = 0.25
    for (let i = 0; i < 4; i++) {
      const y = -56 + ((off + i * 30) % 120)
      ctx.fillStyle = '#8be9ff'
      ctx.fillRect(-90, y, 138, 6)
    }
    ctx.globalAlpha = 1
    // 屏幕脸：发光线条
    for (const s of [-1, 1]) {
      if (pose.blink > 0.5) {
        ctx.beginPath()
        ctx.moveTo(-21 + s * 26 - 12, -8)
        ctx.lineTo(-21 + s * 26 + 12, -8)
      } else {
        ctx.beginPath()
        ctx.moveTo(-21 + s * 26 - 12, -2)
        ctx.lineTo(-21 + s * 26, -16)
        ctx.lineTo(-21 + s * 26 + 12, -2)
      }
      neonStroke(ctx, CRT_GLOW, 6)
    }
    ctx.beginPath()
    ctx.arc(-21, 14, 22, Math.PI * 0.15, Math.PI * 0.85)
    neonStroke(ctx, CRT_GLOW, 6)
    ctx.restore()
    // 玻璃反光
    ctx.beginPath()
    ctx.moveTo(-76, -30)
    ctx.quadraticCurveTo(-74, -48, -54, -48)
    strokeOnly(ctx, 5, 'rgba(255,255,255,0.6)')
  },
  drawBody(ctx, pose) {
    hoodieBody(ctx, pose, '#ff8c42', '#2b2d42')
  },
}

// —— 赛博机器人（原有 id robot）——
const GUNMETAL = '#3b4252'
const MAGENTA = '#ff3fa4'
const CYAN = '#3fe0ff'

export const robot: CharacterDef<'robot'> = {
  id: 'robot',
  name: 'Cyber Bot',
  category: 'cyber',
  color: '#5b6478',
  drawHead(ctx, pose) {
    // 侧面散热片
    for (const s of [-1, 1]) {
      poly(ctx, [
        [s * 86, -40],
        [s * 112, -26],
        [s * 112, 26],
        [s * 86, 40],
      ])
      fillStroke(ctx, '#2b2f3a', LW)
      for (const y of [-12, 0, 12]) {
        ctx.beginPath()
        ctx.moveTo(s * 94, y)
        ctx.lineTo(s * 106, y)
        strokeOnly(ctx, 3, CYAN)
      }
    }
    // 棱角分明的头盔
    poly(ctx, [
      [-60, -88],
      [60, -88],
      [92, -50],
      [88, 40],
      [44, 82],
      [-44, 82],
      [-88, 40],
      [-92, -50],
    ])
    fillStroke(ctx, GUNMETAL, LW)
    // 头顶一道亮边
    poly(ctx, [
      [-50, -80],
      [50, -80],
      [70, -60],
      [-70, -60],
    ])
    fillOnly(ctx, '#5b6478')
    // 护目镜条，一个亮点随拍来回扫
    roundRect(ctx, -80, -30, 160, 44, 18)
    fillStroke(ctx, '#11131a', LW)
    const scan = Math.cos(Math.PI * pose.beat) * 56
    if (pose.blink <= 0.5) {
      roundRect(ctx, -66, -16, 132, 16, 8)
      ctx.globalAlpha = 0.35
      fillOnly(ctx, MAGENTA)
      ctx.globalAlpha = 1
      ellipse(ctx, scan, -8, 16, 9)
      fillOnly(ctx, MAGENTA)
      ellipse(ctx, scan, -8, 7, 4)
      fillOnly(ctx, '#ffd6ef')
    } else {
      ctx.beginPath()
      ctx.moveTo(-60, -8)
      ctx.lineTo(60, -8)
      strokeOnly(ctx, 4, MAGENTA)
    }
    // 格栅嘴
    for (const x of [-24, -8, 8, 24]) {
      roundRect(ctx, x - 4, 38, 8, 24, 3)
      fillOnly(ctx, CYAN)
    }
    ctx.beginPath()
    ctx.moveTo(-70, 30)
    ctx.lineTo(-44, 56)
    neonStroke(ctx, CYAN, 3)
  },
  drawBody(ctx, pose) {
    for (const s of [-1, 1]) {
      poly(ctx, [
        [s * 16, 110],
        [s * 52, 110],
        [s * 58, FEET_Y],
        [s * 10, FEET_Y],
      ])
      fillStroke(ctx, '#2b2f3a', LW)
    }
    for (const side of [-1, 1] as const) {
      ctx.save()
      ctx.translate(side * 64, 10)
      ctx.rotate(-side * (0.4 + pose.arm))
      poly(ctx, [
        [-12, 0],
        [12, 0],
        [16, 66],
        [-16, 66],
      ])
      fillStroke(ctx, GUNMETAL, LW)
      ctx.beginPath()
      ctx.moveTo(0, 8)
      ctx.lineTo(0, 56)
      neonStroke(ctx, CYAN, 3)
      roundRect(ctx, -14, 66, 28, 22, 6)
      fillStroke(ctx, '#2b2f3a', LW)
      ctx.restore()
    }
    roundRect(ctx, -20, -28, 40, 30, 4)
    fillStroke(ctx, '#2b2f3a', LW)
    poly(ctx, [
      [-66, 0],
      [66, 0],
      [52, 120],
      [-52, 120],
    ])
    fillStroke(ctx, GUNMETAL, LW)
    // 胸口的能量核心，拍上最亮
    const glow = 0.4 + 0.6 * (1 - frac(pose.beat)) ** 2
    ctx.globalAlpha = glow
    ellipse(ctx, 0, 50, 22, 22)
    fillOnly(ctx, MAGENTA)
    ctx.globalAlpha = 1
    ellipse(ctx, 0, 50, 22, 22)
    strokeOnly(ctx, LW)
    ellipse(ctx, 0, 50, 9, 9)
    fillOnly(ctx, '#ffd6ef')
    for (const s of [-1, 1]) {
      ctx.beginPath()
      ctx.moveTo(s * 30, 20)
      ctx.lineTo(s * 44, 30)
      ctx.lineTo(s * 44, 96)
      neonStroke(ctx, CYAN, 3)
    }
  },
}

// —— 宇航员 ——
const SUIT = '#f4f6fb'
const VISOR = '#ffb347'

export const astronaut: CharacterDef<'astronaut'> = {
  id: 'astronaut',
  name: 'Astronaut',
  category: 'cyber',
  color: '#f4f6fb',
  drawHead(ctx, pose) {
    // 头顶天线，信号灯每拍闪一下
    ctx.beginPath()
    ctx.moveTo(52, -78)
    ctx.lineTo(64, -112)
    strokeOnly(ctx, LW)
    const on = frac(pose.beat) < 0.3
    ellipse(ctx, 64, -116, 9, 9)
    fillStroke(ctx, on ? '#ff4f4f' : '#7a2a2a', 4)
    if (on) {
      ellipse(ctx, 64, -116, 18, 18)
      ctx.globalAlpha = 0.3
      fillOnly(ctx, '#ff4f4f')
      ctx.globalAlpha = 1
    }
    ellipse(ctx, 0, 0, 98, 92)
    fillStroke(ctx, SUIT, LW)
    // 头盔侧边的圆扣
    for (const s of [-1, 1]) {
      ellipse(ctx, s * 96, 6, 14, 24)
      fillStroke(ctx, '#b8c2d6', LW)
    }
    // 面罩
    roundRect(ctx, -72, -54, 144, 110, 50)
    fillStroke(ctx, '#1b2a4a', LW)
    ctx.save()
    roundRect(ctx, -68, -50, 136, 102, 46)
    ctx.clip()
    // 面罩里隐约的脸
    for (const s of [-1, 1]) {
      if (pose.blink > 0.5) {
        ctx.beginPath()
        ctx.moveTo(s * 28 - 9, -2)
        ctx.lineTo(s * 28 + 9, -2)
        strokeOnly(ctx, 5, '#ffffff')
      } else {
        ellipse(ctx, s * 28, -2, 8, 10)
        fillOnly(ctx, '#ffffff')
      }
    }
    ctx.beginPath()
    ctx.arc(0, 18, 14, Math.PI * 0.2, Math.PI * 0.8)
    strokeOnly(ctx, 5, '#ffffff')
    // 金色反光弧与星星
    ctx.globalAlpha = 0.55
    ctx.beginPath()
    ctx.moveTo(-60, -10)
    ctx.quadraticCurveTo(-56, -44, -16, -46)
    strokeOnly(ctx, 10, VISOR)
    ctx.globalAlpha = 1
    for (const [x, y, r] of [
      [40, -30, 3],
      [52, 20, 2],
      [-40, 34, 2.5],
    ] as const) {
      ellipse(ctx, x, y, r * (1 + 0.5 * wave(pose.beat, 2)), r)
      fillOnly(ctx, '#ffffff')
    }
    ctx.restore()
  },
  drawBody(ctx, pose) {
    // 背包
    roundRect(ctx, -70, -10, 140, 110, 20)
    fillStroke(ctx, '#b8c2d6', LW)
    for (const s of [-1, 1]) {
      ellipse(ctx, s * 30, FEET_Y - 12, 30, 16)
      fillStroke(ctx, '#b8c2d6', LW)
      roundRect(ctx, s * 30 - 24, 100, 48, 38, 16)
      fillStroke(ctx, SUIT, LW)
    }
    for (const side of [-1, 1] as const) {
      ctx.save()
      ctx.translate(side * 56, 16)
      ctx.rotate(-side * (0.55 + pose.arm))
      roundRect(ctx, -18, 0, 36, 66, 18)
      fillStroke(ctx, SUIT, LW)
      roundRect(ctx, -18, 30, 36, 10, 4)
      fillOnly(ctx, '#ff8c42')
      ellipse(ctx, 0, 74, 18, 16)
      fillStroke(ctx, '#b8c2d6', LW)
      ctx.restore()
    }
    roundRect(ctx, -56, -26, 112, 140, 40)
    fillStroke(ctx, SUIT, LW)
    // 胸前控制面板，三颗灯轮流亮
    roundRect(ctx, -30, 24, 60, 40, 8)
    fillStroke(ctx, '#dfe5f0', 4)
    const lit = Math.floor(frac(pose.beat / 2) * 4) % 3
    ;['#ff4f4f', '#ffd23f', '#3fe0a0'].forEach((c, i) => {
      ellipse(ctx, -16 + i * 16, 38, 5, 5)
      ctx.globalAlpha = i === lit ? 1 : 0.35
      fillOnly(ctx, c)
      ctx.globalAlpha = 1
    })
    roundRect(ctx, -20, 50, 40, 6, 3)
    fillOnly(ctx, '#3a86ff')
  },
}

// —— 戴耳机的锐舞骷髅 ——
const BONE = '#f5f0e6'
const PHONES = '#8a5cff'

export const raveSkull: CharacterDef<'rave-skull'> = {
  id: 'rave-skull',
  name: 'Rave Skull',
  category: 'cyber',
  color: PHONES,
  drawHead(ctx, pose, view) {
    // 头梁
    ctx.beginPath()
    ctx.arc(0, -4, 100, Math.PI * 1.08, Math.PI * 1.92)
    strokeOnly(ctx, 22)
    ctx.beginPath()
    ctx.arc(0, -4, 100, Math.PI * 1.08, Math.PI * 1.92)
    strokeOnly(ctx, 12, PHONES)
    // 颅骨
    ctx.beginPath()
    ctx.moveTo(-80, 10)
    ctx.bezierCurveTo(-96, -100, 96, -100, 80, 10)
    ctx.bezierCurveTo(76, 34, 56, 40, 50, 52)
    ctx.lineTo(-50, 52)
    ctx.bezierCurveTo(-56, 40, -76, 34, -80, 10)
    ctx.closePath()
    fillStroke(ctx, BONE, LW)
    // 下颌每拍张合一次
    const jaw = 10 * (1 - frac(pose.beat)) ** 2
    roundRect(ctx, -40, 44 + jaw, 80, 34, 12)
    fillStroke(ctx, BONE, LW)
    for (const x of [-20, 0, 20]) {
      ctx.beginPath()
      ctx.moveTo(x, 44 + jaw)
      ctx.lineTo(x, 60 + jaw)
      strokeOnly(ctx, 4)
    }
    for (const x of [-24, -8, 8, 24]) {
      ctx.beginPath()
      ctx.moveTo(x, 40)
      ctx.lineTo(x, 52)
      strokeOnly(ctx, 4)
    }
    // 眼窝里的粉色光点
    for (const s of [-1, 1]) {
      ellipse(ctx, s * 34, -6, 24, 22)
      fillOnly(ctx, INK)
      if (pose.blink <= 0.5) {
        ellipse(ctx, s * 34, -6, 9, 9)
        ctx.globalAlpha = 0.4
        fillOnly(ctx, MAGENTA)
        ctx.globalAlpha = 1
        ellipse(ctx, s * 34, -6, 5, 5)
        fillOnly(ctx, '#ffd6ef')
      }
    }
    poly(ctx, [
      [0, 14],
      [-9, 30],
      [9, 30],
    ])
    fillOnly(ctx, INK)
    // 大耳罩
    for (const s of [-1, 1]) {
      roundRect(ctx, s * 96 - 22, -30, 44, 70, 18)
      fillStroke(ctx, PHONES, LW)
      roundRect(ctx, s * 96 - 12, -18, 24, 46, 10)
      fillOnly(ctx, '#2b2d42')
      ctx.beginPath()
      ctx.moveTo(s * 96, -12)
      ctx.lineTo(s * 96, 22)
      neonStroke(ctx, CYAN, 3)
    }
    // 音符从耳机里冒出来，2 拍一循环；小头像里只剩一个点，不画
    if (view === 'face') return
    const q = frac(pose.beat / 2)
    ctx.save()
    ctx.globalAlpha = 1 - q
    ctx.translate(126 + q * 20, -40 - q * 50)
    ellipse(ctx, 0, 0, 8, 6, -0.4)
    fillOnly(ctx, CYAN)
    ctx.beginPath()
    ctx.moveTo(6, -2)
    ctx.lineTo(6, -26)
    ctx.lineTo(18, -20)
    strokeOnly(ctx, 4, CYAN)
    ctx.restore()
  },
  drawBody(ctx, pose) {
    hoodieBody(ctx, pose, '#22223b', MAGENTA, '#22223b')
    // 卫衣上的肋骨印花
    for (let i = 0; i < 3; i++) {
      const y = 14 + i * 16
      ctx.beginPath()
      ctx.moveTo(-26 + i * 3, y)
      ctx.quadraticCurveTo(0, y - 8, 26 - i * 3, y)
      strokeOnly(ctx, 5, BONE)
    }
    ctx.beginPath()
    ctx.moveTo(0, 4)
    ctx.lineTo(0, 52)
    strokeOnly(ctx, 5, BONE)
  },
}
