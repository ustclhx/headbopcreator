// 内置角色：6 个品类的原创矢量角色。头和身体分开画，头绕颈部旋转，与全部律动兼容。
// 每个品类一个文件；这里汇总注册、按品类分组，并负责整体姿态变换与"你的照片"头像。

import { bunny, capybara, cat, duck, frog, panda, shiba, sloth } from './animals.ts'
import { astronaut, crtTv, raveSkull, robot } from './cyber.ts'
import { ghost, rageDoodle, shadesDoodle, stickman } from './doodle.ts'
import { boba, burger, cactus, coffee, toast } from './food.ts'
import {
  type CategoryId,
  type CharacterDef,
  ellipse,
  FEET_Y,
  fillStroke,
  HEAD_OFFSET,
  type Pen,
  type Pose,
  roundRect,
} from './pen.ts'
import { alien, handheld, pixelCat, pixelKnight } from './pixel.ts'
import { flame, neonCloud, popFace, springSmile } from './pop.ts'

export type { CategoryId, CharacterDef, Pen, Pose } from './pen.ts'
export { FEET_Y, HEAD_OFFSET, INK, REST_POSE } from './pen.ts'

export const CATEGORIES: readonly { id: CategoryId; name: string; short: string }[] = [
  { id: 'animals', name: 'Animals', short: 'Animals' },
  { id: 'pixel', name: 'Pixel & Retro', short: 'Pixel' },
  { id: 'doodle', name: 'Doodle', short: 'Doodle' },
  { id: 'cyber', name: 'Cyber & Street', short: 'Cyber' },
  { id: 'food', name: 'Food & Things', short: 'Food' },
  { id: 'pop', name: 'Pop Shapes', short: 'Pop' },
]

// 顺序即界面顺序：按品类排，品类内先放常用的
export const CHARACTERS = [
  shiba,
  cat,
  capybara,
  frog,
  duck,
  sloth,
  panda,
  bunny,
  pixelKnight,
  pixelCat,
  handheld,
  alien,
  stickman,
  rageDoodle,
  shadesDoodle,
  ghost,
  crtTv,
  robot,
  astronaut,
  raveSkull,
  burger,
  toast,
  boba,
  coffee,
  cactus,
  popFace,
  springSmile,
  neonCloud,
  flame,
] as const

export type CharacterId = (typeof CHARACTERS)[number]['id']

export const CHARACTER_IDS: readonly CharacterId[] = CHARACTERS.map((c) => c.id)

/** 改过名的角色 id：旧分享链接里的 c 参数照常打开对应角色。用 Map，不会查到 constructor 之类的原型键 */
const RENAMED: ReadonlyMap<string, CharacterId> = new Map([
  ['smiley-ball', 'spring-smile'],
  ['dj-skull', 'rave-skull'],
])

/** 查询串里的角色值归一化成有效 id；未知值返回 null，由入口回到默认角色 */
export function resolveCharacterId(id: string | null): CharacterId | null {
  if (id === null) return null
  if ((CHARACTER_IDS as readonly string[]).includes(id)) return id as CharacterId
  return RENAMED.get(id) ?? null
}

export function getCharacter(id: string): CharacterDef<CharacterId> {
  return CHARACTERS.find((c) => c.id === id) ?? shiba
}

export function charactersIn(category: CategoryId): CharacterDef<CharacterId>[] {
  return CHARACTERS.filter((c) => c.category === category)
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

function drawPhotoHead(ctx: CanvasRenderingContext2D, photo: PhotoHead) {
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

/** 照片模式的卡通颈肩：短脖子加圆肩，T 恤色 */
function photoBodyShape(ctx: Pen) {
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
}

function drawPhotoBody(ctx: CanvasRenderingContext2D, pose: Pose) {
  photoBodyShape(ctx)
  ctx.save()
  ctx.translate(0, 80 + pose.arm * 10)
  ctx.fillStyle = '#ffffff'
  ctx.font = '700 34px system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('♪', 0, 0)
  ctx.restore()
}

/** 姿态变换：整体以脚底为锚压扁拉长与倾斜，头绕颈部旋转 */
function posed(ctx: Pen, pose: Pose, body: () => void, head: () => void) {
  ctx.save()
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.translate(0, FEET_Y)
  ctx.scale(pose.sx, pose.sy)
  ctx.translate(0, -FEET_Y + pose.bodyY)
  ctx.translate(0, FEET_Y)
  ctx.rotate(pose.bodyTilt)
  ctx.translate(0, -FEET_Y)
  body()
  ctx.save()
  ctx.translate(pose.headX, pose.headY)
  ctx.rotate(pose.tilt)
  ctx.translate(0, -HEAD_OFFSET)
  ctx.scale(pose.headSX, pose.headSY)
  head()
  ctx.restore()
  ctx.restore()
}

/** 只画内置角色（Canvas 或 SVG 录制器都可以） */
export function drawBuiltIn(ctx: Pen, id: CharacterId, pose: Pose) {
  const def = getCharacter(id)
  posed(
    ctx,
    pose,
    () => def.drawBody(ctx, pose),
    () => def.drawHead(ctx, pose),
  )
}

/**
 * 在当前变换下画角色：调用方把原点放在颈部（静止时），单位与本文件一致。
 */
export function drawCharacter(
  ctx: CanvasRenderingContext2D,
  id: CharacterId,
  pose: Pose,
  photo?: PhotoHead | null,
) {
  if (!photo) {
    drawBuiltIn(ctx, id, pose)
    return
  }
  posed(
    ctx,
    pose,
    () => {
      if (photo.body) drawPhotoBody(ctx, pose)
    },
    () => drawPhotoHead(ctx, photo),
  )
}

/** 只画轮廓用于量范围：内置角色照常画，照片头用同尺寸的椭圆代替 */
export function drawFigureOutline(
  ctx: Pen,
  id: CharacterId,
  pose: Pose,
  photo?: Pick<PhotoHead, 'shape' | 'outline' | 'body'> | null,
) {
  if (!photo) {
    drawBuiltIn(ctx, id, pose)
    return
  }
  const rx = (photo.shape === 'circle' ? PHOTO_R : PHOTO_R * 0.82) + (photo.outline ? 14 : 0)
  const ry = PHOTO_R + (photo.outline ? 14 : 0)
  posed(
    ctx,
    pose,
    () => {
      if (photo.body) photoBodyShape(ctx)
    },
    () => {
      ellipse(ctx, 0, 0, rx, ry)
      ctx.fill()
    },
  )
}
