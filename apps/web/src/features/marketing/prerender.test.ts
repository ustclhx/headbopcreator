import { describe, expect, it } from 'vitest'
import { isPrerenderedPath, prerenderEntryPages } from './prerender.ts'

const locales = ['en', 'zh']

describe('预渲染范围（tasks.md 3.1、3.3）', () => {
  it('首页、博客、法律页与文档在各语言下都预渲染', () => {
    for (const path of ['/', '/zh', '/zh/', '/blog', '/blog/welcome', '/zh/blog/tags/guide']) {
      expect(isPrerenderedPath(path, locales), path).toBe(true)
    }
    for (const path of ['/legal/refund', '/zh/legal/privacy', '/docs', '/zh/docs/configuration']) {
      expect(isPrerenderedPath(path, locales), path).toBe(true)
    }
  })

  it('依赖数据库或会话的页面不预渲染', () => {
    for (const path of ['/pricing', '/zh/pricing', '/login', '/app', '/blogger', '/fr/blog']) {
      expect(isPrerenderedPath(path, locales), path).toBe(false)
    }
  })

  it('/examples 页面预渲染，同名目录下的下载文件不当页面渲染', () => {
    for (const path of ['/examples', '/zh/examples'])
      expect(isPrerenderedPath(path, locales), path).toBe(true)
    for (const path of [
      '/examples/shiba-side-tilt.gif',
      '/examples/alien-phonk.mp4',
      '/blog/cover.webp',
    ])
      expect(isPrerenderedPath(path, locales), path).toBe(false)
  })

  it('入口为各语言首页：默认语言无前缀', () => {
    expect(prerenderEntryPages(locales, 'en')).toEqual([{ path: '/' }, { path: '/zh' }])
  })
})
