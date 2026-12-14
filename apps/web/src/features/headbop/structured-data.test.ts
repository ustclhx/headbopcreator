import { describe, expect, it } from 'vitest'
import { privateMeta } from '../seo/metadata.ts'
import { isNoindexPath, markNoindex } from '../seo/private-paths.ts'
import { sitePage } from './content.ts'
import { PRESETS } from './presets.ts'
import { articleData, collectionPageData, pageBreadcrumbData } from './site-page.tsx'

describe('需要登录的页面不收录', () => {
  it('/create 与登录页输出 noindex meta 与响应头', () => {
    for (const path of ['/create', '/login', '/register', '/app/x', '/account']) {
      expect(isNoindexPath(path), path).toBe(true)
      expect(privateMeta(path)).toEqual([{ name: 'robots', content: 'noindex, nofollow' }])
      const headers = new Headers()
      markNoindex(headers, path)
      expect(headers.get('X-Robots-Tag')).toBe('noindex, nofollow')
    }
    for (const path of ['/', '/pricing', '/presets', '/createx']) {
      expect(isNoindexPath(path), path).toBe(false)
      const headers = new Headers()
      markNoindex(headers, path)
      expect(headers.has('X-Robots-Tag')).toBe(false)
    }
  })
})

describe('站内页结构化数据', () => {
  it('/presets 是 CollectionPage + ItemList，条目与预设一一对应', () => {
    const data = collectionPageData(sitePage('/presets'), PRESETS)
    expect(JSON.parse(JSON.stringify(data))).toMatchObject({
      '@type': 'CollectionPage',
      mainEntity: { '@type': 'ItemList', numberOfItems: PRESETS.length },
    })
    expect(data.mainEntity.itemListElement).toHaveLength(PRESETS.length)
    expect(data.mainEntity.itemListElement[0]).toMatchObject({
      position: 1,
      name: PRESETS[0]?.name,
      url: `https://headbopcreator.com${PRESETS[0]?.href}`,
    })
  })

  it('两篇指南是 Article + BreadcrumbList，必填字段齐全', () => {
    for (const path of ['/vector-headbop-guide', '/gif-export-tips']) {
      const page = sitePage(path)
      const article = JSON.parse(JSON.stringify(articleData(page)))
      expect(article['@type']).toBe('Article')
      expect(article.headline).toBe(page.title)
      expect(article.datePublished).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(article.author.name).toBe('Headbop Creator')
      expect(article.publisher.name).toBe('Headbop Creator')
      const crumbs = JSON.parse(JSON.stringify(pageBreadcrumbData(page)))
      expect(crumbs['@type']).toBe('BreadcrumbList')
      expect(crumbs.itemListElement.map((item: { name: string }) => item.name)).toEqual([
        'Headbop Creator',
        page.label,
      ])
    }
  })
})
