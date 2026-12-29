import { describe, expect, it } from 'vitest'
import { BPM_PAGE } from '../src/features/headbop/bpm-page.ts'
import {
  AI_PAGE_PUBLISHED,
  BPM_PAGE_PUBLISHED,
  CONTENT_UPDATED,
  GIF_PAGE_PUBLISHED,
  PAGES,
  PHOTO_PAGE_PUBLISHED,
  SITE_URL,
} from '../src/features/headbop/content.ts'
import { GIF_PAGE } from '../src/features/headbop/gif-page.ts'
import { PHOTO_PAGE } from '../src/features/headbop/photo-page.ts'
import { PRIVATE_PATHS } from '../src/features/seo/private-paths.ts'
import { llmsFullTxt, llmsTxt, robotsTxt, sitemapXml } from './generate-crawler-files.ts'

describe('robots.txt（public/ 静态文件）', () => {
  it('每个抓取器分组都禁止抓取全部私有路径（含 /create 与 /login）', () => {
    const groups = robotsTxt()
      .split(/^User-agent: /m)
      .slice(1)
    expect(groups.length).toBeGreaterThan(1)
    expect(groups.map((group) => group.split('\n')[0])).toContain('CCBot')
    for (const group of groups) {
      const lines = group.split('\n')
      for (const path of PRIVATE_PATHS) expect(lines).toContain(`Disallow: ${path}`)
      expect(lines).toContain('Disallow: /create')
      expect(lines).toContain('Disallow: /login')
    }
  })
})

describe('sitemap.xml（public/ 静态文件）', () => {
  it('包含全部站内页与 /pricing，写法一致', () => {
    const urls = [
      ...sitemapXml().matchAll(/<url><loc>([^<]+)<\/loc><lastmod>[\d-]+<\/lastmod><\/url>/g),
    ]
    expect(urls.map((match) => match[1])).toContain('https://headbopcreator.com/pricing')
    expect(urls).toHaveLength(PAGES.length + 1)
    expect(sitemapXml().match(/<url>/g)).toHaveLength(urls.length)
  })

  it('/ai-headbop-video 可被发现：站点地图 lastmod 用页面自己的日期，llms.txt 有链接，llms-full.txt 有正文且站内链接为绝对地址', () => {
    const page = `${SITE_URL}/ai-headbop-video`
    const xml = sitemapXml()
    expect(xml).toContain(`<loc>${page}</loc><lastmod>${AI_PAGE_PUBLISHED}</lastmod>`)
    expect(xml).toContain(`<loc>${SITE_URL}/presets</loc><lastmod>${CONTENT_UPDATED}</lastmod>`)
    expect(llmsTxt()).toContain(`](${page}):`)
    const full = llmsFullTxt()
    expect(full).toContain(`URL: ${page}`)
    expect(full).toContain(`](${SITE_URL}/pricing)`)
    expect(full).not.toMatch(/\]\(\//)
  })
})

describe('/photo-headbop-maker 可被发现', () => {
  it('站点地图 lastmod 用页面自己的日期，llms.txt 有链接，llms-full.txt 合成了完整正文；/examples 正文链到本页', () => {
    const page = `${SITE_URL}/photo-headbop-maker`
    expect(sitemapXml()).toContain(`<loc>${page}</loc><lastmod>${PHOTO_PAGE_PUBLISHED}</lastmod>`)
    expect(llmsTxt()).toContain(`](${page}):`)
    const full = llmsFullTxt()
    // 按「## 页面标题」切段：链接必须出现在 /examples 自己那段，而不是任意位置
    const sectionOf = (url: string) =>
      full.split(/^## /m).find((chunk) => chunk.includes(`\nURL: ${url}\n`)) ?? ''
    const photo = sectionOf(page)
    for (const section of PHOTO_PAGE.sections) expect(photo).toContain(`### ${section.heading}`)
    for (const item of PHOTO_PAGE.faq ?? []) expect(photo).toContain(`Q: ${item.q}`)
    expect(sectionOf(`${SITE_URL}/examples`)).toContain(`](${page})`)
  })
})

describe('/headbop-gif-maker 可被发现', () => {
  it('站点地图 lastmod 用页面自己的日期，llms.txt 有链接，llms-full.txt 合成了完整正文；/examples 与 /gif-export-tips 正文链到本页', () => {
    const page = `${SITE_URL}/headbop-gif-maker`
    expect(sitemapXml()).toContain(`<loc>${page}</loc><lastmod>${GIF_PAGE_PUBLISHED}</lastmod>`)
    expect(llmsTxt()).toContain(`](${page}):`)
    const full = llmsFullTxt()
    const sectionOf = (url: string) =>
      full.split(/^## /m).find((chunk) => chunk.includes(`\nURL: ${url}\n`)) ?? ''
    const gif = sectionOf(page)
    for (const section of GIF_PAGE.sections) expect(gif).toContain(`### ${section.heading}`)
    for (const item of GIF_PAGE.faq ?? []) expect(gif).toContain(`Q: ${item.q}`)
    expect(gif).toContain(`](${SITE_URL}/gif-export-tips)`)
    expect(sectionOf(`${SITE_URL}/examples`)).toContain(`](${page})`)
    expect(sectionOf(`${SITE_URL}/gif-export-tips`)).toContain(`](${page})`)
  })
})

describe('/bpm-to-loop-calculator 可被发现', () => {
  it('站点地图 lastmod 用页面自己的日期，llms.txt 有链接，llms-full.txt 合成了完整正文；指南与 GIF 页正文链到本页', () => {
    const page = `${SITE_URL}/bpm-to-loop-calculator`
    expect(sitemapXml()).toContain(`<loc>${page}</loc><lastmod>${BPM_PAGE_PUBLISHED}</lastmod>`)
    expect(llmsTxt()).toContain(`](${page}):`)
    const full = llmsFullTxt()
    const sectionOf = (url: string) =>
      full.split(/^## /m).find((chunk) => chunk.includes(`\nURL: ${url}\n`)) ?? ''
    const bpm = sectionOf(page)
    for (const section of BPM_PAGE.sections) expect(bpm).toContain(`### ${section.heading}`)
    for (const item of BPM_PAGE.faq ?? []) expect(bpm).toContain(`Q: ${item.q}`)
    expect(sectionOf(`${SITE_URL}/how-to-make-headbop-animation`)).toContain(`](${page})`)
    expect(sectionOf(`${SITE_URL}/headbop-gif-maker`)).toContain(`](${page})`)
  })
})
