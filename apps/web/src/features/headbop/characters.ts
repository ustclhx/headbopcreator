// 10 个原创矢量角色的 Canvas 绘制：头和身体分开画，头绕颈部旋转。
// 坐标单位：颈部为原点，y 向下；头部局部坐标以头中心为原点，头中心在颈部上方 HEAD_OFFSET。
// Canvas 内部配色用常量（插画用色，不属于页面主题）。

export type CharacterId =
  | 'shiba'
  | 'cat'
  | 'frog'
  | 'robot'
  | 'duck'
  | 'alien'
  | 'panda'
  | 'ghost'
  | 'bunny'
  | 'capybara'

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
}

export const INK = '#2a1f3d'
const LINE = 6
const BLUSH = 'rgba(255,120,140,0.55)'
export const HEAD_OFFSET = 92
/** 脚底相对颈部的 y */
export const FEET_Y = 150

type Ctx = CanvasRenderingContext2D

interface CharacterDef {
  id: CharacterId
  name: string
  /** 缩略图与界面强调用的主色 */
  color: string
  body: string
  belly?: string
  drawHead: (ctx: Ctx, blink: number) => void
  /** 自定义身体（如幽灵） */
  drawBody?: (ctx: Ctx, pose: Pose) => void
}

function fillStroke(ctx: Ctx, fill: string, lw = LINE) {
  ctx.fillStyle = fill
  ctx.fill()
  ctx.lineWidth = lw
  ctx.strokeStyle = INK
  ctx.stroke()
}

function ellipse(ctx: Ctx, x: number, y: number, rx: number, ry: number, rot = 0) {
  ctx.beginPath()
  ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2)
}

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
}

function eye(ctx: Ctx, x: number, y: number, r: number, blink: number) {
  if (blink > 0.5) {
    ctx.beginPath()
    ctx.arc(x, y - r * 0.2, r * 0.9, Math.PI * 0.15, Math.PI * 0.85)
    ctx.lineWidth = LINE * 0.8
    ctx.strokeStyle = INK
    ctx.stroke()
    return
  }
  ellipse(ctx, x, y, r * 0.85, r)
  ctx.fillStyle = INK
  ctx.fill()
  ellipse(ctx, x + r * 0.3, y - r * 0.35, r * 0.32, r * 0.32)
  ctx.fillStyle = '#ffffff'
  ctx.fill()
}

function eyes(ctx: Ctx, dx: number, y: number, r: number, blink: number) {
  eye(ctx, -dx, y, r, blink)
  eye(ctx, dx, y, r, blink)
}

function blush(ctx: Ctx, dx: number, y: number, r = 11) {
  ctx.fillStyle = BLUSH
  ellipse(ctx, -dx, y, r * 1.3, r * 0.8)
  ctx.fill()
  ellipse(ctx, dx, y, r * 1.3, r * 0.8)
  ctx.fill()
}

function smile(ctx: Ctx, y: number, w: number) {
  ctx.beginPath()
  ctx.arc(0, y - w * 0.6, w, Math.PI * 0.2, Math.PI * 0.8)
  ctx.lineWidth = LINE * 0.8
  ctx.strokeStyle = INK
  ctx.lineCap = 'round'
  ctx.stroke()
}

function catMouth(ctx: Ctx, y: number, w: number) {
  ctx.beginPath()
  ctx.arc(-w / 2, y, w / 2, 0, Math.PI)
  ctx.moveTo(w, y)
  ctx.arc(w / 2, y, w / 2, 0, Math.PI)
  ctx.lineWidth = LINE * 0.75
  ctx.strokeStyle = INK
  ctx.lineCap = 'round'
  ctx.stroke()
}

function triEar(ctx: Ctx, side: 1 | -1, fill: string, inner: string, h = 70) {
  ctx.save()
  ctx.scale(side, 1)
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
  ctx.fillStyle = inner
  ctx.fill()
  ctx.restore()
}

/** 通用身体：圆润的躯干、两只小手和小脚 */
export function drawGenericBody(ctx: Ctx, pose: Pose, fill: string, belly?: string) {
  // 脚
  ellipse(ctx, -32, FEET_Y - 8, 24, 13)
  fillStroke(ctx, fill)
  ellipse(ctx, 32, FEET_Y - 8, 24, 13)
  fillStroke(ctx, fill)
  // 躯干
  ctx.beginPath()
  // 躯干顶端藏在头后面，头转动时颈部不露缝
  ctx.moveTo(-40, -30)
  ctx.bezierCurveTo(-66, 20, -76, 110, -58, 136)
  ctx.quadraticCurveTo(0, 156, 58, 136)
  ctx.bezierCurveTo(76, 110, 66, 20, 40, -30)
  ctx.closePath()
  fillStroke(ctx, fill)
  if (belly) {
    ellipse(ctx, 0, 92, 36, 38)
    ctx.fillStyle = belly
    ctx.fill()
  }
  // 手画在躯干外侧
  for (const side of [-1, 1] as const) {
    ctx.save()
    ctx.translate(side * 58, 44)
    ctx.rotate(side * (0.55 + pose.arm))
    ellipse(ctx, 0, 22, 14, 28)
    fillStroke(ctx, fill)
    ctx.restore()
  }
}

const shiba: CharacterDef = {
  id: 'shiba',
  name: 'Shiba',
  color: '#f2a541',
  body: '#f2a541',
  belly: '#fff3dc',
  drawHead(ctx, blink) {
    triEar(ctx, -1, '#f2a541', '#fff3dc', 60)
    triEar(ctx, 1, '#f2a541', '#fff3dc', 60)
    ellipse(ctx, 0, 0, 92, 80)
    fillStroke(ctx, '#f2a541')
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
    ctx.fillStyle = '#fff3dc'
    ctx.fill()
    ctx.restore()
    // 眉点
    ctx.fillStyle = '#fff3dc'
    ellipse(ctx, -30, -40, 10, 6)
    ctx.fill()
    ellipse(ctx, 30, -40, 10, 6)
    ctx.fill()
    eyes(ctx, 32, -14, 11, blink)
    ellipse(ctx, 0, 22, 12, 8)
    ctx.fillStyle = INK
    ctx.fill()
    catMouth(ctx, 32, 14)
    blush(ctx, 56, 18)
  },
}

const cat: CharacterDef = {
  id: 'cat',
  name: 'Ginger Cat',
  color: '#f7924a',
  body: '#f7924a',
  belly: '#fff0e0',
  drawHead(ctx, blink) {
    triEar(ctx, -1, '#f7924a', '#ffc2b0', 66)
    triEar(ctx, 1, '#f7924a', '#ffc2b0', 66)
    ellipse(ctx, 0, 4, 96, 78)
    fillStroke(ctx, '#f7924a')
    // 额头条纹
    ctx.strokeStyle = '#d9662a'
    ctx.lineWidth = 8
    ctx.lineCap = 'round'
    for (const x of [-18, 0, 18]) {
      ctx.beginPath()
      ctx.moveTo(x, -70)
      ctx.lineTo(x * 0.8, -48)
      ctx.stroke()
    }
    ellipse(ctx, 0, 34, 40, 26)
    ctx.fillStyle = '#fff0e0'
    ctx.fill()
    eyes(ctx, 36, -6, 12, blink)
    ctx.beginPath()
    ctx.moveTo(-8, 20)
    ctx.lineTo(8, 20)
    ctx.lineTo(0, 29)
    ctx.closePath()
    ctx.fillStyle = '#ff7a8a'
    ctx.fill()
    catMouth(ctx, 32, 12)
    // 胡须
    ctx.strokeStyle = INK
    ctx.lineWidth = 3
    for (const s of [-1, 1]) {
      for (const dy of [-4, 8]) {
        ctx.beginPath()
        ctx.moveTo(s * 52, 26 + dy)
        ctx.lineTo(s * 92, 20 + dy * 1.6)
        ctx.stroke()
      }
    }
    blush(ctx, 58, 14)
  },
}

const frog: CharacterDef = {
  id: 'frog',
  name: 'Frog',
  color: '#6cc65a',
  body: '#6cc65a',
  belly: '#e6f7c8',
  drawHead(ctx, blink) {
    // 眼泡
    for (const s of [-1, 1]) {
      ellipse(ctx, s * 44, -48, 34, 32)
      fillStroke(ctx, '#6cc65a')
    }
    ellipse(ctx, 0, 10, 100, 66)
    fillStroke(ctx, '#6cc65a')
    // 盖住眼泡与头的接缝
    ellipse(ctx, 0, 8, 96, 62)
    ctx.fillStyle = '#6cc65a'
    ctx.fill()
    for (const s of [-1, 1]) {
      ellipse(ctx, s * 44, -50, 22, 22)
      fillStroke(ctx, '#ffffff', 4)
      eye(ctx, s * 44, -48, 11, blink)
    }
    ctx.beginPath()
    ctx.arc(0, -4, 56, Math.PI * 0.2, Math.PI * 0.8)
    ctx.lineWidth = LINE
    ctx.strokeStyle = INK
    ctx.lineCap = 'round'
    ctx.stroke()
    blush(ctx, 66, 24, 12)
  },
}

const robot: CharacterDef = {
  id: 'robot',
  name: 'Retro Bot',
  color: '#8fb3cf',
  body: '#8fb3cf',
  drawHead(ctx, blink) {
    // 天线
    ctx.beginPath()
    ctx.moveTo(0, -72)
    ctx.lineTo(0, -108)
    ctx.lineWidth = LINE
    ctx.strokeStyle = INK
    ctx.stroke()
    ellipse(ctx, 0, -114, 13, 13)
    fillStroke(ctx, '#ff5d6c')
    // 耳朵螺栓
    for (const s of [-1, 1]) {
      roundRect(ctx, s * 96 - 12, -22, 24, 44, 8)
      fillStroke(ctx, '#f6c445')
    }
    roundRect(ctx, -92, -74, 184, 150, 34)
    fillStroke(ctx, '#8fb3cf')
    roundRect(ctx, -66, -48, 132, 92, 22)
    fillStroke(ctx, '#23314a', 5)
    ctx.fillStyle = '#5ef0ff'
    if (blink > 0.5) {
      roundRect(ctx, -44, -6, 28, 7, 3)
      ctx.fill()
      roundRect(ctx, 16, -6, 28, 7, 3)
      ctx.fill()
    } else {
      roundRect(ctx, -42, -24, 22, 30, 8)
      ctx.fill()
      roundRect(ctx, 20, -24, 22, 30, 8)
      ctx.fill()
    }
    ctx.beginPath()
    ctx.arc(0, 12, 18, Math.PI * 0.15, Math.PI * 0.85)
    ctx.lineWidth = 5
    ctx.strokeStyle = '#5ef0ff'
    ctx.stroke()
    blush(ctx, 72, 56, 9)
  },
  drawBody(ctx, pose) {
    ellipse(ctx, -32, FEET_Y - 8, 24, 12)
    fillStroke(ctx, '#6b8aa6')
    ellipse(ctx, 32, FEET_Y - 8, 24, 12)
    fillStroke(ctx, '#6b8aa6')
    for (const side of [-1, 1] as const) {
      ctx.save()
      ctx.translate(side * 58, 36)
      ctx.rotate(side * (0.45 + pose.arm))
      roundRect(ctx, -12, 0, 24, 56, 12)
      fillStroke(ctx, '#8fb3cf')
      ctx.restore()
    }
    roundRect(ctx, -20, -26, 40, 38, 6)
    fillStroke(ctx, '#6b8aa6')
    roundRect(ctx, -62, 6, 124, 132, 26)
    fillStroke(ctx, '#8fb3cf')
    roundRect(ctx, -36, 36, 72, 50, 12)
    fillStroke(ctx, '#23314a', 4)
    ctx.fillStyle = '#ff5d6c'
    ellipse(ctx, -16, 61, 8, 8)
    ctx.fill()
    ctx.fillStyle = '#f6c445'
    ellipse(ctx, 6, 61, 8, 8)
    ctx.fill()
    ctx.fillStyle = '#5ef0ff'
    ellipse(ctx, 26, 61, 5, 5)
    ctx.fill()
  },
}

const duck: CharacterDef = {
  id: 'duck',
  name: 'Duckling',
  color: '#ffd44a',
  body: '#ffd44a',
  drawHead(ctx, blink) {
    // 呆毛
    ctx.beginPath()
    ctx.moveTo(-4, -78)
    ctx.quadraticCurveTo(-20, -116, 6, -112)
    ctx.quadraticCurveTo(-6, -96, 10, -80)
    ctx.closePath()
    fillStroke(ctx, '#ffd44a')
    ellipse(ctx, 0, 0, 88, 84)
    fillStroke(ctx, '#ffd44a')
    eyes(ctx, 34, -16, 11, blink)
    // 嘴
    ellipse(ctx, 0, 26, 38, 16)
    fillStroke(ctx, '#ff9a3c')
    ctx.beginPath()
    ctx.moveTo(-34, 26)
    ctx.quadraticCurveTo(0, 34, 34, 26)
    ctx.lineWidth = 4
    ctx.strokeStyle = INK
    ctx.stroke()
    blush(ctx, 60, 14)
  },
  drawBody(ctx, pose) {
    for (const s of [-1, 1]) {
      ctx.beginPath()
      ctx.moveTo(s * 18, FEET_Y - 14)
      ctx.lineTo(s * 52, FEET_Y - 4)
      ctx.lineTo(s * 14, FEET_Y + 2)
      ctx.closePath()
      fillStroke(ctx, '#ff9a3c')
    }
    ellipse(ctx, 0, 70, 68, 80)
    fillStroke(ctx, '#ffd44a')
    for (const side of [-1, 1] as const) {
      ctx.save()
      ctx.translate(side * 62, 46)
      ctx.rotate(side * (0.9 + pose.arm))
      ellipse(ctx, 0, 20, 15, 32)
      fillStroke(ctx, '#ffc61f')
      ctx.restore()
    }
  },
}

const alien: CharacterDef = {
  id: 'alien',
  name: 'Alien',
  color: '#9be36b',
  body: '#9be36b',
  belly: '#d7f7bf',
  drawHead(ctx, blink) {
    for (const s of [-1, 1]) {
      ctx.beginPath()
      ctx.moveTo(s * 26, -82)
      ctx.quadraticCurveTo(s * 40, -120, s * 56, -128)
      ctx.lineWidth = LINE
      ctx.strokeStyle = INK
      ctx.stroke()
      ellipse(ctx, s * 58, -130, 11, 11)
      fillStroke(ctx, '#ff6bd6')
    }
    ctx.beginPath()
    ctx.moveTo(0, -92)
    ctx.bezierCurveTo(80, -92, 104, -20, 84, 20)
    ctx.bezierCurveTo(64, 66, 24, 80, 0, 80)
    ctx.bezierCurveTo(-24, 80, -64, 66, -84, 20)
    ctx.bezierCurveTo(-104, -20, -80, -92, 0, -92)
    ctx.closePath()
    fillStroke(ctx, '#9be36b')
    for (const s of [-1, 1]) {
      if (blink > 0.5) {
        ctx.beginPath()
        ctx.moveTo(s * 18, -4)
        ctx.lineTo(s * 58, -10)
        ctx.lineWidth = LINE
        ctx.strokeStyle = INK
        ctx.stroke()
      } else {
        ellipse(ctx, s * 38, -8, 22, 30, s * -0.5)
        ctx.fillStyle = INK
        ctx.fill()
        ellipse(ctx, s * 32 + 6, -20, 7, 9, s * -0.5)
        ctx.fillStyle = '#ffffff'
        ctx.fill()
      }
    }
    smile(ctx, 48, 14)
    blush(ctx, 58, 30, 9)
  },
}

const panda: CharacterDef = {
  id: 'panda',
  name: 'Panda',
  color: '#f4f4f4',
  body: '#2f2a36',
  belly: '#f7f7f7',
  drawHead(ctx, blink) {
    for (const s of [-1, 1]) {
      ellipse(ctx, s * 66, -60, 28, 28)
      fillStroke(ctx, '#2f2a36')
    }
    ellipse(ctx, 0, 0, 96, 82)
    fillStroke(ctx, '#ffffff')
    for (const s of [-1, 1]) {
      ellipse(ctx, s * 36, -6, 24, 30, s * 0.5)
      ctx.fillStyle = '#2f2a36'
      ctx.fill()
      if (blink > 0.5) {
        ctx.beginPath()
        ctx.arc(s * 36, -8, 9, Math.PI * 0.15, Math.PI * 0.85)
        ctx.lineWidth = 4
        ctx.strokeStyle = '#ffffff'
        ctx.stroke()
      } else {
        ellipse(ctx, s * 36, -8, 9, 10)
        ctx.fillStyle = '#ffffff'
        ctx.fill()
        ellipse(ctx, s * 38, -8, 5, 6)
        ctx.fillStyle = INK
        ctx.fill()
      }
    }
    ellipse(ctx, 0, 24, 13, 9)
    ctx.fillStyle = INK
    ctx.fill()
    catMouth(ctx, 34, 12)
    blush(ctx, 62, 26)
  },
}

const ghost: CharacterDef = {
  id: 'ghost',
  name: 'Ghostie',
  color: '#f3efff',
  body: '#f3efff',
  drawHead(ctx, blink) {
    ellipse(ctx, 0, 6, 88, 86)
    fillStroke(ctx, '#f3efff')
    eyes(ctx, 30, -4, 13, blink)
    ellipse(ctx, 0, 34, 12, 14)
    fillStroke(ctx, '#ff6b8f', 4)
    blush(ctx, 56, 22)
  },
  drawBody(ctx, pose) {
    // 飘带式身体，下摆随节拍摆动
    const w = pose.arm * 40
    ctx.beginPath()
    ctx.moveTo(-50, -40)
    ctx.bezierCurveTo(-70, 40, -64, 110, -54, 130)
    ctx.quadraticCurveTo(-36 + w * 0.3, 150, -20, 128)
    ctx.quadraticCurveTo(0 + w * 0.3, 156, 20, 128)
    ctx.quadraticCurveTo(36 + w * 0.3, 150, 54, 130)
    ctx.bezierCurveTo(64, 110, 70, 40, 50, -40)
    ctx.closePath()
    fillStroke(ctx, '#f3efff')
    for (const side of [-1, 1] as const) {
      ctx.save()
      ctx.translate(side * 60, 44)
      ctx.rotate(side * (0.9 + pose.arm))
      ellipse(ctx, 0, 18, 12, 24)
      fillStroke(ctx, '#f3efff')
      ctx.restore()
    }
  },
}

const bunny: CharacterDef = {
  id: 'bunny',
  name: 'Bunny',
  color: '#ffd6e4',
  body: '#fff4f8',
  belly: '#ffe3ee',
  drawHead(ctx, blink) {
    for (const s of [-1, 1]) {
      ellipse(ctx, s * 36, -110, 22, 62, s * 0.14)
      fillStroke(ctx, '#fff4f8')
      ellipse(ctx, s * 36, -104, 10, 44, s * 0.14)
      ctx.fillStyle = '#ffb3cc'
      ctx.fill()
    }
    ellipse(ctx, 0, 0, 90, 80)
    fillStroke(ctx, '#fff4f8')
    eyes(ctx, 34, -10, 11, blink)
    ctx.beginPath()
    ctx.moveTo(-8, 16)
    ctx.lineTo(8, 16)
    ctx.lineTo(0, 24)
    ctx.closePath()
    ctx.fillStyle = '#ff7a9c'
    ctx.fill()
    catMouth(ctx, 28, 11)
    // 门牙
    roundRect(ctx, -7, 32, 14, 12, 3)
    fillStroke(ctx, '#ffffff', 3)
    blush(ctx, 56, 18)
  },
}

const capybara: CharacterDef = {
  id: 'capybara',
  name: 'Capybara',
  color: '#b8865a',
  body: '#b8865a',
  belly: '#d2a67d',
  drawHead(ctx, blink) {
    for (const s of [-1, 1]) {
      ellipse(ctx, s * 64, -62, 16, 13)
      fillStroke(ctx, '#9c6e46')
    }
    roundRect(ctx, -86, -72, 172, 146, 58)
    fillStroke(ctx, '#b8865a')
    // 大鼻子
    roundRect(ctx, -56, 4, 112, 64, 30)
    fillStroke(ctx, '#9c6e46')
    ellipse(ctx, -18, 24, 7, 10)
    ctx.fillStyle = INK
    ctx.fill()
    ellipse(ctx, 18, 24, 7, 10)
    ctx.fill()
    ctx.beginPath()
    ctx.moveTo(-12, 50)
    ctx.quadraticCurveTo(0, 56, 12, 50)
    ctx.lineWidth = 4
    ctx.strokeStyle = INK
    ctx.stroke()
    // 半眯眼，淡定
    for (const s of [-1, 1]) {
      if (blink > 0.5) {
        ctx.beginPath()
        ctx.moveTo(s * 26, -22)
        ctx.lineTo(s * 50, -22)
        ctx.lineWidth = LINE * 0.8
        ctx.strokeStyle = INK
        ctx.stroke()
      } else {
        ctx.beginPath()
        ctx.arc(s * 38, -24, 11, 0, Math.PI)
        ctx.closePath()
        ctx.fillStyle = INK
        ctx.fill()
      }
    }
    blush(ctx, 66, 4, 10)
  },
}

export const CHARACTERS: readonly CharacterDef[] = [
  shiba,
  cat,
  frog,
  robot,
  duck,
  alien,
  panda,
  ghost,
  bunny,
  capybara,
]

export const CHARACTER_IDS = CHARACTERS.map((c) => c.id)

export function getCharacter(id: string): CharacterDef {
  return CHARACTERS.find((c) => c.id === id) ?? shiba
}

export interface PhotoHead {
  image: CanvasImageSource
  imgW: number
  imgH: number
  /** 裁剪形状：circle 正圆，oval 竖椭圆 */
  shape: 'circle' | 'oval'
  /** 图片在裁剪框内的偏移（相对裁剪框半径的比例） */
  offX: number
  offY: number
  zoom: number
  outline: boolean
  /** true：画卡通颈肩；false：纯悬浮头 */
  body: boolean
}

const PHOTO_R = 96

function drawPhotoHead(ctx: Ctx, photo: PhotoHead) {
  const rx = photo.shape === 'circle' ? PHOTO_R : PHOTO_R * 0.82
  const ry = PHOTO_R
  if (photo.outline) {
    ellipse(ctx, 0, 0, rx + 12, ry + 12)
    ctx.fillStyle = '#ffffff'
    ctx.fill()
    ctx.lineWidth = 4
    ctx.strokeStyle = 'rgba(42,31,61,0.25)'
    ctx.stroke()
  }
  ctx.save()
  ellipse(ctx, 0, 0, rx, ry)
  ctx.clip()
  // 图片按短边铺满裁剪框，再乘以缩放
  const cover = Math.max((rx * 2) / photo.imgW, (ry * 2) / photo.imgH) * photo.zoom
  const w = photo.imgW * cover
  const h = photo.imgH * cover
  ctx.drawImage(photo.image, -w / 2 + photo.offX * rx, -h / 2 + photo.offY * ry, w, h)
  ctx.restore()
}

function drawPhotoBody(ctx: Ctx, pose: Pose) {
  // 卡通颈肩：短脖子加圆肩，T 恤色
  roundRect(ctx, -22, -14, 44, 40, 14)
  fillStroke(ctx, '#f5c9a6')
  ctx.beginPath()
  ctx.moveTo(-40, 18)
  ctx.bezierCurveTo(-110, 24, -118, 80, -116, 140)
  ctx.lineTo(116, 140)
  ctx.bezierCurveTo(118, 80, 110, 24, 40, 18)
  ctx.quadraticCurveTo(0, 44, -40, 18)
  ctx.closePath()
  fillStroke(ctx, '#5b8cff')
  ctx.save()
  ctx.translate(0, 80 + pose.arm * 10)
  ctx.fillStyle = '#ffffff'
  ctx.font = '700 34px system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('♪', 0, 0)
  ctx.restore()
}

/**
 * 在当前变换下画角色：调用方把原点放在颈部（静止时），单位与本文件一致。
 */
export function drawCharacter(ctx: Ctx, id: CharacterId, pose: Pose, photo?: PhotoHead | null) {
  const def = getCharacter(id)
  ctx.save()
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  // 整体压扁拉长，以脚底为锚
  ctx.translate(0, FEET_Y)
  ctx.scale(pose.sx, pose.sy)
  ctx.translate(0, -FEET_Y + pose.bodyY)
  ctx.translate(0, FEET_Y)
  ctx.rotate(pose.bodyTilt)
  ctx.translate(0, -FEET_Y)

  const showBody = photo ? photo.body : true
  if (showBody) {
    if (photo) drawPhotoBody(ctx, pose)
    else if (def.drawBody) def.drawBody(ctx, pose)
    else drawGenericBody(ctx, pose, def.body, def.belly)
  }

  // 头：绕颈部旋转
  ctx.save()
  ctx.translate(pose.headX, pose.headY)
  ctx.rotate(pose.tilt)
  ctx.translate(0, -HEAD_OFFSET)
  ctx.scale(pose.headSX, pose.headSY)
  if (photo) drawPhotoHead(ctx, photo)
  else def.drawHead(ctx, pose.blink)
  ctx.restore()

  ctx.restore()
}
