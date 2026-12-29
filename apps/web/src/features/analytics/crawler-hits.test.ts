import { pvuvSite } from '@headbopcreator/config/analytics'
import { describe, expect, it, vi } from 'vitest'
import { INDEXNOW_KEY } from '../headbop/indexnow-key.ts'
import { crawlerHit, reportCrawlerHit } from './crawler-hits.ts'

const GPTBOT =
  'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; GPTBot/1.3; +https://openai.com/gptbot'
const CHROME =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
const LOCALES = ['en', 'zh']
const TOKEN = 'ingest-token'
const site = (
  vars: Parameters<typeof pvuvSite>[1],
  analytics: 'plausible' | false = 'plausible',
) => ({
  pvuv: pvuvSite(analytics, vars),
  locales: LOCALES,
})
const config = site({ PVUV_SITE: 'wtm9aiLj' })

function request(path: string, ua: string, init: RequestInit = {}) {
  const req = new Request(`https://headbopcreator.com${path}`, {
    ...init,
    headers: { 'user-agent': ua, 'cf-connecting-ip': '20.171.1.2' },
  })
  Object.defineProperty(req, 'cf', { value: { asn: 8075, asOrganization: 'Microsoft' } })
  return req
}

function harness(send = vi.fn(async (_url: string, _init?: RequestInit) => new Response('{}'))) {
  const pending: Promise<unknown>[] = []
  return { send, pending, waitUntil: (p: Promise<unknown>) => pending.push(p) }
}

describe('crawlerHit', () => {
  it('AI 爬虫访问页面、robots/llms/sitemap 时生成上报，字段取自请求与真实状态', () => {
    const hit = crawlerHit(
      request('/pricing?ref=x', GPTBOT),
      404,
      LOCALES,
      1_700_000_000_000,
      'abcd1234',
    )
    expect(hit).toEqual({
      ua: GPTBOT,
      path: '/pricing',
      ip: '20.171.1.2',
      status: 404,
      asn: 8075,
      as_org: 'Microsoft',
      ts: 1_700_000_000_000,
      id: 'abcd1234',
    })
    for (const path of ['/', '/robots.txt', '/llms.txt', '/sitemap.xml', '/about.html', '/x.md'])
      expect(crawlerHit(request(path, 'ClaudeBot/1.0'), 200, LOCALES)?.path).toBe(path)
    expect(crawlerHit(request('/', GPTBOT), 200, LOCALES)?.id).toMatch(/^.{8,64}$/)
  })

  it('普通浏览器、/api/、/_ 开头、静态资源与非 GET/HEAD 不上报', () => {
    expect(crawlerHit(request('/', CHROME), 200, LOCALES)).toBeNull()
    for (const path of ['/api/health', '/_serverFn/x', '/assets/app.js', '/a.css', '/og/x.png'])
      expect(crawlerHit(request(path, GPTBOT), 200, LOCALES)).toBeNull()
    expect(crawlerHit(request('/', GPTBOT, { method: 'POST' }), 200, LOCALES)).toBeNull()
    expect(crawlerHit(request('/', GPTBOT, { method: 'HEAD' }), 200, LOCALES)).not.toBeNull()
  })
})

describe('crawlerHit 路径去敏（与浏览器端上报同一套）', () => {
  const token = 'FakeShare-Token_00000001'
  const pathOf = (path: string) => crawlerHit(request(path, GPTBOT), 200, LOCALES)?.path

  it('分享页令牌折叠，带语言前缀同样折叠', () => {
    expect(pathOf(`/s/sample/${token}`)).toBe('/s/:token')
    expect(pathOf(`/zh/s/sample/${token}`)).toBe('/zh/s/:token')
  })

  it('应用区不上报（含语言前缀、大小写变体）', () => {
    for (const path of ['/app/personal', '/account', '/admin/users/abc', '/zh/app/x', '/App'])
      expect(crawlerHit(request(path, GPTBOT), 200, LOCALES)).toBeNull()
  })

  it('登录页等路径里没有敏感信息的页面照常上报', () => {
    expect(pathOf('/zh/login')).toBe('/zh/login')
  })

  it('编码、带语言前缀与大小写变体的路由段按解码后的路由判断', () => {
    expect(pathOf(`/%73/sample/${token}`)).toBe('/{nonstandard}')
    expect(pathOf(`/zh/%73/sample/${token}`)).toBe('/{nonstandard}')
    expect(pathOf(`/ZH/S/Sample/${token}/`)).toBe('/ZH/S/:token')
    for (const path of [
      '/%61pp/fake-space',
      '/%61dmin/users/fake-user',
      `/%61pi/files/shared/${token}`,
      '/ZH/APP/fake-space/',
      '/zh/%41ccount',
      '/%ZZ/x',
    ])
      expect(crawlerHit(request(path, GPTBOT), 200, LOCALES), path).toBeNull()
  })

  it('前导重复斜杠与带语言的空段按路由实际认到的路径处理', () => {
    expect(pathOf(`//s/sample/${token}`)).toBe('/s/:token')
    expect(pathOf(`///s/sample/${token}`)).toBe('/s/:token')
    expect(pathOf(`//zh/s/sample/${token}`)).toBe('/zh/s/:token')
    expect(pathOf(`///%73/sample/${token}`)).toBe('/{nonstandard}')
    for (const path of ['//app/x', '/zh//app/fake-space/', `//share-card/sample/${token}.png/`])
      expect(crawlerHit(request(path, GPTBOT), 200, LOCALES), path).toBeNull()
  })

  it('分享路由前缀之后一律折叠：缺类型、多余段、令牌错位都不外发', () => {
    expect(pathOf(`/s//${token}`)).toBe('/s/:token')
    expect(pathOf(`/s/sample/${token}/extra`)).toBe('/s/:token')
    expect(pathOf(`/zh/s//${token}`)).toBe('/zh/s/:token')
    expect(pathOf(`//s/${token}`)).toBe('/s/:token')
    expect(pathOf('/s')).toBe('/s')
    // /s 前缀之外的公开页不受影响
    expect(pathOf('/blog/s/sample/article')).toBe('/blog/s/sample/article')
    expect(pathOf('/slides/intro')).toBe('/slides/intro')
  })

  it('分享卡片图片入口（含尾斜杠、编码点号）不上报', () => {
    for (const path of [
      `/share-card/sample/${token}.png`,
      `/share-card/sample/${token}.png/`,
      `/share-card/sample/${token}%2Epng`,
      `/zh/share-card/sample/${token}.png/`,
      `/%73hare-card/sample/${token}%2Epng`,
      `/%2573hare-card%2Fsample%2F${token}.png/`,
    ])
      expect(crawlerHit(request(path, GPTBOT), 200, LOCALES), path).toBeNull()
  })

  it('含 @ 的路径段被剔除，普通公开页原样', () => {
    expect(pathOf('/u/jane@example.com/profile')).toBe('/u/:token/profile')
    expect(pathOf('/blog/what-does-life-path-number-7-mean')).toBe(
      '/blog/what-does-life-path-number-7-mean',
    )
    expect(pathOf('/pricing')).toBe('/pricing')
  })
})

describe('reportCrawlerHit', () => {
  it('配置令牌时异步 POST 到 pvuv，带 Bearer 令牌与 hits 数组', async () => {
    const { send, pending, waitUntil } = harness()
    reportCrawlerHit(request('/', GPTBOT), 200, config, TOKEN, waitUntil, send as never)
    await Promise.all(pending)
    expect(send).toHaveBeenCalledOnce()
    const [url, init] = send.mock.calls[0] ?? []
    expect(url).toBe('https://api.pvuv.ai/v1/sites/wtm9aiLj/crawler_hits')
    expect(init?.method).toBe('POST')
    expect(new Headers(init?.headers).get('authorization')).toBe('Bearer ingest-token')
    const body = JSON.parse(String(init?.body))
    expect(body.hits).toHaveLength(1)
    expect(body.hits[0]).toMatchObject({ path: '/', status: 200, ip: '20.171.1.2' })
  })

  // Request 构造时会消掉点段和反斜杠，保留原始 url 才能验证上报前的判断。
  function sentBody(path: string) {
    const req = request('/', GPTBOT)
    Object.defineProperty(req, 'url', { value: `https://headbopcreator.com${path}` })
    const { send, waitUntil } = harness()
    reportCrawlerHit(req, 200, config, TOKEN, waitUntil, send as never)
    return send.mock.calls[0]?.[1]?.body
  }

  function expectMasked(path: string, expected: string) {
    const body = String(sentBody(path))
    expect(JSON.parse(body).hits[0].path).toBe(expected)
    expect(body.toLowerCase()).not.toContain(INDEXNOW_KEY.toLowerCase())
    expect(body).not.toContain(JSON.stringify(path).slice(1, -1))
  }

  it('当前与其他 IndexNow 密钥文件只上报模板，含大小写、语言和编码变体', () => {
    for (const path of [
      `/${INDEXNOW_KEY}.txt`,
      `/${INDEXNOW_KEY.toUpperCase()}.TXT`,
      `/zh/${INDEXNOW_KEY}.txt/`,
      `/${INDEXNOW_KEY}%2etxt`,
      `/%${INDEXNOW_KEY.charCodeAt(0).toString(16)}${INDEXNOW_KEY.slice(1)}.txt`,
      '/other-key-001.txt',
      '/other-key-001.txt//',
      `/a/b/${INDEXNOW_KEY}.txt`,
    ])
      expectMasked(path, '/{key}.txt')
    expect(JSON.parse(String(sentBody('/indexnow.txt'))).hits[0].path).toBe('/indexnow.txt')
  })

  it('百分号编码、点段和反斜杠只报占位，原文不进请求体', () => {
    for (const path of [
      '/blog/tags/s%2Fsample',
      '/blog/tags/AI%2FML',
      '/blog/tags/AI%5CML',
      `/${INDEXNOW_KEY}.txt/%2e%2e/page`,
      `/${INDEXNOW_KEY}.txt/%252e%252e/page`,
      `/${INDEXNOW_KEY}.txt/../page`,
      `/${INDEXNOW_KEY}.txt/./page`,
      `/./${INDEXNOW_KEY}.txt`,
      `/%5Cfoo%5Cbar/${INDEXNOW_KEY}.txt`,
      '/blog/.',
      '/blog/..',
      `/foo\\${INDEXNOW_KEY}.txt`,
      `\\foo\\${INDEXNOW_KEY}.txt`,
      `/foo%5c${INDEXNOW_KEY}.txt`,
    ])
      expectMasked(path, '/{nonstandard}')
  })

  it('原始或归一化路径命中内部地址时不发送请求体', () => {
    for (const path of [
      '/%61pi/x',
      '/%255fprivate/x',
      '/foo/../api/x',
      '/foo/%2e%2e/admin/x',
      '/api/../robots.txt',
      '/_private/../robots.txt',
      '/account/../robots.txt',
      '/zh/admin/../../robots.txt',
      '/share-card/../robots.txt',
    ])
      expect(sentBody(path)).toBeUndefined()
  })

  it('多站映射按访问域名选 site', async () => {
    const { send, pending, waitUntil } = harness()
    reportCrawlerHit(
      request('/', GPTBOT),
      200,
      site({ PVUV_SITE: 'wtm9aiLj', PVUV_SITES: 'headbopcreator.com=Other123' }),
      TOKEN,
      waitUntil,
      send as never,
    )
    await Promise.all(pending)
    expect(send.mock.calls[0]?.[0]).toBe('https://api.pvuv.ai/v1/sites/Other123/crawler_hits')
  })

  it('未配置令牌、site 或关闭统计时跳过，不进 waitUntil', () => {
    for (const [own, token] of [
      [config, undefined],
      [config, ' '],
      [site({ PVUV_SITE: '' }), TOKEN],
      [site({ PVUV_SITE: 'wtm9aiLj' }, false), TOKEN],
    ] as const) {
      const { send, pending, waitUntil } = harness()
      reportCrawlerHit(request('/', GPTBOT), 200, own, token, waitUntil, send as never)
      expect(pending).toHaveLength(0)
      expect(send).not.toHaveBeenCalled()
    }
  })

  it('上报返回 500、网络错误或超时都被吞掉', async () => {
    for (const send of [
      vi.fn(async () => new Response('boom', { status: 500 })),
      vi.fn(async () => {
        throw new TypeError('network')
      }),
      vi.fn(async () => {
        throw new DOMException('timed out', 'TimeoutError')
      }),
    ]) {
      const { pending, waitUntil } = harness(send as never)
      reportCrawlerHit(request('/', GPTBOT), 200, config, TOKEN, waitUntil, send as never)
      await expect(Promise.all(pending)).resolves.toBeDefined()
    }
  })
})
