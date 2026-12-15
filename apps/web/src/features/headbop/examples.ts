// /examples 画廊：每条都是免费 2D 工作台真实导出的文件（apps/web/scripts/generate-examples.ts 用浏览器点导出按钮得到）。
// 这里只写「用哪个预设、导出成什么格式」；尺寸、时长、帧数、体积由生成脚本从文件读出，写在 examples.files.ts，
// 由 examples-list.ts 合并成页面用的 EXAMPLES，页面不手填数字。
import { BEATS, type BeatId } from './audio/beats.ts'
import { CHARACTERS } from './characters/index.ts'
import { BACKGROUNDS, type BackgroundId, STYLES } from './engine.ts'
import { makerHref, PRESETS } from './presets.ts'

export type ExampleFormat = 'gif' | 'png' | 'mp4' | 'webm'

export const FORMAT_LABEL: Record<ExampleFormat, string> = {
  gif: 'GIF',
  png: 'PNG sticker',
  mp4: 'MP4',
  webm: 'WebM',
}

/** 示例文件的发布日期（VideoObject.uploadDate）；重新生成素材时更新 */
export const EXAMPLES_PUBLISHED = '2026-12-15'

/** 视频示例导出的拍数（工作台默认 8 拍） */
export const EXAMPLE_VIDEO_BEATS = 8

export interface ExampleDef {
  /** 文件名主体：public/examples/<id>.<ext>，外部可能直链，已有的不改名 */
  id: string
  /** 复用的预设：角色、动作、BPM、背景、闪光都取自它 */
  preset: string
  name?: string
  /** 覆盖预设背景（透明贴纸） */
  background?: BackgroundId
  format: ExampleFormat
  /** 视频写进文件的内置节拍；节拍的 BPM 与推荐动作须与预设一致，选中时工作台不会改动作和速度 */
  beat?: BeatId
}

/** 顺序即页面顺序：按品类排，覆盖全部 6 个品类与 GIF、透明 PNG、带声音视频三种导出 */
export const EXAMPLE_DEFS: readonly ExampleDef[] = [
  { id: 'shiba-side-tilt', preset: 'shiba-classic', format: 'gif' },
  { id: 'capybara-vibe', preset: 'capy-vibe', format: 'gif' },
  { id: 'shiba-sticker', preset: 'shiba-sticker', format: 'png' },
  { id: 'chiptune-knight', preset: 'knight-chiptune', format: 'gif' },
  { id: 'alien-phonk', preset: 'alien-phonk', format: 'mp4', beat: 'classic-phonk' },
  { id: 'ghost-squish', preset: 'ghost-squash', format: 'gif' },
  { id: 'stick-buddy-dance', preset: 'stick-dance', format: 'gif' },
  { id: 'tv-synthwave', preset: 'crt-synthwave', format: 'gif' },
  { id: 'burger-bop', preset: 'burger-swag', format: 'gif' },
  { id: 'boba-bounce', preset: 'boba-bounce', format: 'mp4', beat: 'br-funk' },
  { id: 'spring-boing', preset: 'spring-boing', format: 'gif' },
  {
    id: 'pop-art-sticker',
    preset: 'pop-face-nod',
    name: 'Pop Art Sticker',
    background: 'transparent',
    format: 'png',
  },
]

/** 生成脚本从真实文件读出的规格 */
export interface ExampleFile {
  /** 文件扩展名，与导出格式一致（MP4 不可用时如实记为 webm） */
  ext: ExampleFormat
  mime: string
  width: number
  height: number
  bytes: number
  /** GIF 帧数；PNG 与视频为 null */
  frames: number | null
  /** 动图与视频的时长（秒），PNG 为 null */
  seconds: number | null
  /** 视频文件里有没有音轨 */
  audio: boolean
  previewWidth: number
  previewHeight: number
}

export interface Example {
  id: string
  name: string
  format: ExampleFormat
  characterName: string
  styleName: string
  backgroundName: string
  bpm: number
  fx: boolean
  beatName: string | null
  /** 下载地址（public 下的真实导出文件） */
  file: string
  /** 静态预览图（导出文件首帧转的 webp） */
  preview: string
  /** 「Open in Maker」：带同样参数回到工作台 */
  href: string
  alt: string
  spec: ExampleFile
}

function nameOf<T extends { id: string; name: string }>(list: readonly T[], id: string): string {
  const entry = list.find((item) => item.id === id)
  if (!entry) throw new Error(`Unknown id: ${id}`)
  return entry.name
}

export function resolveExample(def: ExampleDef): Omit<Example, 'spec' | 'file'> {
  const preset = PRESETS.find((entry) => entry.id === def.preset)
  if (!preset) throw new Error(`Unknown preset: ${def.preset}`)
  const background = def.background ?? preset.background
  const characterName = nameOf(CHARACTERS, preset.character)
  const styleName = nameOf(STYLES, preset.style)
  const backgroundName = nameOf(BACKGROUNDS, background)
  const beat = def.beat ? BEATS.find((entry) => entry.id === def.beat) : undefined
  if (def.beat && !beat) throw new Error(`Unknown beat: ${def.beat}`)
  const look =
    background === 'transparent' ? 'transparent background' : `${backgroundName} background`
  const what =
    def.format === 'png'
      ? 'Transparent PNG headbop sticker'
      : def.format === 'gif'
        ? 'Headbop GIF'
        : 'Headbop video'
  return {
    id: def.id,
    name: def.name ?? preset.name,
    format: def.format,
    characterName,
    styleName,
    backgroundName,
    bpm: preset.bpm,
    fx: preset.fx,
    beatName: beat?.name ?? null,
    preview: `/examples/${def.id}.webp`,
    href: makerHref({
      character: preset.character,
      style: preset.style,
      bpm: preset.bpm,
      background,
      fx: preset.fx,
    }),
    alt: `${what} of the ${characterName} character doing ${styleName} at ${preset.bpm} BPM on a ${look}`,
  }
}

/** 定义与生成脚本读出的规格合并；缺规格说明还没跑生成脚本 */
export function buildExamples(files: Readonly<Record<string, ExampleFile>>): Example[] {
  return EXAMPLE_DEFS.map((def) => {
    const spec = files[def.id]
    if (!spec) throw new Error(`Missing generated file spec for example ${def.id}`)
    return { ...resolveExample(def), file: `/examples/${def.id}.${spec.ext}`, spec }
  })
}

/** 体积：KB 取整，1 MB 以上保留一位小数 */
export function formatBytes(bytes: number): string {
  return bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.round(bytes / 1024)} KB`
}

/** 卡片上的规格标签：角色 · 动作 · BPM · 格式 · 尺寸 · 时长 · 体积 */
export function exampleTags(example: Example): string[] {
  const { spec } = example
  return [
    example.characterName,
    example.styleName,
    `${example.bpm} BPM`,
    FORMAT_LABEL[spec.ext],
    `${spec.width} × ${spec.height}`,
    ...(spec.seconds !== null ? [`${spec.seconds.toFixed(1)} s`] : []),
    formatBytes(spec.bytes),
  ]
}

/** ISO 8601 时长（VideoObject.duration） */
export function isoDuration(seconds: number): string {
  return `PT${Number(seconds.toFixed(2))}S`
}
