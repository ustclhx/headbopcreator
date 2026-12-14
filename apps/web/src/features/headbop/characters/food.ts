// Food & Things：物件本身当头，橡皮管细手脚当身体；小动作是蒸汽、吸管里的珍珠、芝麻跳、开花。
import {
  type CharacterDef,
  ellipse,
  eyes,
  fillOnly,
  fillStroke,
  frac,
  hoseLimbs,
  INK,
  type Pen,
  roundRect,
  shades,
  smile,
  strokeOnly,
  wave,
} from './pen.ts'

const LW = 5

/** 冒热气：三缕 S 形蒸汽，2 拍里往上飘并淡出 */
function steam(ctx: Pen, x: number, y: number, beat: number) {
  for (let i = 0; i < 3; i++) {
    const q = frac(beat / 2 + i / 3)
    ctx.save()
    ctx.globalAlpha = Math.sin(q * Math.PI) * 0.9
    ctx.translate(x + (i - 1) * 26, y - q * 40)
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.bezierCurveTo(-12, -12, 12, -22, 0, -36)
    strokeOnly(ctx, 6, '#ffffff')
    ctx.restore()
  }
}

// —— 墨镜汉堡 ——
export const burger: CharacterDef<'burger'> = {
  id: 'burger',
  name: 'Cool Burger',
  category: 'food',
  color: '#f4a93c',
  drawHead(ctx, pose) {
    // 下层面包
    roundRect(ctx, -92, 40, 184, 44, 22)
    fillStroke(ctx, '#e39b3a', LW)
    // 肉饼
    roundRect(ctx, -100, 18, 200, 34, 17)
    fillStroke(ctx, '#7a4524', LW)
    // 芝士片：三角垂下来
    ctx.beginPath()
    ctx.moveTo(-96, 14)
    ctx.lineTo(96, 14)
    ctx.lineTo(70, 40)
    ctx.lineTo(50, 22)
    ctx.lineTo(10, 46)
    ctx.lineTo(-20, 22)
    ctx.lineTo(-60, 42)
    ctx.lineTo(-80, 22)
    ctx.closePath()
    fillStroke(ctx, '#ffd23f', LW)
    // 生菜波浪边
    ctx.beginPath()
    ctx.moveTo(-104, 12)
    for (let i = 0; i <= 10; i++) {
      const x = -104 + i * 20.8
      ctx.quadraticCurveTo(x - 10, i % 2 === 0 ? 0 : 26, x, 12)
    }
    ctx.lineTo(104, 4)
    ctx.lineTo(-104, 4)
    ctx.closePath()
    fillStroke(ctx, '#7ccf5a', LW)
    // 上层面包
    ctx.beginPath()
    ctx.moveTo(-96, 8)
    ctx.bezierCurveTo(-100, -96, 100, -96, 96, 8)
    ctx.closePath()
    fillStroke(ctx, '#f4a93c', LW)
    // 芝麻：每拍轻跳
    const hop = 4 * (1 - frac(pose.beat)) ** 3
    for (const [x, y, r] of [
      [-50, -46, 0.4],
      [-14, -62, -0.3],
      [24, -58, 0.5],
      [56, -38, -0.6],
      [-70, -16, 0.2],
    ] as const) {
      ellipse(ctx, x, y - hop, 7, 4, r)
      fillOnly(ctx, '#fff3dc')
    }
    shades(ctx, -18, 34, 56, 30)
    smile(ctx, 8, 18, 5)
  },
  drawBody(ctx, pose) {
    hoseLimbs(ctx, pose, '#e8423f', 10)
  },
}

// —— 微笑吐司 ——
export const toast: CharacterDef<'toast'> = {
  id: 'toast',
  name: 'Happy Toast',
  category: 'food',
  color: '#e0a060',
  drawHead(ctx, pose) {
    // 吐司轮廓：方底加两个鼓起的圆肩
    const shape = () => {
      ctx.beginPath()
      ctx.moveTo(-72, 86)
      ctx.lineTo(-72, -20)
      ctx.bezierCurveTo(-112, -30, -106, -98, -44, -96)
      ctx.quadraticCurveTo(0, -112, 44, -96)
      ctx.bezierCurveTo(106, -98, 112, -30, 72, -20)
      ctx.lineTo(72, 86)
      ctx.closePath()
    }
    shape()
    fillStroke(ctx, '#c47a3a', LW)
    ctx.save()
    ctx.translate(0, 4)
    ctx.scale(0.84, 0.86)
    shape()
    fillOnly(ctx, '#fbe3b0')
    ctx.restore()
    // 黄油块：每 2 拍慢慢化开一点再复原
    const melt = 0.5 + 0.5 * wave(pose.beat, 1)
    ctx.save()
    ctx.translate(30, -56)
    ctx.rotate(-0.2)
    roundRect(ctx, -20, -12, 40, 24 + melt * 6, 6)
    fillStroke(ctx, '#fff07a', 4)
    ellipse(ctx, 12, 14 + melt * 8, 6, 4 + melt * 4)
    fillOnly(ctx, '#fff07a')
    ctx.restore()
    eyes(ctx, 28, 0, 10, pose.blink)
    ctx.beginPath()
    ctx.moveTo(-22, 20)
    ctx.quadraticCurveTo(0, 50, 22, 20)
    ctx.closePath()
    fillStroke(ctx, '#ff6b6b', 4)
    for (const s of [-1, 1]) {
      ellipse(ctx, s * 50, 22, 12, 7)
      fillOnly(ctx, 'rgba(255,120,140,0.55)')
    }
  },
  drawBody(ctx, pose) {
    hoseLimbs(ctx, pose, '#3a86ff', 10)
  },
}

// —— 珍珠奶茶 ——
export const boba: CharacterDef<'boba'> = {
  id: 'boba',
  name: 'Boba Tea',
  category: 'food',
  color: '#d9a679',
  faceBox: [-125, -175, 270],
  drawHead(ctx, pose) {
    // 吸管斜插，珍珠沿吸管往上跑
    ctx.save()
    ctx.translate(22, -70)
    ctx.rotate(0.22)
    roundRect(ctx, -10, -84, 20, 110, 8)
    fillStroke(ctx, '#ff6b8f', LW)
    const q = frac(pose.beat / 2)
    for (let i = 0; i < 2; i++) {
      const y = 10 - ((q + i / 2) % 1) * 90
      ellipse(ctx, 0, y, 6, 6)
      fillOnly(ctx, '#3a2418')
    }
    ctx.restore()
    // 杯盖拱顶
    ctx.beginPath()
    ctx.moveTo(-80, -64)
    ctx.bezierCurveTo(-80, -110, 80, -110, 80, -64)
    ctx.closePath()
    fillStroke(ctx, '#f2f6ff', LW)
    roundRect(ctx, -88, -70, 176, 16, 8)
    fillStroke(ctx, '#f2f6ff', LW)
    // 杯身（上宽下窄）
    ctx.beginPath()
    ctx.moveTo(-80, -54)
    ctx.lineTo(80, -54)
    ctx.lineTo(64, 84)
    ctx.quadraticCurveTo(0, 96, -64, 84)
    ctx.closePath()
    fillStroke(ctx, '#e8c39e', LW)
    // 杯底的珍珠
    for (const [x, y] of [
      [-44, 66],
      [-20, 74],
      [6, 70],
      [30, 74],
      [50, 62],
      [-32, 50],
      [18, 52],
    ] as const) {
      ellipse(ctx, x, y + wave(pose.beat, 2, x) * 2, 10, 10)
      fillStroke(ctx, '#3a2418', 3)
    }
    // 杯套
    roundRect(ctx, -78, -24, 156, 30, 6)
    fillStroke(ctx, '#8ecae6', 4)
    eyes(ctx, 26, -10, 9, pose.blink)
    smile(ctx, 14, 12, 4)
    for (const s of [-1, 1]) {
      ellipse(ctx, s * 48, 0, 10, 6)
      fillOnly(ctx, 'rgba(255,120,140,0.6)')
    }
  },
  drawBody(ctx, pose) {
    hoseLimbs(ctx, pose, '#ff6b8f', 10)
  },
}

// —— 咖啡杯 ——
export const coffee: CharacterDef<'coffee'> = {
  id: 'coffee',
  name: 'Coffee Mug',
  category: 'food',
  color: '#ef476f',
  faceBox: [-130, -175, 270],
  drawHead(ctx, pose) {
    steam(ctx, -6, -78, pose.beat)
    // 杯把
    ctx.beginPath()
    ctx.arc(92, 2, 34, -Math.PI / 2, Math.PI / 2)
    strokeOnly(ctx, 26)
    ctx.beginPath()
    ctx.arc(92, 2, 34, -Math.PI / 2, Math.PI / 2)
    strokeOnly(ctx, 14, '#ef476f')
    roundRect(ctx, -92, -76, 184, 160, 28)
    fillStroke(ctx, '#ef476f', LW)
    // 杯口与咖啡
    ellipse(ctx, 0, -76, 92, 18)
    fillStroke(ctx, '#ffe1e8', LW)
    ellipse(ctx, 0, -74, 78, 12)
    fillOnly(ctx, '#6b3e26')
    // 拉花小爱心
    ctx.save()
    ctx.translate(0, -74)
    ctx.scale(1, 0.4)
    ctx.beginPath()
    ctx.moveTo(0, 10)
    ctx.bezierCurveTo(-26, -8, -10, -26, 0, -12)
    ctx.bezierCurveTo(10, -26, 26, -8, 0, 10)
    fillOnly(ctx, '#fff3dc')
    ctx.restore()
    // 白色波点
    for (const [x, y] of [
      [-64, -40],
      [60, 56],
      [-70, 60],
      [66, -36],
    ] as const) {
      ellipse(ctx, x, y, 8, 8)
      fillOnly(ctx, '#ffe1e8')
    }
    // 困困的眼睛：拍上睁大
    const wide = frac(pose.beat) < 0.2
    for (const s of [-1, 1]) {
      if (pose.blink > 0.5 || !wide) {
        ctx.beginPath()
        ctx.arc(s * 30, -4, 12, Math.PI * 0.1, Math.PI * 0.9)
        strokeOnly(ctx, 6)
      } else {
        ellipse(ctx, s * 30, -2, 10, 12)
        fillOnly(ctx, INK)
        ellipse(ctx, s * 30 + 3, -6, 4, 4)
        fillOnly(ctx, '#ffffff')
      }
    }
    ellipse(ctx, 0, 30, 12, wide ? 12 : 6)
    fillStroke(ctx, '#7a1f35', 4)
  },
  drawBody(ctx, pose) {
    hoseLimbs(ctx, pose, '#2b2d42', 10)
  },
}

// —— 仙人掌盆栽 ——
const CACTUS = '#4caf6a'

export const cactus: CharacterDef<'cactus'> = {
  id: 'cactus',
  name: 'Cactus Pal',
  category: 'food',
  color: CACTUS,
  faceBox: [-130, -175, 270],
  drawHead(ctx, pose) {
    // 两条小臂枝，随拍上下
    for (const s of [-1, 1]) {
      ctx.save()
      ctx.translate(s * 56, 0)
      ctx.rotate(s * 0.15 * wave(pose.beat, 2, s))
      ctx.beginPath()
      ctx.moveTo(0, 10)
      ctx.lineTo(s * 30, 10)
      ctx.quadraticCurveTo(s * 50, 10, s * 50, -10)
      ctx.lineTo(s * 50, -46)
      strokeOnly(ctx, 38)
      ctx.beginPath()
      ctx.moveTo(0, 10)
      ctx.lineTo(s * 30, 10)
      ctx.quadraticCurveTo(s * 50, 10, s * 50, -10)
      ctx.lineTo(s * 50, -46)
      strokeOnly(ctx, 28, CACTUS)
      ctx.restore()
    }
    roundRect(ctx, -60, -100, 120, 196, 60)
    fillStroke(ctx, CACTUS, LW)
    // 竖纹与刺
    for (const x of [-26, 26]) {
      ctx.beginPath()
      ctx.moveTo(x, -80)
      ctx.lineTo(x, 80)
      strokeOnly(ctx, 3, '#2f8a4c')
    }
    for (const [x, y] of [
      [-44, -60],
      [44, -40],
      [-44, 50],
      [44, 60],
      [0, -86],
    ] as const) {
      ctx.beginPath()
      ctx.moveTo(x - 5, y - 5)
      ctx.lineTo(x + 5, y + 5)
      ctx.moveTo(x + 5, y - 5)
      ctx.lineTo(x - 5, y + 5)
      strokeOnly(ctx, 3, '#fff3dc')
    }
    // 头顶小花：拍上张开
    const open = 1 + 0.25 * (1 - frac(pose.beat)) ** 2
    ctx.save()
    ctx.translate(0, -102)
    ctx.scale(open, open)
    for (let i = 0; i < 5; i++) {
      ctx.save()
      ctx.rotate((i * Math.PI * 2) / 5)
      ellipse(ctx, 0, -14, 9, 14)
      fillStroke(ctx, '#ff6bd6', 4)
      ctx.restore()
    }
    ellipse(ctx, 0, 0, 8, 8)
    fillStroke(ctx, '#ffd23f', 4)
    ctx.restore()
    eyes(ctx, 22, -10, 9, pose.blink)
    smile(ctx, 14, 12, 4)
    for (const s of [-1, 1]) {
      ellipse(ctx, s * 38, 8, 9, 5)
      fillOnly(ctx, 'rgba(255,120,140,0.6)')
    }
  },
  drawBody(ctx, pose) {
    hoseLimbs(ctx, pose, '#c8553d', 30)
    // 花盆
    ctx.beginPath()
    ctx.moveTo(-64, -20)
    ctx.lineTo(64, -20)
    ctx.lineTo(48, 70)
    ctx.lineTo(-48, 70)
    ctx.closePath()
    fillStroke(ctx, '#e07a5f', LW)
    roundRect(ctx, -72, -30, 144, 26, 8)
    fillStroke(ctx, '#c8553d', LW)
    ctx.beginPath()
    ctx.moveTo(-30, 36)
    ctx.lineTo(30, 36)
    strokeOnly(ctx, 4, '#fff3dc')
  },
}
