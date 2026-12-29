import { decodePath, isStaticFile, missingStaticFile } from '../static-files.ts'

/**
 * 主 Worker 收到的静态文件请求（static-files.ts），多数是前置没有、转过来再查一次的：文件不存在，或地址带转义而文件存在（静态层答 307 到规范地址，原样返回）。
 * 真的没有时回不缓存的 404，不渲染页面；其他路径返回 null。
 */
export async function staticFileResponse(
  request: Request,
  assets: Cloudflare.Env['ASSETS'] | undefined,
): Promise<Response | null> {
  if (!isStaticFile(request)) return null
  if (!assets || !readable(request)) return missingStaticFile()
  const asset = await assets.fetch(request)
  if (asset.status !== 404) return asset
  await asset.body?.cancel()
  return missingStaticFile()
}

/**
 * WebSocket 升级（agents 插件的 /agents/*）不查静态资源：本地 dev 中 ASSETS 是 Vite 的 Node 服务，
 * 收到升级请求会让 miniflare 断言失败并退出 dev 进程。
 */
const readable = (request: Request) =>
  (request.method === 'GET' || request.method === 'HEAD') &&
  request.headers.get('upgrade')?.toLowerCase() !== 'websocket'

/**
 * 地址可能对应的文件与它的规范地址，靠前的优先。wrangler.jsonc 的 html_handling 为 none（否则静态层会不经 Worker 直接
 * 返回预渲染页，缺安全头也不过项目闸门），前置 Worker 在这里沿用平台默认 auto-trailing-slash 的对应关系：
 * https://developers.cloudflare.com/workers/static-assets/routing/advanced/html-handling/ （2026-12-24 核对）
 */
function pageFiles(path: string): [file: string, address: string][] {
  const cut = (suffix: string) => path.slice(0, -suffix.length)
  let files: [string, string][]
  if (path.endsWith('/index.html'))
    files = [
      [path, cut('index.html')],
      [`${cut('/index.html')}.html`, cut('/index.html')],
    ]
  else if (path.endsWith('.html'))
    files = [
      [path, cut('.html')],
      [`${cut('.html')}/index.html`, `${cut('.html')}/`],
    ]
  else if (path.endsWith('/'))
    files = [
      [`${path}index.html`, path],
      [`${cut('/')}.html`, cut('/')],
    ]
  else if (path.endsWith('/index'))
    files = [
      [path, path],
      [`${path}.html`, cut('index')],
      [`${cut('/index')}.html`, cut('/index')],
    ]
  else
    files = [
      [path, path],
      [`${path}.html`, path],
      [`${path}/index.html`, `${path}/`],
    ]
  return files.filter(([, address]) => address)
}

const encodePath = (path: string) => path.split('/').map(encodeURIComponent).join('/')

/** 3xx（304 除外）是静态层对别的地址的跳转，不是找到了文件：转发会让访客跳到候选文件的地址，甚至来回循环 */
const isFile = ({ status }: Response) =>
  status !== 404 && (status < 300 || status === 304 || status >= 400)

/** 前置 Worker 用：命中的预渲染页面或其他静态文件；地址不是规范写法时 307 到规范地址；未命中返回 null。 */
export async function staticAsset(
  request: Request,
  assets: Cloudflare.Env['ASSETS'] | undefined,
): Promise<Response | null> {
  if (!assets || !readable(request)) return null
  const url = new URL(request.url)
  const files = pageFiles(decodePath(url.pathname))
  const responses = await Promise.all(
    files.map(([file]) =>
      assets.fetch(new Request(new URL(encodePath(file) + url.search, url), request)),
    ),
  )
  const found = responses.findIndex(isFile)
  const address = encodePath(files[found]?.[1] ?? '')
  const moved = found >= 0 && address !== url.pathname
  await Promise.all(
    responses.map((response, index) =>
      index === found && !moved ? undefined : response.body?.cancel(),
    ),
  )
  if (moved) return new Response(null, { status: 307, headers: { location: address + url.search } })
  const response = responses[found]
  return response ? byteRange(request, response) : null
}

/**
 * 支持分段的静态文件：只有画廊视频。目录里的视频都由生成脚本写出并登记体积（features/headbop/examples.files.ts，每个约 2 MB，
 * assets.test.ts 核对），所以整份读进内存再切片；其余文件一律原样透传。这里不引用那份清单：前置 Worker 有体积上限。
 */
export const RANGE_VIDEO = /^\/examples\/[a-z0-9-]+\.(?:mp4|webm)$/

/**
 * 按 Range 请求头切出画廊视频的一段（206）。Workers 静态资源对 Range 一律回 200 整份，需要分段时让该路径先走
 * Worker 再自行返回 206（https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/#range-requests ，
 * 2026-12-15 核对；同日线上实测静态文件带 Range 仍回 200 整份）。Safari 播放 <video> 要求服务器支持分段。
 * 只处理 RANGE_VIDEO 匹配、未编码的 GET 单段请求；If-Range 与强 ETag 不一致时回整份；
 * 格式不对或多段的 Range 按规范忽略；超出文件的回 416。其余响应（含 HEAD、304）原样返回，不重建。
 */
export async function byteRange(request: Request, asset: Response): Promise<Response> {
  const range = request.headers.get('range')
  if (request.method !== 'GET' || !range || asset.status !== 200 || !asset.body) return asset
  if (!RANGE_VIDEO.test(new URL(request.url).pathname)) return asset
  if (asset.headers.has('content-encoding')) return asset
  const ifRange = request.headers.get('if-range')
  if (ifRange !== null) {
    // 强比较：只认相同的强 ETag；日期形式与弱 ETag 都回整份
    const etag = asset.headers.get('etag')
    if (!etag || etag.startsWith('W/') || ifRange.trim() !== etag) return asset
  }
  const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim())
  if (!match || (match[1] === '' && match[2] === '')) return asset
  const bytes = new Uint8Array(await asset.arrayBuffer())
  const size = bytes.byteLength
  const headers = new Headers(asset.headers)
  headers.set('accept-ranges', 'bytes')
  const suffix = match[1] === ''
  const [start, end] = suffix
    ? [Math.max(0, size - Number(match[2])), size - 1]
    : [Number(match[1]), Math.min(size - 1, match[2] === '' ? size - 1 : Number(match[2]))]
  if (size === 0 || start >= size || start > end || (suffix && Number(match[2]) === 0)) {
    headers.set('content-range', `bytes */${size}`)
    headers.delete('content-length')
    return new Response(null, { status: 416, headers })
  }
  headers.set('content-range', `bytes ${start}-${end}/${size}`)
  headers.set('content-length', String(end - start + 1))
  return new Response(bytes.subarray(start, end + 1), { status: 206, headers })
}
