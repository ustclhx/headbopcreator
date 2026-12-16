// /examples 画廊：每条都是免费 2D 工作台真实导出的文件（apps/web/scripts/generate-examples.ts 用浏览器点导出按钮得到）。
// 这里只写「从哪个预设生成、导出成什么格式、叫什么、画面怎么描述」。生成时工作台实际应用的设置
// （角色、动作、背景、BPM、闪光、节拍、拍数）与文件规格（尺寸、时长、帧数、体积）由生成脚本记进 examples.files.ts，
// 卡片参数与 Open in Maker 链接都只用这份记录，改了预设也不会和已提交的文件对不上。
import { BEATS, type BeatId } from './audio/beats.ts'
import { CHARACTERS } from './characters/index.ts'
import type { BackgroundId, StyleId } from './engine.ts'
import { STYLES } from './engine.ts'
import { EXAMPLE_DEF_LIST, type ExampleDefOf, type ExampleFormat } from './examples.defs.ts'

export type { ExampleFormat } from './examples.defs.ts'
export type ExampleDef = ExampleDefOf<BeatId, BackgroundId>
/** 示例定义：赋值时检查每条的节拍与背景都是真实存在的 id */
export const EXAMPLE_DEFS: readonly ExampleDef[] = EXAMPLE_DEF_LIST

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

/** 生成时工作台实际应用的设置（导出后从工作台写回地址栏的查询串与按下的节拍、拍数读出） */
export interface ExampleSettings {
  /** 工作台自己写回地址栏的查询串，Open in Maker 原样使用 */
  query: string
  character: string
  style: StyleId
  bpm: number
  background: BackgroundId
  fx: boolean
  /** 视频写进去的内置节拍；GIF 与 PNG 为 null */
  beat: BeatId | null
  /** 视频导出的拍数；GIF 与 PNG 为 null */
  beats: number | null
}

/** 生成脚本记下的一条：实际设置加从真实文件读出的规格 */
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
  settings: ExampleSettings
}

export interface Example {
  id: string
  name: string
  characterName: string
  styleName: string
  bpm: number
  beatName: string | null
  beats: number | null
  /** 下载地址（public 下的真实导出文件） */
  file: string
  /** 静态预览图（导出文件首帧转的 webp） */
  preview: string
  /** 「Open in Maker」：生成时的设置原样带回工作台 */
  href: string
  alt: string
  spec: ExampleFile
}

function nameOf<T extends { id: string; name: string }>(list: readonly T[], id: string): string {
  const entry = list.find((item) => item.id === id)
  if (!entry) throw new Error(`Unknown id: ${id}`)
  return entry.name
}

/** 定义与生成记录合并；缺记录说明还没跑生成脚本 */
export function buildExamples(files: Readonly<Record<string, ExampleFile>>): Example[] {
  return EXAMPLE_DEFS.map((def) => {
    const spec = files[def.id]
    if (!spec) throw new Error(`Missing generated record for example ${def.id}`)
    const { settings } = spec
    return {
      id: def.id,
      name: def.name,
      characterName: nameOf(CHARACTERS, settings.character),
      styleName: nameOf(STYLES, settings.style),
      bpm: settings.bpm,
      beatName: settings.beat ? nameOf(BEATS, settings.beat) : null,
      beats: settings.beats,
      file: `/examples/${def.id}.${spec.ext}`,
      preview: `/examples/${def.id}.webp`,
      href: `/?${settings.query}`,
      alt: def.alt,
      spec,
    }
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
    `${spec.width} × ${spec.height} px`,
    ...(spec.seconds !== null ? [`${spec.seconds.toFixed(1)} s`] : []),
    formatBytes(spec.bytes),
  ]
}

/** 视频的音轨行：节拍名 · 拍数 */
export function exampleSound(example: Example): string | null {
  return example.beatName && example.beats ? `${example.beatName} · ${example.beats} beats` : null
}

/** ISO 8601 时长（VideoObject.duration） */
export function isoDuration(seconds: number): string {
  return `PT${Number(seconds.toFixed(2))}S`
}
