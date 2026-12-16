import { describe, expect, it } from 'vitest'
import {
  AI_PAGE_PUBLISHED,
  CONTENT_UPDATED,
  PAGES,
  PHOTO_PAGE_PUBLISHED,
  SITE_URL,
} from '../src/features/headbop/content.ts'
import { PHOTO_PAGE } from '../src/features/headbop/photo-page.ts'
import { PRIVATE_PATHS } from '../src/features/seo/private-paths.ts'
import { llmsFullTxt, llmsTxt, robotsTxt, sitemapXml } from './generate-crawler-files.ts'

describe('robots.txt（public/ 静态文件）', () => {
  it('每个抓取器分组都禁止收录登录后页面、接口与购买跳转', () => {
    const groups = robotsTxt()
      .split('\n\n')
      .filter((group) => group.startsWith('User-agent:'))
    expect(groups.length).toBeGreaterThan(1)
    for (const group of groups)
      for (const path of PRIVATE_PATHS) expect(group).toContain(`Disallow: ${path}\n`)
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

describe('robots.txt 排除需要登录的页面', () => {
  it('Disallow 含 /create 与登录相关页', () => {
    const body = robotsTxt()
    for (const path of ['/create', '/login', '/account', '/app'])
      expect(body).toContain(`Disallow: ${path}\n`)
  })
})
