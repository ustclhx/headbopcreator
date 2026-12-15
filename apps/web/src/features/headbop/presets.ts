import { CATEGORIES, type CategoryId, type CharacterId, getCharacter } from './characters/index.ts'
import type { BackgroundId, StyleId } from './engine.ts'

export interface Preset {
  id: string
  /** 预设带节拍闪光（fx=1） */
  fx: boolean
  name: string
  bpm: number
  style: StyleId
  character: CharacterId
  category: CategoryId
  background: BackgroundId
  /** 精选搭配：每个品类 2–3 张，首页按品类各取第一张 */
  featured: boolean
  href: string
}

/** 工作台带参数的地址：预设与示例画廊的「Open in Maker」共用同一种写法 */
export function makerHref(opts: {
  character: CharacterId
  style: StyleId
  bpm: number
  background: BackgroundId
  fx?: boolean
}): string {
  const { character, style, bpm, background, fx } = opts
  return `/?c=${character}&s=${style}&bpm=${bpm}&bg=${background}${fx ? '&fx=1' : ''}`
}

function preset(
  id: string,
  name: string,
  character: CharacterId,
  style: StyleId,
  bpm: number,
  background: BackgroundId,
  opts: { fx?: boolean; featured?: boolean } = {},
): Preset {
  return {
    id,
    name,
    bpm,
    style,
    character,
    category: getCharacter(character).category,
    background,
    featured: opts.featured ?? false,
    fx: opts.fx ?? false,
    href: makerHref({ character, style, bpm, background, fx: opts.fx ?? false }),
  }
}

const F = { featured: true } as const
const FX = { fx: true } as const

// 预设 id 会出现在外部链接里，已有的不改名；同一品类内精选在前
const LIST: Preset[] = [
  // Animals
  preset('shiba-classic', 'Shiba Side-Tilt', 'shiba', 'classic', 120, 'radial', F),
  preset('capy-vibe', 'Capybara Vibe', 'capybara', 'classic', 90, 'solid', F),
  preset('sloth-slow-jam', 'Sloth Slow Jam', 'sloth', 'groove', 76, 'gradient', F),
  preset('cat-snappy', 'Cat Beat Nod', 'cat', 'snappy', 128, 'gradient'),
  preset('frog-groove', 'Frog Groove', 'frog', 'groove', 95, 'solid'),
  preset('duck-bounce', 'Duck Bounce', 'duck', 'bounce', 120, 'radial'),
  preset('panda-chill', 'Panda Chill', 'panda', 'groove', 95, 'gradient'),
  preset('bunny-hyper', 'Bunny Hyper', 'bunny', 'bounce', 160, 'gradient', FX),
  preset('shiba-sticker', 'Shiba Sticker', 'shiba', 'snappy', 120, 'transparent'),
  preset('cat-jam', 'Cat Party', 'cat', 'double', 150, 'radial', FX),
  preset('frog-hyper', 'Frog Hyper', 'frog', 'double', 170, 'grid'),
  // Pixel & Retro
  preset('knight-chiptune', 'Chiptune Knight', 'pixel-knight', 'snappy', 140, 'grid', F),
  preset('alien-phonk', 'Alien Phonk', 'alien', 'snappy', 135, 'grid', F),
  preset('pixel-cat-hop', 'Pixel Cat Hop', 'pixel-cat', 'bounce', 128, 'solid', F),
  preset('handheld-boop', 'Handheld Boop', 'handheld', 'double', 150, 'radial'),
  // Doodle
  preset('stick-dance', 'Stick Buddy Dance', 'stickman', 'bounce', 124, 'solid', F),
  preset('rage-headbang', 'Rage Headbang', 'rage-doodle', 'snappy', 170, 'radial', {
    ...F,
    ...FX,
  }),
  preset('ghost-squash', 'Ghost Squish', 'ghost', 'squash', 110, 'grid', { ...F, ...FX }),
  preset('cool-doodle-groove', 'Doodle Groove', 'shades-doodle', 'groove', 96, 'gradient'),
  // Cyber & Street
  preset('crt-synthwave', 'TV Synthwave', 'crt-tv', 'groove', 110, 'grid', F),
  preset('rave-skull-drop', 'Rave Skull Drop', 'rave-skull', 'double', 174, 'grid', {
    ...F,
    ...FX,
  }),
  preset('robot-double', 'Robot Double-Beat', 'robot', 'double', 135, 'grid', { ...F, ...FX }),
  preset('astro-float', 'Astronaut Float', 'astronaut', 'squash', 90, 'gradient'),
  preset('robot-groove', 'Robot Groove', 'robot', 'groove', 105, 'gradient'),
  // Food & Things
  preset('burger-swag', 'Burger Bop', 'burger', 'classic', 100, 'radial', F),
  preset('boba-bounce', 'Boba Bounce', 'boba', 'bounce', 130, 'gradient', F),
  preset('coffee-monday', 'Monday Coffee', 'coffee', 'snappy', 85, 'solid', F),
  preset('toast-morning', 'Morning Toast', 'toast', 'classic', 110, 'solid'),
  preset('cactus-sway', 'Cactus Sway', 'cactus', 'groove', 92, 'radial'),
  // Pop Shapes
  preset('spring-boing', 'Spring Boing', 'spring-smile', 'bounce', 140, 'solid', F),
  preset('flame-hype', 'Flame Hype', 'flame', 'double', 160, 'grid', { ...F, ...FX }),
  preset('neon-cloud-drift', 'Neon Cloud Drift', 'neon-cloud', 'groove', 100, 'gradient', F),
  preset('pop-face-nod', 'Pop Art Nod', 'pop-face', 'snappy', 120, 'radial'),
]

// 按品类顺序排列，与工作台的品类标签一致
export const PRESETS: Preset[] = CATEGORIES.flatMap((c) => LIST.filter((p) => p.category === c.id))

/** 首页快捷条：每个品类的第一张精选 */
export const HOME_PRESETS: Preset[] = CATEGORIES.flatMap((c) =>
  PRESETS.filter((p) => p.category === c.id && p.featured).slice(0, 1),
)
