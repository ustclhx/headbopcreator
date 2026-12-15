import * as projectGate from '../project-gate.ts'

/** 项目闸门（server/project-gate.ts）收到的上下文；钩子运行在环境校验与运行时之前。 */
export interface ProjectGateContext {
  env: Cloudflare.Env
  /** 环境校验是否通过；失败时钩子仍先执行，之后动态请求返回 500。 */
  envValid: boolean
}

/** Response 直接返回；Request 为只用于查找静态资源的改写请求；undefined 表示不处理。 */
export type ProjectGateResult = Response | Request | undefined

export interface ProjectGate {
  staticFirst: boolean
  gateProjectRequest(
    request: Request,
    context: ProjectGateContext,
  ): ProjectGateResult | Promise<ProjectGateResult>
}

/**
 * 运行时之前的响应：先经项目闸门，再查预渲染静态资源；null 表示交给环境校验结果与 TanStack Start。
 * staticFirst 为 true（默认）时环境校验失败也先返回命中的静态资源（public-site-availability）；
 * 为 false 时只在校验通过后查静态资源。返回的响应都按静态响应补安全头。
 */
export async function responseBeforeRuntime(
  request: Request,
  context: ProjectGateContext,
  gate: ProjectGate = projectGate,
): Promise<Response | null> {
  const gated = await gate.gateProjectRequest(request, context)
  if (gated instanceof Response) return gated
  if (!gate.staticFirst && !context.envValid) return null
  return staticAsset(gated ?? request, context.env.ASSETS)
}

/**
 * 命中的静态资源（预渲染页面、构建产物）；未命中返回 null。
 * WebSocket 升级（agents 插件的 /agents/*）不查静态资源：本地 dev 中 ASSETS 是 Vite 的 Node 服务，
 * 收到升级请求会让 miniflare 断言失败并退出 dev 进程。
 */
export async function staticAsset(
  request: Request,
  assets: Cloudflare.Env['ASSETS'] | undefined,
): Promise<Response | null> {
  if (!assets || (request.method !== 'GET' && request.method !== 'HEAD')) return null
  if (request.headers.get('upgrade')?.toLowerCase() === 'websocket') return null
  const asset = await assets.fetch(request)
  if (asset.status === 404) {
    await asset.body?.cancel()
    return null
  }
  return byteRange(request, asset)
}

/** 支持分段的静态文件：只有 /examples 画廊的视频（Safari 播放 <video> 要求服务器支持分段） */
const RANGE_PATH = /^\/examples\/[\w-]+\.(?:mp4|webm)$/
/** 分段要先把整个文件读进内存，超过上限的照常回整份；画廊视频每个约 2 MB */
export const RANGE_MAX_BYTES = 8 * 1024 * 1024

/**
 * 按 Range 请求头切出画廊视频的一段（206）。Workers 静态资源对 Range 一律回 200 整份，需要分段时让该路径先走
 * Worker 再自行返回 206（https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/#range-requests ，
 * 2026-12-15 核对；同日线上实测静态文件带 Range 仍回 200 整份）。
 * 只处理 RANGE_PATH 下未编码、不超过上限（声明长度或实际读到的长度）的 GET 单段请求；If-Range 与强 ETag 不一致时回整份；
 * 格式不对或多段的 Range 按规范忽略；超出文件的回 416。其余响应（含 HEAD、304）原样返回，不重建。
 */
export async function byteRange(request: Request, asset: Response): Promise<Response> {
  const range = request.headers.get('range')
  if (request.method !== 'GET' || !range || asset.status !== 200 || !asset.body) return asset
  if (!RANGE_PATH.test(new URL(request.url).pathname)) return asset
  if (asset.headers.has('content-encoding')) return asset
  // 静态资源绑定的响应不一定带 Content-Length（本地实测为流式无长度）；带了就先按它拦超上限的
  const declared = asset.headers.get('content-length')
  if (declared !== null && !(Number(declared) <= RANGE_MAX_BYTES)) return asset
  const ifRange = request.headers.get('if-range')
  if (ifRange !== null) {
    // 强比较：只认相同的强 ETag；日期形式与弱 ETag 都回整份
    const etag = asset.headers.get('etag')
    if (!etag || etag.startsWith('W/') || ifRange.trim() !== etag) return asset
  }
  const match = /^bytes=(\d*)-(\d*)$/.exec(range.trim())
  if (!match || (match[1] === '' && match[2] === '')) return asset
  const read = await readCapped(asset.body, RANGE_MAX_BYTES)
  if (!read.bytes) return new Response(read.stream, { status: 200, headers: asset.headers })
  const { bytes } = read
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

/**
 * 最多读 cap 字节：没超就返回全部字节；超了不再往下读，返回「已读部分 + 剩余流」拼回的完整流，照常回整份。
 */
async function readCapped(
  body: ReadableStream<Uint8Array>,
  cap: number,
): Promise<
  | { bytes: Uint8Array<ArrayBuffer>; stream?: never }
  | { bytes?: never; stream: ReadableStream<Uint8Array> }
> {
  const reader = body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
    total += value.byteLength
    if (total > cap) {
      return {
        stream: new ReadableStream<Uint8Array>({
          start(controller) {
            for (const chunk of chunks) controller.enqueue(chunk)
          },
          async pull(controller) {
            const next = await reader.read()
            if (next.done) controller.close()
            else controller.enqueue(next.value)
          },
          cancel(reason) {
            return reader.cancel(reason)
          },
        }),
      }
    }
  }
  const bytes = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  return { bytes }
}
