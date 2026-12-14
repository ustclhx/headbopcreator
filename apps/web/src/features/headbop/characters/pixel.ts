// Pixel & Retro：全部用方块栅格画，没有矢量描边；动作按拍切换帧（两帧走路、羽毛左右跳、屏幕闪烁）。
import {
  type CharacterDef,
  FEET_Y,
  fillOnly,
  fillStroke,
  frac,
  hoseLimbs,
  INK,
  type Pen,
  pixels,
  roundRect,
  strokeOnly,
} from './pen.ts'

/** 左半边镜像成完整一行（偶数宽） */
function mirror(half: readonly string[]): string[] {
  return half.map((r) => r + [...r].reverse().join(''))
}

/** 每拍换一帧：0 / 1 交替，2 拍一循环 */
function frame(beat: number) {
  return ((Math.floor(beat) % 2) + 2) % 2
}

/** 像素手臂：以肩为轴转动 */
function pixelArm(
  ctx: Pen,
  side: 1 | -1,
  x: number,
  y: number,
  angle: number,
  rows: readonly string[],
  size: number,
  pal: Readonly<Record<string, string>>,
) {
  ctx.save()
  ctx.translate(side * x, y)
  ctx.rotate(-side * angle)
  ctx.scale(side, 1)
  pixels(ctx, rows, size, pal, -size, 0)
  ctx.restore()
}

// —— 像素骑士 ——
const KNIGHT: Record<string, string> = {
  k: INK,
  s: '#c3cede',
  w: '#ffffff',
  d: '#7d8aa3',
  y: '#ffd23f',
  r: '#e8423f',
  e: '#fff6a8',
}

const KNIGHT_HELM = (blink: boolean) =>
  mirror([
    '....kkkk',
    '..kkwsss',
    '.kwsssss',
    '.kssssss',
    'ksssssyy',
    'ksssssyy',
    'kkkkkkkk',
    blink ? 'kdkkkkkk' : 'kdkeekkk',
    'kkkkkkkk',
    'kssdsdss',
    'kssdsdss',
    '.ksssssd',
    '..kkkkkk',
  ])

const KNIGHT_PLUME = ['..rr..', '.rrrr.', 'rrrrr.', '.rrr..', '..r...']

export const pixelKnight: CharacterDef<'pixel-knight'> = {
  id: 'pixel-knight',
  name: 'Pixel Knight',
  category: 'pixel',
  color: '#c3cede',
  drawHead(ctx, pose) {
    const px = 12
    // 羽饰每拍左右跳一格
    pixels(ctx, KNIGHT_PLUME, px, KNIGHT, -3 * px + (frame(pose.beat) ? px : -px), -12.5 * px)
    pixels(ctx, KNIGHT_HELM(pose.blink > 0.5), px, KNIGHT, -8 * px, -7.5 * px)
  },
  drawBody(ctx, pose) {
    const px = 12
    const arm = ['kkk', 'ksk', 'ksk', 'ksk', 'kdk', 'kkk']
    // 右手持剑
    ctx.save()
    ctx.translate(58, 14)
    ctx.rotate(-0.35 - pose.arm)
    pixels(ctx, arm, px, KNIGHT, -px, 0)
    pixels(ctx, ['..w..', '..w..', '..w..', '..w..', '.kwk.', 'yyyyy', '..d..'], 8, KNIGHT, -20, -6)
    ctx.restore()
    // 左手持盾
    ctx.save()
    ctx.translate(-58, 14)
    ctx.rotate(0.35 + pose.arm)
    pixels(ctx, arm, px, KNIGHT, -2 * px, 0)
    pixels(
      ctx,
      ['kkkkkk', 'kryyrk', 'kyrryk', 'kryyrk', '.krrk.', '..kk..'],
      px,
      KNIGHT,
      -4.5 * px,
      2 * px,
    )
    ctx.restore()
    pixels(
      ctx,
      mirror([
        '...kkk',
        '...kdd',
        '..kkkk',
        '.kssss',
        'kwssss',
        'ksssyy',
        'ksssyr',
        'ksssyy',
        'kdssss',
        'kkkkkk',
        '.kssss',
        '.kssk.',
        '.kssk.',
        '.kssk.',
        'kkdddk',
      ]),
      px,
      KNIGHT,
      -6 * px,
      FEET_Y - 15 * px,
    )
  },
}

// —— 像素猫 ——
const PCAT: Record<string, string> = {
  k: INK,
  g: '#9aa3d4',
  l: '#c7cdf0',
  p: '#ff9db8',
  n: '#ff6b8f',
  w: '#ffffff',
}

const PCAT_HEAD = (blink: boolean) =>
  mirror([
    '.k......',
    'kpk.....',
    'kppk....',
    'kgggkkkk',
    'kglggggg',
    'kggggggg',
    blink ? 'kggggggg' : 'kggkwggg',
    blink ? 'kggkkkgg' : 'kggkkggg',
    'kpgggggg',
    'kggggggn',
    'kgggggkg',
    'kggggggk',
    '.kgggggg',
    '..kkkkkk',
  ])

export const pixelCat: CharacterDef<'pixel-cat'> = {
  id: 'pixel-cat',
  name: 'Pixel Cat',
  category: 'pixel',
  color: '#9aa3d4',
  drawHead(ctx, pose) {
    const px = 12
    pixels(ctx, PCAT_HEAD(pose.blink > 0.5), px, PCAT, -8 * px, -8 * px)
    // 像素胡须
    for (const s of [-1, 1]) {
      for (const dy of [0, 2]) {
        ctx.fillStyle = INK
        ctx.fillRect(s > 0 ? 8 * px : -10 * px, (1 + dy) * px, 2 * px, px * 0.6)
      }
    }
  },
  drawBody(ctx, pose) {
    const px = 12
    // 尾巴：两帧，拍上竖起、拍间弯下
    const tail = frame(pose.beat)
      ? ['...kk', '..kgk', '..kgk', '.kgk.', 'kgk..']
      : ['.....', 'kkk..', 'kggkk', '.kkggk', '...kk']
    pixels(ctx, tail, px, PCAT, 4 * px, 5 * px)
    const arm = ['kk', 'gk', 'gk', 'gk', 'wk']
    pixelArm(ctx, 1, 50, 30, 0.4 + pose.arm, arm, px, PCAT)
    pixelArm(ctx, -1, 50, 30, 0.4 + pose.arm, arm, px, PCAT)
    pixels(
      ctx,
      mirror([
        '...kkk',
        '...kgg',
        '..kkgg',
        '.kgggg',
        'kggggl',
        'kgglll',
        'kgglll',
        'kgglll',
        'kgglll',
        'kggggl',
        '.kgggg',
        '.kgk.k',
        '.kgk.k',
        '.kwk.k',
        '.kkk..',
      ]),
      px,
      PCAT,
      -6 * px,
      FEET_Y - 15 * px,
    )
  },
}

// —— 掌机屏幕脸 ——
const SHELL = '#2ec4b6'
const SCREEN = '#c9f27a'
const SCREEN_INK = '#2f4a1c'

export const handheld: CharacterDef<'handheld'> = {
  id: 'handheld',
  name: 'Retro Handheld',
  category: 'pixel',
  color: SHELL,
  faceBox: [-125, -150, 250],
  drawHead(ctx, pose) {
    roundRect(ctx, -78, -112, 156, 204, 22)
    fillStroke(ctx, SHELL, 6)
    // 右下角大圆角：掌机的经典轮廓
    roundRect(ctx, -60, -94, 120, 96, 10)
    fillStroke(ctx, '#1b3a4b', 5)
    roundRect(ctx, -48, -82, 96, 72, 4)
    fillOnly(ctx, SCREEN)
    // 屏幕上的像素脸：拍上张嘴
    const px = 6
    const open = frac(pose.beat) < 0.25
    const face = [
      '................',
      blink(pose.blink) ? '..kkkk....kkkk..' : '..kk.k....kk.k..',
      blink(pose.blink) ? '................' : '..kkkk....kkkk..',
      '..kkk......kkk..',
      '................',
      '................',
      open ? '......kkkk......' : '.....k....k.....',
      open ? '.....k....k.....' : '......kkkk......',
      open ? '......kkkk......' : '................',
    ]
    pixels(ctx, face, px, { k: SCREEN_INK }, -48, -72)
    // 扫描线
    ctx.globalAlpha = 0.12
    for (let y = -80; y < -10; y += 6) {
      ctx.fillStyle = SCREEN_INK
      ctx.fillRect(-48, y + (frame(pose.beat) ? 3 : 0), 96, 2)
    }
    ctx.globalAlpha = 1
    // 十字键与按钮
    ctx.fillStyle = INK
    ctx.fillRect(-52, 36, 36, 12)
    ctx.fillRect(-40, 24, 12, 36)
    for (const [x, y] of [
      [26, 46],
      [48, 30],
    ] as const) {
      ctx.beginPath()
      ctx.arc(x, y, 11, 0, Math.PI * 2)
      fillStroke(ctx, '#ff6b5e', 4)
    }
    for (const x of [-14, 6]) {
      roundRect(ctx, x, 72, 14, 5, 2)
      fillOnly(ctx, '#1b3a4b')
    }
  },
  drawBody(ctx, pose) {
    hoseLimbs(ctx, pose, '#ff6b5e', 10)
    // 一小截连接线当脖子
    ctx.beginPath()
    ctx.moveTo(0, -10)
    ctx.quadraticCurveTo(14, 20, 0, 50)
    strokeOnly(ctx, 8)
    roundRect(ctx, -30, 40, 60, 40, 12)
    fillStroke(ctx, SHELL, 5)
  },
}

function blink(b: number) {
  return b > 0.5
}

// —— 街机外星人（原有 id alien）——
const ALIEN: Record<string, string> = {
  k: INK,
  p: '#a46bff',
  q: '#7d45e0',
  l: '#b8ff4a',
  w: '#ffffff',
}

const ALIEN_HEAD = (closed: boolean) =>
  mirror([
    '..ll....',
    '..ll....',
    '...k....',
    '....kkkk',
    '..kkpppp',
    '.kpppppp',
    closed ? '.kpppppp' : '.kppwwww',
    closed ? 'kpppqqqq' : 'kppwwwll',
    closed ? 'kpppkkkk' : 'kppwwlkk',
    closed ? 'kppppppp' : 'kppwwlkw',
    closed ? 'kppppppp' : 'kppwwwll',
    closed ? '.kpppppp' : '.kppwwww',
    '.kpppppp',
    'kpqppkkk',
    '.kpppppp',
    '..kkkkkk',
  ])

export const alien: CharacterDef<'alien'> = {
  id: 'alien',
  name: 'Arcade Alien',
  category: 'pixel',
  color: '#a46bff',
  drawHead(ctx, pose) {
    const px = 12
    pixels(ctx, ALIEN_HEAD(pose.blink > 0.5), px, ALIEN, -8 * px, -9 * px)
  },
  drawBody(ctx, pose) {
    const px = 12
    const arm = ['kk', 'pk', 'pk', 'lk']
    pixelArm(ctx, 1, 46, 26, 0.7 + pose.arm, arm, px, ALIEN)
    pixelArm(ctx, -1, 46, 26, 0.7 + pose.arm, arm, px, ALIEN)
    // 触手两帧交替：经典街机两帧走路
    const legs = frame(pose.beat)
      ? ['kpk.kpk.kpk.', 'kpk.kpk.kpk.', '.kpk.kpk.kpk', '.kk..kk..kk.']
      : ['.kpk.kpk.kpk', '.kpk.kpk.kpk', 'kpk.kpk.kpk.', '.kk..kk..kk.']
    pixels(
      ctx,
      [
        ...mirror([
          '....kk',
          '....kp',
          '...kpp',
          '..kppp',
          '.kpppp',
          '.kpppp',
          'kppqqq',
          'kpqlll',
          'kppqqq',
          'kppppp',
          '.kpppp',
        ]),
        ...legs,
      ],
      px,
      ALIEN,
      -6 * px,
      FEET_Y - 15 * px,
    )
  },
}
