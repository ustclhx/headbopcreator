import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { type ProjectGate, responseBeforeRuntime, staticAsset } from './assets.ts'

const html = (body: string) => new Response(body, { headers: { 'content-type': 'text/html' } })

/** 只有 /about 与 /sites/b/about 两份预渲染页的 ASSETS。 */
function setup(gate: Partial<ProjectGate> = {}) {
  const fetch = vi.fn(async (request: Request) => {
    const path = new URL(request.url).pathname
    if (path === '/about.html') return html('site-a')
    if (path === '/sites/b/about.html') return html('site-b')
    return new Response('missing', { status: 404 })
  })
  const env = { ASSETS: { fetch } } as unknown as Cloudflare.Env
  const project: ProjectGate = {
    staticFirst: true,
    gateProjectRequest: () => undefined,
    ...gate,
  }
  return {
    fetch,
    run: (url: string, envValid = true) =>
      responseBeforeRuntime(new Request(url), { env, envValid }, project),
  }
}

// Vitest 里 DEV 默认为 true；这里测线上的查找方式，本地开发的单独一条
beforeEach(() => {
  vi.stubEnv('DEV', false)
})
afterEach(() => {
  vi.unstubAllEnvs()
})

it('本地开发按原地址查一次，不重新编码（/@vite/client 等由 Vite 提供）', async () => {
  vi.stubEnv('DEV', true)
  const { run, fetch } = setup()
  expect(await run('https://a.example/@id/virtual:entry')).toBeNull()
  expect(fetch.mock.calls.map(([request]) => request.url)).toEqual([
    'https://a.example/@id/virtual:entry',
  ])
})

describe('静态资源前的项目闸门', () => {
  it('默认实现不处理：命中的静态页直接返回，未命中交给运行时', async () => {
    const { run } = setup()
    expect(await (await run('https://a.example/about'))?.text()).toBe('site-a')
    expect(await run('https://a.example/login')).toBeNull()
  })

  it('候选文件的地址被静态层跳转时不算命中，不转发；304 照常返回', async () => {
    const run = (path: string, status: number, location = '/item') =>
      responseBeforeRuntime(
        new Request('https://a.example/item'),
        {
          env: {
            ASSETS: {
              fetch: async (request: Request) =>
                new URL(request.url).pathname === path
                  ? new Response(null, { status, headers: { location } })
                  : new Response(null, { status: 404 }),
            },
          } as unknown as Cloudflare.Env,
          envValid: true,
        },
        { staticFirst: true, gateProjectRequest: () => undefined },
      )
    for (const status of [301, 302, 307, 308]) expect(await run('/item.html', status)).toBeNull()
    expect((await run('/item.html', 304))?.status).toBe(304)
  })

  it('钩子返回 Response 时短路，不查静态资源', async () => {
    const { run, fetch } = setup({
      gateProjectRequest: (request) =>
        new URL(request.url).pathname.startsWith('/en/')
          ? Response.redirect('https://a.example/about', 301)
          : undefined,
    })
    const response = await run('https://a.example/en/about')
    expect(response?.status).toBe(301)
    expect(fetch).not.toHaveBeenCalled()
  })

  it('钩子改写的请求只用于查找静态资源', async () => {
    const { run, fetch } = setup({
      gateProjectRequest: (request) => {
        const url = new URL(request.url)
        if (url.hostname !== 'b.example') return undefined
        url.pathname = `/sites/b${url.pathname}`
        return new Request(url, request)
      },
    })
    expect(await (await run('https://b.example/about'))?.text()).toBe('site-b')
    expect(await (await run('https://a.example/about'))?.text()).toBe('site-a')
    // 改写后未命中：交给运行时（入口沿用原始请求）
    expect(await run('https://b.example/login')).toBeNull()
    expect(new URL(fetch.mock.calls.at(-1)?.[0].url ?? '').pathname).toMatch(/^\/sites\/b\/login/)
  })

  it('环境校验失败时钩子仍先执行，命中的静态页照常返回', async () => {
    const gate = vi.fn(() => undefined)
    const { run } = setup({ gateProjectRequest: gate })
    expect(await (await run('https://a.example/about', false))?.text()).toBe('site-a')
    expect(gate).toHaveBeenCalledWith(
      expect.any(Request),
      expect.objectContaining({ envValid: false }),
    )
  })

  it('staticFirst 为 false：校验失败时不返回静态页，钩子仍先执行；校验通过时照常返回', async () => {
    const gate = vi.fn((request: Request) =>
      new URL(request.url).pathname === '/gone' ? new Response('gone', { status: 404 }) : undefined,
    )
    const { run, fetch } = setup({ staticFirst: false, gateProjectRequest: gate })
    expect(await run('https://a.example/about', false)).toBeNull()
    expect(fetch).not.toHaveBeenCalled()
    expect((await run('https://a.example/gone', false))?.status).toBe(404)
    expect(await (await run('https://a.example/about', true))?.text()).toBe('site-a')
  })
})

describe('画廊视频分段（Safari 播放 <video> 需要）', () => {
  // examples.files.ts 里登记的两条视频
  const A = '/examples/alien-phonk.mp4'
  const B = '/examples/boba-bounce.mp4'
  const bytes = new Uint8Array([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
  /** 模拟静态资源绑定：总是回整份，带强 ETag 与长度 */
  function assetsWith(
    overrides: Record<
      string,
      Partial<{ body: BodyInit; headers: Record<string, string>; status: number }>
    > = {},
  ) {
    const fetch = vi.fn(async (request: Request) => {
      const path = new URL(request.url).pathname
      const o = overrides[path] ?? {}
      const type = path.endsWith('.mp4')
        ? 'video/mp4'
        : path.endsWith('.txt')
          ? 'text/plain'
          : 'image/webp'
      return new Response(
        request.method === 'HEAD' || o.status === 304 ? null : (o.body ?? bytes),
        {
          status: o.status ?? 200,
          // 覆盖成空字符串表示不带该响应头
          headers: Object.fromEntries(
            Object.entries({
              'content-type': type,
              'content-length': '10',
              etag: '"v1"',
              ...o.headers,
            }).filter(([, value]) => value !== ''),
          ),
        },
      )
    })
    return { fetch } as unknown as Cloudflare.Env['ASSETS']
  }
  const get = (path: string, headers: Record<string, string> = {}, method = 'GET') =>
    new Request(`https://a.example${path}`, { method, headers })
  const read = async (response: Response | null) => [
    ...new Uint8Array(await (response as Response).arrayBuffer()),
  ]

  it('登记的视频：单段 Range 返回 206 与对应字节，Content-Range 写明总长', async () => {
    const assets = assetsWith()
    const response = await staticAsset(get(A, { range: 'bytes=2-4' }), assets)
    expect(response?.status).toBe(206)
    expect(response?.headers.get('content-range')).toBe('bytes 2-4/10')
    expect(response?.headers.get('content-length')).toBe('3')
    expect(response?.headers.get('etag')).toBe('"v1"')
    expect(await read(response)).toEqual([2, 3, 4])
    expect(await read(await staticAsset(get(A, { range: 'bytes=8-' }), assets))).toEqual([8, 9])
    expect(await read(await staticAsset(get(A, { range: 'bytes=-3' }), assets))).toEqual([7, 8, 9])
  })

  it('If-Range 与强 ETag 一致才分段，不一致、弱 ETag 或日期形式回 200 整份', async () => {
    const assets = assetsWith()
    const match = await staticAsset(get(A, { range: 'bytes=0-1', 'if-range': '"v1"' }), assets)
    expect(match?.status).toBe(206)
    for (const ifRange of ['"v0"', 'W/"v1"', 'Tue, 15 Dec 2026 00:00:00 GMT']) {
      const response = await staticAsset(
        get(A, { range: 'bytes=0-1', 'if-range': ifRange }),
        assets,
      )
      expect(response?.status, ifRange).toBe(200)
      expect(await read(response), ifRange).toHaveLength(10)
    }
    const weak = assetsWith({ [A]: { headers: { etag: 'W/"v1"' } } })
    expect(
      (await staticAsset(get(A, { range: 'bytes=0-1', 'if-range': 'W/"v1"' }), weak))?.status,
    ).toBe(200)
  })

  it('不在登记名单里的视频与其他静态文件带 Range 仍原样 200', async () => {
    const assets = assetsWith()
    for (const path of [
      '/examples/not-listed.mp4',
      '/videos/a.mp4',
      '/examples/a.webp',
      '/llms-full.txt',
    ]) {
      const response = await staticAsset(get(path, { range: 'bytes=0-1' }), assets)
      expect(response?.status, path).toBe(200)
      expect(response?.headers.get('content-range'), path).toBeNull()
      expect(response?.headers.get('accept-ranges'), path).toBeNull()
      expect(await read(response), path).toHaveLength(10)
    }
  })

  it('登记的视频：HEAD、304、带编码与多段都原样返回', async () => {
    const assets = assetsWith({ [B]: { headers: { 'content-encoding': 'gzip' } } })
    expect((await staticAsset(get(A, { range: 'bytes=0-1' }, 'HEAD'), assets))?.status).toBe(200)
    expect((await staticAsset(get(B, { range: 'bytes=0-1' }), assets))?.status).toBe(200)
    const notModified = assetsWith({ [A]: { status: 304 } })
    expect((await staticAsset(get(A, { range: 'bytes=0-1' }), notModified))?.status).toBe(304)
    for (const range of ['bytes=0-1,4-5', 'items=0-1']) {
      const response = await staticAsset(get(A, { range }), assets)
      expect(response?.status, range).toBe(200)
      expect(await read(response), range).toHaveLength(10)
    }
  })

  it('超出文件的 Range 返回 416', async () => {
    const response = await staticAsset(get(A, { range: 'bytes=20-30' }), assetsWith())
    expect(response?.status).toBe(416)
    expect(response?.headers.get('content-range')).toBe('bytes */10')
  })
})
