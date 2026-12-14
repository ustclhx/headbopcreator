import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

it('仅带指纹的资源和分享卡片字体缓存一年，分享图缓存一天', () => {
  const headers = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8')
  // 列出所有缓存规则，防止通配符或单独的 HTML 规则让访客一直看到旧页面。
  const rules = []
  let path = ''
  for (const line of headers.split('\n')) {
    if (/^[^\s#]/.test(line)) path = line.trim()
    const cache = line.match(/^\s+Cache-Control:\s*(.*)/i)
    if (cache) rules.push([path, cache[1]?.trim()])
  }
  expect(rules).toEqual([
    ['/assets/*', 'public, max-age=31536000, immutable'],
    ['/og/*', 'public, max-age=86400'],
    ['/fonts/share-card/*', 'public, max-age=31536000, immutable'],
    ['/robots.txt', 'public, max-age=3600'],
    ['/llms.txt', 'public, max-age=3600'],
    ['/llms-full.txt', 'public, max-age=3600'],
    ['/sitemap.xml', 'public, max-age=3600'],
  ])
})

it('四个爬虫文件声明 UTF-8 类型并缓存一小时', () => {
  const headers = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8')
  const blocks = new Map(
    headers
      .split(/\n\s*\n/)
      .map((block) => block.split('\n').filter((line) => line && !line.startsWith('#')))
      .filter((lines) => lines.length > 0)
      .map((lines) => [lines[0]?.trim(), lines.slice(1).map((line) => line.trim())]),
  )
  expect(blocks.get('/robots.txt')).toEqual([
    'Content-Type: text/plain; charset=utf-8',
    'Cache-Control: public, max-age=3600',
  ])
  expect(blocks.get('/llms.txt')).toEqual(blocks.get('/robots.txt'))
  expect(blocks.get('/llms-full.txt')).toEqual(blocks.get('/robots.txt'))
  expect(blocks.get('/sitemap.xml')).toEqual([
    'Content-Type: application/xml; charset=utf-8',
    'Cache-Control: public, max-age=3600',
  ])
})
