// 工作台设置与地址栏查询串互转：分享链接、预设链接和页面入口都经过这里归一化。
import { type CharacterId, resolveCharacterId } from './characters/index.ts'
import { BPM_MAX, BPM_MIN } from './content.ts'
import {
  BACKGROUNDS,
  type BackgroundId,
  RATIOS,
  type RatioId,
  SOLID_COLORS,
  STYLES,
  type StyleId,
} from './engine.ts'

// BPM 范围的单一来源在 content.ts（功能表与编辑器共用）
export { BPM_MAX, BPM_MIN }

export interface Settings {
  c: CharacterId
  s: StyleId
  bpm: number
  amp: number
  bg: BackgroundId
  bc: string
  r: RatioId
  top: string
  bot: string
  fx: boolean
  /** GIF 导出的长边像素：480 为原有尺寸，128 用于聊天表情 */
  gif: GifSize
}

/** GIF 长边可选的像素数；第一个是默认（与加这个选项之前的导出逐字节一致） */
export const GIF_SIZES = [480, 128] as const
export type GifSize = (typeof GIF_SIZES)[number]

/** 按长边缩放画布比例，保持宽高比 */
export function gifDimensions(canvas: { w: number; h: number }, longEdge: GifSize) {
  const scale = longEdge / Math.max(canvas.w, canvas.h)
  return { w: Math.round(canvas.w * scale), h: Math.round(canvas.h * scale) }
}

export const DEFAULTS: Settings = {
  c: 'shiba',
  s: 'classic',
  bpm: 120,
  amp: 1,
  bg: 'radial',
  bc: SOLID_COLORS[0],
  r: '1:1',
  top: '',
  bot: '',
  fx: false,
  gif: GIF_SIZES[0],
}

export function clamp(v: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, v))
}

export function parseSettings(searchStr: string): Settings {
  const q = new URLSearchParams(searchStr)
  const pick = <T extends string>(key: string, list: readonly T[], fallback: T): T => {
    const v = q.get(key)
    return v !== null && (list as readonly string[]).includes(v) ? (v as T) : fallback
  }
  const num = (key: string, fallback: number, lo: number, hi: number) => {
    const v = Number(q.get(key))
    return q.get(key) !== null && Number.isFinite(v) ? clamp(v, lo, hi) : fallback
  }
  const bc = q.get('bc')
  return {
    c: resolveCharacterId(q.get('c')) ?? DEFAULTS.c,
    s: pick(
      's',
      STYLES.map((x) => x.id),
      DEFAULTS.s,
    ),
    bpm: Math.round(num('bpm', DEFAULTS.bpm, BPM_MIN, BPM_MAX)),
    amp: Math.round(num('amp', DEFAULTS.amp, 0.2, 2) * 100) / 100,
    bg: pick(
      'bg',
      BACKGROUNDS.map((x) => x.id),
      DEFAULTS.bg,
    ),
    bc: bc && /^#[0-9a-f]{6}$/i.test(bc) ? bc.toLowerCase() : DEFAULTS.bc,
    r: pick(
      'r',
      RATIOS.map((x) => x.id),
      DEFAULTS.r,
    ),
    top: (q.get('top') ?? '').slice(0, 40),
    bot: (q.get('bot') ?? '').slice(0, 40),
    fx: q.get('fx') === '1',
    gif: GIF_SIZES.find((size) => String(size) === q.get('gif')) ?? DEFAULTS.gif,
  }
}

export function toQuery(s: Settings) {
  const q = new URLSearchParams()
  q.set('c', s.c)
  q.set('s', s.s)
  q.set('bpm', String(s.bpm))
  if (s.amp !== DEFAULTS.amp) q.set('amp', String(s.amp))
  q.set('bg', s.bg)
  if (s.bg === 'solid') q.set('bc', s.bc)
  if (s.r !== DEFAULTS.r) q.set('r', s.r)
  if (s.top) q.set('top', s.top)
  if (s.bot) q.set('bot', s.bot)
  if (s.fx) q.set('fx', '1')
  if (s.gif !== DEFAULTS.gif) q.set('gif', String(s.gif))
  return q.toString()
}

/**
 * 入口参数 mode=photo：打开工作台时直接切到「Your photo」（不弹文件选择框）。
 * 只在进入时读一次，不属于 Settings，也不写进分享链接与回写的地址。
 */
export const PHOTO_START_HREF = '/?mode=photo'

export function parseStartMode(searchStr: string): 'character' | 'photo' {
  return new URLSearchParams(searchStr).get('mode') === 'photo' ? 'photo' : 'character'
}

/**
 * 地址栏的新查询串是否只是本页刚写回去的参数。路由会把 history.replaceState 也当作地址变化通知页面，
 * 回写不能当成站内跳转处理，否则会把照片模式切回内置角色。按解析后的参数比较，不受查询串格式影响。
 */
export function isOwnQueryWrite(searchStr: string, written: string | null): boolean {
  return written !== null && toQuery(parseSettings(searchStr)) === written
}
