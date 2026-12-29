import { describe, expect, it } from 'vitest'
import { BoundsPen } from '../../src/features/headbop/characters/bounds-pen.ts'
import {
  CATEGORIES,
  CHARACTER_IDS,
  CHARACTERS,
  charactersIn,
  drawBuiltIn,
  resolveCharacterId,
} from '../../src/features/headbop/characters/index.ts'
import { REST_POSE } from '../../src/features/headbop/characters/pen.ts'
import { recordSvg } from '../../src/features/headbop/characters/svg-pen.ts'
import { PAGES, SITE_SUMMARY } from '../../src/features/headbop/content.ts'
import {
  captionSpace,
  figureLayout,
  poseAt,
  RATIOS,
  STYLES,
} from '../../src/features/headbop/engine.ts'
import { HOME_PRESETS, PRESETS } from '../../src/features/headbop/presets.ts'
import { parseSettings, toQuery } from '../../src/features/headbop/settings.ts'

describe('内置角色', () => {
  it('旧分享链接里的角色 id 仍然有效', () => {
    for (const id of [
      'shiba',
      'cat',
      'frog',
      'robot',
      'duck',
      'alien',
      'panda',
      'ghost',
      'bunny',
      'capybara',
    ]) {
      expect(CHARACTER_IDS).toContain(id)
    }
    expect(new Set(CHARACTER_IDS).size).toBe(CHARACTER_IDS.length)
    // 改过名的 id 映射到新角色
    expect(resolveCharacterId('dj-skull')).toBe('rave-skull')
    expect(resolveCharacterId('smiley-ball')).toBe('spring-smile')
    expect(resolveCharacterId('nope')).toBeNull()
    // 原型链上的键不能当成别名
    for (const bad of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) {
      expect(resolveCharacterId(bad)).toBeNull()
    }
  })

  it('6 个品类各至少 4 个角色，至少 24 个', () => {
    expect(CATEGORIES).toHaveLength(6)
    expect(CHARACTERS.length).toBeGreaterThanOrEqual(24)
    for (const c of CATEGORIES) expect(charactersIn(c.id).length).toBeGreaterThanOrEqual(4)
  })

  it('站点文案里的角色数量与品类数与实际一致', () => {
    // 改了角色数量就同步改 content.ts 的文案（llms.txt / 首页都从那里生成）
    const phrase = `${CHARACTERS.length} original characters in ${CATEGORIES.length} styles`
    expect(SITE_SUMMARY).toContain(phrase)
    const home = PAGES.find((p) => p.path === '/')!
    expect(JSON.stringify(home.sections)).toContain(phrase)
    expect(home.intro).toContain(`${CHARACTERS.length} built-in original characters`)
  })

  it('每个角色在每种律动下都能画出来（静态 SVG 录制）', () => {
    for (const c of CHARACTERS) {
      expect(recordSvg((pen) => drawBuiltIn(pen, c.id, REST_POSE)).nodes.length).toBeGreaterThan(5)
      for (const s of STYLES) {
        for (const beat of [0, 0.37, 1.5]) {
          recordSvg((pen) => drawBuiltIn(pen, c.id, poseAt(s.id, beat, 1)))
        }
      }
    }
  })
})

describe('预设', () => {
  it('每个品类 2–3 张精选，首页每个品类一张', () => {
    for (const c of CATEGORIES) {
      const featured = PRESETS.filter((p) => p.category === c.id && p.featured)
      expect(featured.length).toBeGreaterThanOrEqual(2)
      expect(featured.length).toBeLessThanOrEqual(3)
    }
    expect(HOME_PRESETS.map((p) => p.category)).toEqual(CATEGORIES.map((c) => c.id))
    expect(new Set(PRESETS.map((p) => p.id)).size).toBe(PRESETS.length)
  })
})

describe('页面入口的角色参数', () => {
  it('非法 c 回到默认角色，重新生成的分享参数也是默认角色', () => {
    for (const bad of ['constructor', 'toString', '__proto__', 'nope', '']) {
      const settings = parseSettings(`c=${encodeURIComponent(bad)}&s=bounce`)
      expect(settings.c).toBe('shiba')
      expect(new URLSearchParams(toQuery(settings)).get('c')).toBe('shiba')
    }
  })

  it('改过名的旧 id 打开新角色，分享链接写新 id', () => {
    const settings = parseSettings('c=dj-skull')
    expect(settings.c).toBe('rave-skull')
    expect(new URLSearchParams(toQuery(settings)).get('c')).toBe('rave-skull')
  })
})

describe('角色不出画布', () => {
  it('全部角色 × 6 种律动 × 3 种画幅 × 默认与最大强度，整个循环都在画布（字幕之间）内', () => {
    const misses: string[] = []
    for (const c of CHARACTERS) {
      for (const s of STYLES) {
        for (const r of RATIOS) {
          for (const amp of [1, 2]) {
            for (const captions of [false, true]) {
              const scene = { character: c.id, photo: null, style: s.id, amp }
              const { unit, cx, neckY } = figureLayout(scene, r.w, r.h, captions, captions)
              const cap = captions ? captionSpace(r.w, r.h) : 0
              // 采样点与边界计算错开，检验采样够密
              for (let i = 0; i < 41; i++) {
                const pen = new BoundsPen()
                pen.translate(cx, neckY)
                pen.scale(unit, unit)
                drawBuiltIn(pen, c.id, poseAt(s.id, 0.013 + (i * 2) / 41, amp))
                const b = pen.box
                if (b.minX < 0 || b.maxX > r.w || b.minY < cap || b.maxY > r.h - cap) {
                  misses.push(`${c.id}/${s.id}/${r.id}/amp${amp}/cap${captions}`)
                  break
                }
              }
            }
          }
        }
      }
    }
    expect(misses).toEqual([])
  }, 60_000)
})
