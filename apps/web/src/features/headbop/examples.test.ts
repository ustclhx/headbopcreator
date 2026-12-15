import { existsSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { BEATS } from './audio/beats.ts'
import { CATEGORIES, type CharacterId, getCharacter } from './characters/index.ts'
import { EXAMPLE_DEFS, EXAMPLE_VIDEO_BEATS, isoDuration } from './examples.ts'
import { EXAMPLES } from './examples-list.ts'
import { PRESETS } from './presets.ts'
import { parseSettings, toQuery } from './settings.ts'

const publicFile = (path: string) =>
  fileURLToPath(new URL(`../../../public${path}`, import.meta.url))

describe('/examples 素材与生成的规格一致', () => {
  it('每条都有真实导出文件与预览图，体积与 examples.files.ts 记录的一致', () => {
    let total = 0
    for (const example of EXAMPLES) {
      expect(existsSync(publicFile(example.file)), example.file).toBe(true)
      expect(existsSync(publicFile(example.preview)), example.preview).toBe(true)
      const bytes = statSync(publicFile(example.file)).size
      expect(bytes, `${example.file}：素材换了就重跑 generate-examples.ts`).toBe(example.spec.bytes)
      expect(bytes, example.file).toBeLessThanOrEqual(2 * 1024 * 1024)
      total += bytes + statSync(publicFile(example.preview)).size
    }
    expect(total).toBeLessThanOrEqual(15 * 1024 * 1024)
  })

  it('覆盖全部品类，至少两条透明 PNG 贴纸与两条带声音的视频', () => {
    const categories = new Set(
      EXAMPLES.map(
        (example) => getCharacter(example.spec.settings.character as CharacterId).category,
      ),
    )
    expect([...categories].sort()).toEqual(CATEGORIES.map((c) => c.id).sort())
    const stickers = EXAMPLES.filter((e) => e.spec.ext === 'png')
    expect(stickers.length).toBeGreaterThanOrEqual(2)
    for (const sticker of stickers) expect(sticker.href).toContain('bg=transparent')
    const videos = EXAMPLES.filter((e) => e.spec.mime.startsWith('video/'))
    expect(videos.length).toBeGreaterThanOrEqual(2)
    for (const video of videos) expect(video.spec.audio, video.id).toBe(true)
  })

  it('视频示例的节拍与预设的速度、动作一致（选中节拍时工作台不会改参数）', () => {
    for (const def of EXAMPLE_DEFS.filter((d) => d.beat)) {
      const beat = BEATS.find((b) => b.id === def.beat)!
      const preset = PRESETS.find((p) => p.id === def.preset)!
      expect([beat.bpm, beat.style], def.id).toEqual([preset.bpm, preset.style])
    }
  })

  it('卡片参数与 Open in Maker 链接都来自生成记录，且链接就是工作台对这份设置的写法', () => {
    expect(new Set(EXAMPLES.map((e) => e.id)).size).toBe(EXAMPLES.length)
    for (const example of EXAMPLES) {
      const { settings } = example.spec
      expect(example.href, example.id).toBe(`/?${settings.query}`)
      const parsed = parseSettings(settings.query)
      expect(toQuery(parsed), example.id).toBe(settings.query)
      expect([parsed.c, parsed.s, parsed.bpm, parsed.bg, parsed.fx], example.id).toEqual([
        settings.character,
        settings.style,
        settings.bpm,
        settings.background,
        settings.fx,
      ])
      expect(example.bpm).toBe(settings.bpm)
      const video = example.spec.mime.startsWith('video/')
      expect(settings.beat !== null, example.id).toBe(video)
      expect(settings.beats, example.id).toBe(video ? EXAMPLE_VIDEO_BEATS : null)
    }
  })

  it('ISO 8601 时长', () => {
    expect(isoDuration(3.583)).toBe('PT3.58S')
    expect(isoDuration(2)).toBe('PT2S')
  })
})
