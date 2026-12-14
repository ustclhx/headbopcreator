import type { CharacterId } from './characters.ts'
import type { BackgroundId, StyleId } from './engine.ts'

export interface Preset {
  id: string
  name: string
  bpm: number
  style: StyleId
  character: CharacterId
  background: BackgroundId
  href: string
}

function preset(
  id: string,
  name: string,
  character: CharacterId,
  style: StyleId,
  bpm: number,
  background: BackgroundId,
  extra = '',
): Preset {
  return {
    id,
    name,
    bpm,
    style,
    character,
    background,
    href: `/?c=${character}&s=${style}&bpm=${bpm}&bg=${background}${extra}`,
  }
}

export const PRESETS: Preset[] = [
  preset('shiba-classic', 'Shiba Side-Tilt', 'shiba', 'classic', 120, 'radial'),
  preset('cat-snappy', 'Cat Beat Nod', 'cat', 'snappy', 128, 'gradient'),
  preset('frog-groove', 'Frog Groove', 'frog', 'groove', 95, 'solid'),
  preset('robot-double', 'Robot Double-Beat', 'robot', 'double', 135, 'grid', '&fx=1'),
  preset('duck-bounce', 'Duck Bounce', 'duck', 'bounce', 120, 'radial'),
  preset('alien-phonk', 'Alien Phonk', 'alien', 'snappy', 135, 'grid'),
  preset('panda-chill', 'Panda Chill', 'panda', 'groove', 95, 'gradient'),
  preset('ghost-squash', 'Ghost Squish', 'ghost', 'squash', 110, 'grid', '&fx=1'),
  preset('bunny-hyper', 'Bunny Hyper', 'bunny', 'bounce', 160, 'gradient', '&fx=1'),
  preset('capy-vibe', 'Capybara Vibe', 'capybara', 'classic', 90, 'solid'),
  preset('shiba-sticker', 'Shiba Sticker', 'shiba', 'snappy', 120, 'transparent'),
  preset('cat-jam', 'Cat Party', 'cat', 'double', 150, 'radial', '&fx=1'),
  preset('frog-hyper', 'Frog Hyper', 'frog', 'double', 170, 'grid'),
  preset('robot-groove', 'Robot Groove', 'robot', 'groove', 105, 'gradient'),
]
