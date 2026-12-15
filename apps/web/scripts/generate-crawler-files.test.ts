import { describe, expect, it } from 'vitest'
import { AI_PAGE_PUBLISHED, CONTENT_UPDATED, PAGES } from '../src/features/headbop/content.ts'
import { PRIVATE_PATHS } from '../src/features/seo/private-paths.ts'
import { robotsTxt, sitemapXml } from './generate-crawler-files.ts'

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

  it('页面写了 updated 时 lastmod 用它，其余用全站更新日期', () => {
    const xml = sitemapXml()
    expect(xml).toContain(
      `<loc>https://headbopcreator.com/ai-headbop-video</loc><lastmod>${AI_PAGE_PUBLISHED}</lastmod>`,
    )
    expect(xml).toContain(
      `<loc>https://headbopcreator.com/presets</loc><lastmod>${CONTENT_UPDATED}</lastmod>`,
    )
  })
})

describe('robots.txt 排除需要登录的页面', () => {
  it('Disallow 含 /create 与登录相关页', () => {
    const body = robotsTxt()
    for (const path of ['/create', '/login', '/account', '/app'])
      expect(body).toContain(`Disallow: ${path}\n`)
  })
})
