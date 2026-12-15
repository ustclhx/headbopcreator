// /examples 画廊素材：在本地开发服务上打开每个示例的工作台地址，点工作台真实的导出按钮拿到下载文件，
// 再用 ffprobe 读出格式、尺寸、帧数、时长与音轨，用 ffmpeg 取首帧转成静态预览 webp，
// 最后把规格写进 src/features/headbop/examples.files.ts。不进 CI，素材要更新时手动复跑。
//
// 用法（仓库根，先起开发服务，例如 pnpm --filter @headbopcreator/web dev）：
//   node apps/web/scripts/generate-examples.ts [--base http://localhost:3000] [--only id1,id2]
// 需要：本机 Google Chrome（Playwright 自带的 Chromium 不导出 MP4）、ffmpeg 与 ffprobe（带 libwebp）。
import { execFileSync } from 'node:child_process'
import { existsSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium, expect } from '@playwright/test'
import { loadEnv } from 'vite'
import { BEATS } from '../src/features/headbop/audio/beats.ts'
import {
  EXAMPLE_DEFS,
  EXAMPLE_VIDEO_BEATS,
  type ExampleDef,
  type ExampleFile,
  type ExampleFormat,
  type ExampleSettings,
} from '../src/features/headbop/examples.ts'
import { makerHref, PRESETS } from '../src/features/headbop/presets.ts'

const PUBLIC_DIR = fileURLToPath(new URL('../public/examples/', import.meta.url))
const DATA_FILE = fileURLToPath(
  new URL('../src/features/headbop/examples.files.ts', import.meta.url),
)
const REPO_ROOT = fileURLToPath(new URL('../../../', import.meta.url))
const PREVIEW_SIZE = 480
const MAX_FILE_BYTES = 2 * 1024 * 1024
const MAX_TOTAL_BYTES = 15 * 1024 * 1024

const MIME: Record<ExampleFormat, string> = {
  gif: 'image/gif',
  png: 'image/png',
  mp4: 'video/mp4',
  webm: 'video/webm',
}

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`)
  return index === -1 ? undefined : process.argv[index + 1]
}

const port = loadEnv('worktree', REPO_ROOT, '').WEB_PORT ?? '3000'
const base = arg('base') ?? `http://localhost:${port}`
const only = arg('only')?.split(',')

interface Probe {
  streams: {
    codec_type: string
    codec_name: string
    width?: number
    height?: number
    nb_read_frames?: string
  }[]
  format: { duration?: string }
}

function probe(path: string): Probe {
  const out = execFileSync('ffprobe', [
    '-v',
    'error',
    '-count_frames',
    '-show_streams',
    '-show_format',
    '-of',
    'json',
    path,
  ])
  return JSON.parse(out.toString()) as Probe
}

/** 首帧转静态预览：缩到 480 宽，保留透明通道 */
function writePreview(source: string, target: string) {
  execFileSync('ffmpeg', [
    '-v',
    'error',
    '-y',
    '-i',
    source,
    '-frames:v',
    '1',
    '-vf',
    `scale=${PREVIEW_SIZE}:-2:flags=lanczos,format=yuva420p`,
    '-c:v',
    'libwebp',
    '-quality',
    '82',
    target,
  ])
}

function readSpec(def: ExampleDef, ext: ExampleFormat, settings: ExampleSettings): ExampleFile {
  const file = `${PUBLIC_DIR}${def.id}.${ext}`
  const info = probe(file)
  const video = info.streams.find((stream) => stream.codec_type === 'video')
  if (!video?.width || !video.height) throw new Error(`${def.id}: no video stream`)
  const preview = probe(`${PUBLIC_DIR}${def.id}.webp`).streams[0]
  const duration = Number(info.format.duration)
  return {
    ext,
    mime: MIME[ext],
    width: video.width,
    height: video.height,
    bytes: statSync(file).size,
    frames: ext === 'gif' ? Number(video.nb_read_frames) : null,
    seconds: ext === 'png' || !Number.isFinite(duration) ? null : Number(duration.toFixed(3)),
    audio: info.streams.some((stream) => stream.codec_type === 'audio'),
    previewWidth: preview?.width ?? PREVIEW_SIZE,
    previewHeight: preview?.height ?? PREVIEW_SIZE,
    settings,
  }
}

/** 生成地址带上这个参数：工作台应用查询串后会按自己的格式写回地址栏、去掉它，以此确认设置已生效 */
const APPLIED_MARKER = 'gen'

/** 已有规格（只重跑部分示例时保留其余条目） */
async function existingSpecs(): Promise<Record<string, ExampleFile>> {
  if (!existsSync(DATA_FILE)) return {}
  const mod = (await import(DATA_FILE)) as { EXAMPLE_FILES: Record<string, ExampleFile> }
  return { ...mod.EXAMPLE_FILES }
}

async function main() {
  // 视频示例选中节拍时工作台会把速度与动作改成节拍的推荐值，这里先确认两者与预设一致，导出的才是卡片上写的参数
  for (const def of EXAMPLE_DEFS.filter((entry) => entry.beat)) {
    const beat = BEATS.find((entry) => entry.id === def.beat)
    const preset = PRESETS.find((entry) => entry.id === def.preset)
    if (!beat || !preset || beat.bpm !== preset.bpm || beat.style !== preset.style)
      throw new Error(`${def.id}: beat ${def.beat} must match preset tempo and motion`)
  }

  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  const context = await browser.newContext({ acceptDownloads: true })
  const specs = await existingSpecs()
  try {
    for (const def of EXAMPLE_DEFS) {
      if (only && !only.includes(def.id)) continue
      const preset = PRESETS.find((entry) => entry.id === def.preset)!
      const expected = {
        character: preset.character,
        style: preset.style,
        bpm: preset.bpm,
        background: def.background ?? preset.background,
        fx: preset.fx,
      }
      const page = await context.newPage()
      const errors: string[] = []
      page.on('pageerror', (error) => errors.push(error.message))
      await page.goto(`${base}${makerHref(expected)}&${APPLIED_MARKER}=1`)
      await page.waitForFunction(
        (marker) => !new URLSearchParams(window.location.search).has(marker),
        APPLIED_MARKER,
        { timeout: 30_000 },
      )
      let ext: ExampleFormat = def.format
      let click: () => Promise<void>
      if (def.format === 'gif') click = () => page.getByTestId('studio-export-gif').click()
      else if (def.format === 'png') click = () => page.getByTestId('studio-export-png').click()
      else {
        const beat = BEATS.find((entry) => entry.id === def.beat)!
        for (const chip of [
          page.getByRole('button', { name: `${beat.name}, ${beat.bpm} BPM` }),
          page.getByRole('button', { name: `${EXAMPLE_VIDEO_BEATS} beats` }),
        ]) {
          await chip.click()
          await expect(chip).toHaveAttribute('aria-pressed', 'true')
        }
        const mp4 = page.getByRole('button', { name: 'Download MP4' })
        if (def.format === 'mp4' && !(await mp4.isVisible())) {
          console.warn(`${def.id}: this browser can’t export MP4, saving WebM instead`)
          ext = 'webm'
        }
        click = () =>
          (ext === 'mp4' ? mp4 : page.getByRole('button', { name: 'Download WebM' })).click()
      }
      const [download] = await Promise.all([
        page.waitForEvent('download', { timeout: 120_000 }),
        click(),
      ])
      for (const old of ['gif', 'png', 'mp4', 'webm'])
        rmSync(`${PUBLIC_DIR}${def.id}.${old}`, { force: true })
      const target = `${PUBLIC_DIR}${def.id}.${ext}`
      await download.saveAs(`${target}.part`)
      renameSync(`${target}.part`, target)
      writePreview(target, `${PUBLIC_DIR}${def.id}.webp`)
      if (errors.length) throw new Error(`${def.id}: page errors: ${errors.join('; ')}`)
      // 导出用的设置：工作台写回地址栏的查询串（写回有 250ms 防抖，等到它不再变化）
      let query = ''
      for (;;) {
        const current = new URL(page.url()).search.slice(1)
        if (current === query) break
        query = current
        await page.waitForTimeout(400)
      }
      const params = new URLSearchParams(query)
      const settings: ExampleSettings = {
        query,
        character: params.get('c') ?? '',
        style: params.get('s') as ExampleSettings['style'],
        bpm: Number(params.get('bpm')),
        background: params.get('bg') as ExampleSettings['background'],
        fx: params.get('fx') === '1',
        beat: def.beat ?? null,
        beats: def.beat ? EXAMPLE_VIDEO_BEATS : null,
      }
      for (const [key, value] of Object.entries(expected))
        if (settings[key as keyof typeof expected] !== value)
          throw new Error(
            `${def.id}: maker applied ${key}=${settings[key as keyof typeof expected]}, expected ${value}`,
          )
      specs[def.id] = readSpec(def, ext, settings)
      if (ext === 'mp4' || ext === 'webm') {
        if (!specs[def.id]!.audio) throw new Error(`${def.id}: video has no sound track`)
      }
      console.log(`${def.id}.${ext}  ${JSON.stringify(specs[def.id])}`)
      await page.close()
    }
  } finally {
    await browser.close()
  }

  // 只保留现有定义的条目，按定义顺序写出
  const ordered = Object.fromEntries(
    EXAMPLE_DEFS.filter((def) => specs[def.id]).map((def) => [def.id, specs[def.id]]),
  )
  writeFileSync(
    DATA_FILE,
    `// 由 apps/web/scripts/generate-examples.ts 从 public/examples/ 的真实导出文件读出，不手改。\nimport type { ExampleFile } from './examples.ts'\n\nexport const EXAMPLE_FILES: Readonly<Record<string, ExampleFile>> = ${JSON.stringify(ordered, null, 2)}\n`,
  )
  execFileSync('pnpm', ['exec', 'biome', 'format', '--write', DATA_FILE], { cwd: REPO_ROOT })

  let total = 0
  for (const def of EXAMPLE_DEFS) {
    const spec = specs[def.id]
    if (!spec) continue
    const bytes = spec.bytes + statSync(`${PUBLIC_DIR}${def.id}.webp`).size
    total += bytes
    if (spec.bytes > MAX_FILE_BYTES) console.warn(`${def.id}: ${spec.bytes} bytes is over 2 MB`)
  }
  console.log(`total ${(total / 1024 / 1024).toFixed(2)} MB`)
  if (total > MAX_TOTAL_BYTES) throw new Error('examples are over the 15 MB budget')
}

await main()
