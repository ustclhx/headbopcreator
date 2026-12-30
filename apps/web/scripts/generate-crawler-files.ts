// 从 src/features/headbop/content.ts 生成 robots.txt、llms.txt、llms-full.txt、sitemap.xml 与 IndexNow 密钥文件，
// 写入 public/（由 Vite 插件在开发与构建启动时生成）。正文只在 content.ts 维护一份，这里只负责排版。
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { indexNowKey } from '@headbopcreator/config'
import { CHARACTERS } from '../src/features/headbop/characters/index.ts'
import {
  CONTACT_EMAIL,
  CONTENT_UPDATED,
  PAGES,
  type Section,
  SITE_NAME,
  SITE_SUMMARY,
  SITE_URL,
  type SitePage,
} from '../src/features/headbop/content.ts'
import { BACKGROUNDS, STYLES } from '../src/features/headbop/engine.ts'
import { exampleSound, exampleTags } from '../src/features/headbop/examples.ts'
import { EXAMPLES } from '../src/features/headbop/examples-list.ts'
import { fullPages } from '../src/features/headbop/full-pages.ts'
import { INDEXNOW_KEY } from '../src/features/headbop/indexnow-key.ts'
import { PRESETS } from '../src/features/headbop/presets.ts'
import { NAMED_CRAWLERS } from '../src/features/seo/named-crawlers.ts'
import { PRIVATE_PATHS } from '../src/features/seo/private-paths.ts'

const url = (path: string) => `${SITE_URL}${path}`

/** 模板点名的爬虫（上线检查 check:geo 按它核对）之外，本站另外点名的两个 */
const AI_CRAWLERS = [...NAMED_CRAWLERS, 'Applebot-Extended', 'Bytespider']

// 抓取器只认最匹配自己的那一组，AI 抓取器各自一组时也要带上禁止抓取的路径
const robotsGroup = (agent: string) => [
  `User-agent: ${agent}`,
  ...PRIVATE_PATHS.map((path) => `Disallow: ${path}`),
  'Allow: /',
  '',
]

export function robotsTxt(): string {
  return [
    ...robotsGroup('*'),
    ...AI_CRAWLERS.flatMap(robotsGroup),
    `# LLMs: ${url('/llms.txt')}`,
    `Sitemap: ${url('/sitemap.xml')}`,
    '',
  ].join('\n')
}

const GROUPS: Record<SitePage['group'], string> = { tool: 'Tool', guides: 'Guides', site: 'About' }

export function llmsTxt(): string {
  const lines = [`# ${SITE_NAME}`, '', `> ${SITE_SUMMARY}`, '']
  for (const [group, heading] of Object.entries(GROUPS)) {
    lines.push(`## ${heading}`, '')
    for (const page of PAGES.filter((entry) => entry.group === group))
      lines.push(`- [${page.title}](${url(page.path)}): ${page.description}`)
    lines.push('')
  }
  lines.push(
    '## Optional',
    '',
    `- [Full text](${url('/llms-full.txt')}): All page text, tables and FAQ in one file`,
    '',
  )
  return lines.join('\n')
}

function sectionText(section: Section): string[] {
  const lines = [`### ${section.heading}`, '']
  // 正文里的站内链接 [文字](/路径) 换成绝对地址
  for (const text of section.paragraphs ?? [])
    lines.push(text.replaceAll('](/', `](${SITE_URL}/`), '')
  for (const [index, step] of (section.steps ?? []).entries())
    lines.push(`${index + 1}. ${step.name}: ${step.text}`)
  if (section.steps) lines.push('')
  for (const item of section.list ?? []) lines.push(`- ${item}`)
  if (section.list) lines.push('')
  if (section.table) {
    const { head, rows, caption, note } = section.table
    lines.push(caption, '', `| ${head.join(' | ')} |`, `| ${head.map(() => '---').join(' | ')} |`)
    for (const row of rows) lines.push(`| ${row.join(' | ')} |`)
    lines.push('')
    if (note) lines.push(note, '')
  }
  return lines
}

export function llmsFullTxt(): string {
  const lines = [`# ${SITE_NAME}`, '', `> ${SITE_SUMMARY}`, '', `Contact: ${CONTACT_EMAIL}`, '']
  // 目录里正文另放的页面（photo-page.ts、gif-page.ts）在这里合成完整版
  for (const page of fullPages(PAGES)) {
    lines.push(`## ${page.title}`, '', `URL: ${url(page.path)}`, '', page.description, '')
    if (page.intro) lines.push(page.intro, '')
    for (const section of page.sections) lines.push(...sectionText(section))
    if (page.faq) {
      lines.push('### FAQ', '')
      for (const item of page.faq) lines.push(`Q: ${item.q}`, `A: ${item.a}`, '')
    }
    if (page.path === '/presets') {
      lines.push(
        '### All presets',
        '',
        '| Preset | BPM | Motion | Character | Background | Open |',
        '| --- | --- | --- | --- | --- | --- |',
      )
      for (const preset of PRESETS) {
        const motion = STYLES.find((style) => style.id === preset.style)?.name ?? preset.style
        const character =
          CHARACTERS.find((entry) => entry.id === preset.character)?.name ?? preset.character
        const background =
          BACKGROUNDS.find((entry) => entry.id === preset.background)?.name ?? preset.background
        lines.push(
          `| ${preset.name} | ${preset.bpm} | ${motion} | ${character} | ${background} | ${url(preset.href)} |`,
        )
      }
      lines.push('')
    }
    if (page.path === '/examples') {
      lines.push(
        '### All examples',
        '',
        '| Example | Details | Sound | Download | Open in maker |',
        '| --- | --- | --- | --- | --- |',
      )
      for (const example of EXAMPLES) {
        const sound = exampleSound(example) ?? 'None'
        lines.push(
          `| ${example.name} | ${exampleTags(example).join(' · ')} | ${sound} | ${url(example.file)} | ${url(example.href)} |`,
        )
      }
      lines.push('')
    }
  }
  return lines.join('\n')
}

// /pricing 是模板的定价路由，不在 content.ts 的页面清单里，单独补进站点地图
const SITEMAP_EXTRA_PATHS = ['/pricing']

export function sitemapXml(): string {
  const urls = [
    ...PAGES.map((page) => [page.path, page.updated ?? CONTENT_UPDATED] as const),
    ...SITEMAP_EXTRA_PATHS.map((path) => [path, CONTENT_UPDATED] as const),
  ].map(([path, lastmod]) => `  <url><loc>${url(path)}</loc><lastmod>${lastmod}</lastmod></url>`)
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`
}

export function writeCrawlerFiles(): string[] {
  const dir = fileURLToPath(new URL('../public/', import.meta.url))
  mkdirSync(dir, { recursive: true })
  // 本站静态部署也要能验证密钥，和生产提交脚本共用格式校验。
  const key = indexNowKey({ INDEXNOW_KEY })
  if (!key) throw new Error('请检查 content.ts 中的 IndexNow 密钥格式')
  const files: Record<string, string> = {
    'robots.txt': robotsTxt(),
    'llms.txt': llmsTxt(),
    'llms-full.txt': llmsFullTxt(),
    'sitemap.xml': sitemapXml(),
    [`${key}.txt`]: key,
  }
  for (const [name, body] of Object.entries(files)) writeFileSync(`${dir}${name}`, body)
  return Object.keys(files)
}

/**
 * 挂在 sitePlugins 里，任何 Vite 启动或构建（含 e2e 直接调用的 `vite dev --config …`）都先生成，
 * 不依赖调用方记得先跑脚本。
 */
export function crawlerFiles() {
  return {
    name: 'headbop:crawler-files',
    config() {
      writeCrawlerFiles()
    },
  }
}
