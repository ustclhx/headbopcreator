import { afterEach, describe, expect, it, vi } from 'vitest'

vi.stubGlobal('__FRONT_SECURITY__', { clarity: false, pvuv: true, privatePaths: ['/create'] })
vi.stubGlobal('__APP_VERSION__', 'commit-sha')
vi.stubGlobal('__FRONT_PROJECT__', {
  crawler: { pvuv: { sites: {}, fallback: 'site-id' }, locales: ['en', 'zh'] },
})

import front from './index.ts'

const FILES: Record<string, string> = {
  '/index.html': 'home',
  '/robots.txt': 'robots',
  '/llms.txt': 'llms',
  '/sitemap.xml': 'sitemap',
  '/examples/alien-phonk.mp4': '0123456789',
}
const main = vi.fn(async () => new Response('main', { status: 404 }))

function call(url: string, headers: Record<string, string> = {}, token?: string) {
  const pending: Promise<unknown>[] = []
  const env = {
    ASSETS: {
      fetch: async (request: Request) => {
        const body = FILES[new URL(request.url).pathname]
        return body === undefined ? new Response(null, { status: 404 }) : new Response(body)
      },
    },
    MAIN: { fetch: main },
    ...(token && { PVUV_INGEST_TOKEN: token }),
  }
  const response = front.fetch(
    new Request(url, { headers }) as Parameters<typeof front.fetch>[0],
    env as unknown as Parameters<typeof front.fetch>[1],
    { waitUntil: (work: Promise<unknown>) => pending.push(work) } as unknown as ExecutionContext,
  )
  return { response, pending }
}

afterEach(() => {
  vi.restoreAllMocks()
  main.mockClear()
})

describe('www 跳转', () => {
  it.each([
    '/',
    '/create?mode=video',
    '/robots.txt',
    '/llms-full.txt',
    '/sitemap.xml',
    '/api/health',
  ])('www%s 301 到主域同一地址，不转给主 Worker', async (path) => {
    const response = await call(`https://www.headbopcreator.com${path}`).response
    expect(response.status).toBe(301)
    expect(response.headers.get('location')).toBe(`https://headbopcreator.com${path}`)
    expect(main).not.toHaveBeenCalled()
  })

  it('主域不跳转，爬虫文件由前置直接返回', async () => {
    for (const [path, body] of [
      ['/', 'home'],
      ['/robots.txt', 'robots'],
      ['/sitemap.xml', 'sitemap'],
    ])
      expect(await (await call(`https://headbopcreator.com${path}`).response).text()).toBe(body)
    expect(main).not.toHaveBeenCalled()
  })
})

it('画廊视频经前置分段返回', async () => {
  const response = await call('https://headbopcreator.com/examples/alien-phonk.mp4', {
    range: 'bytes=2-4',
  }).response
  expect(response.status).toBe(206)
  expect(response.headers.get('content-range')).toBe('bytes 2-4/10')
  expect(await response.text()).toBe('234')
})

describe('爬虫上报', () => {
  const bot = { 'user-agent': 'Mozilla/5.0 (compatible; GPTBot/1.3)' }
  const report = async (path: string, token?: string, headers = bot) => {
    const send = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}'))
    const { response, pending } = call(`https://headbopcreator.com${path}`, headers, token)
    await response
    await Promise.all(pending)
    const [url, init] = send.mock.calls[0] ?? []
    return { url, hit: init && JSON.parse(String(init.body)).hits[0] }
  }

  it('预渲染页、爬虫文件与主 Worker 的响应都上报，带最终状态码', async () => {
    for (const [path, status] of [
      ['/', 200],
      ['/llms.txt', 200],
      ['/missing', 404],
    ] as const) {
      const { url, hit } = await report(path, 'token')
      expect(url).toBe('https://api.pvuv.ai/v1/sites/site-id/crawler_hits')
      expect(hit).toMatchObject({ path, status })
      vi.restoreAllMocks()
    }
  })

  it('没有令牌、普通浏览器都不上报', async () => {
    expect((await report('/')).url).toBeUndefined()
    vi.restoreAllMocks()
    expect((await report('/', 'token', { 'user-agent': 'Mozilla/5.0 Chrome/131' })).url).toBe(
      undefined,
    )
  })

  it('上报失败不影响页面', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('network'))
    const { response, pending } = call('https://headbopcreator.com/', bot, 'token')
    expect((await response).status).toBe(200)
    await expect(Promise.all(pending)).resolves.toBeDefined()
  })
})
