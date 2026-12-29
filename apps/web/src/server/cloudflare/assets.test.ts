import { readdirSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { EXAMPLE_FILES } from '../../features/headbop/examples.files.ts'
import { RANGE_VIDEO, staticAsset, staticFileResponse } from './assets.ts'

/** 只含给定文件的 ASSETS；与 html_handling 为 none 的静态层一样只按完整文件名查找 */
function assets(files: Record<string, () => Response>) {
  const fetch = vi.fn(
    async (request: Request) =>
      files[new URL(request.url).pathname]?.() ?? new Response('missing', { status: 404 }),
  )
  return { fetch } as unknown as Cloudflare.Env['ASSETS'] & { fetch: typeof fetch }
}
const get = (path: string, init?: RequestInit) => new Request(`https://a.example${path}`, init)

describe('预渲染页查找（前置 Worker 用）', () => {
  it('命中时返回页面，未命中返回 null', async () => {
    const pages = assets({ '/about.html': () => new Response('about') })
    expect(await (await staticAsset(get('/about'), pages))?.text()).toBe('about')
    expect(await staticAsset(get('/login'), pages)).toBeNull()
  })

  it('候选文件的地址被静态层跳转时不算命中，不转发；304 照常返回', async () => {
    const run = (status: number) =>
      staticAsset(
        get('/item'),
        assets({
          '/item.html': () => new Response(null, { status, headers: { location: '/item' } }),
        }),
      )
    for (const status of [301, 302, 307, 308]) expect(await run(status)).toBeNull()
    expect((await run(304))?.status).toBe(304)
  })
})

describe('主 Worker 的静态文件', () => {
  it('前置没有而主 Worker 有的脚本照常返回', async () => {
    const files = assets({ '/assets/new.js': () => new Response('new') })
    expect(await (await staticFileResponse(get('/assets/new.js'), files))?.text()).toBe('new')
  })

  it.each(['GET', 'HEAD', 'POST'])('%s 不存在的静态文件是不缓存的 404', async (method) => {
    const response = await staticFileResponse(get('/assets/old.js', { method }), assets({}))
    expect(response?.status).toBe(404)
    expect(response?.headers.get('cache-control')).toBe('no-store')
  })

  it('其他路径不查静态文件，交给页面处理', async () => {
    const files = assets({ '/about.html': () => new Response('about') })
    expect(await staticFileResponse(get('/about'), files)).toBeNull()
    expect(files.fetch).not.toHaveBeenCalled()
  })
})

describe('画廊视频分段（Safari 播放 <video> 需要）', () => {
  it('画廊目录里的视频都登记过体积且不大：分段时整份读进内存，路径写法也都认', () => {
    const dir = new URL('../../../public/examples/', import.meta.url)
    const videos = readdirSync(dir).filter((name) => /\.(?:mp4|webm)$/.test(name))
    expect(videos.length).toBeGreaterThan(0)
    for (const name of videos) {
      const file = EXAMPLE_FILES[name.replace(/\.\w+$/, '')]
      expect(file?.bytes, name).toBeLessThan(4 * 1024 * 1024)
      expect(RANGE_VIDEO.test(`/examples/${name}`), name).toBe(true)
    }
  })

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

  it('画廊视频：单段 Range 返回 206 与对应字节，Content-Range 写明总长', async () => {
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

  it('其他目录的视频与其他静态文件带 Range 仍原样 200', async () => {
    const assets = assetsWith()
    for (const path of [
      '/examples/nested/a.mp4',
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

  it('画廊视频：HEAD、304、带编码与多段都原样返回', async () => {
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
