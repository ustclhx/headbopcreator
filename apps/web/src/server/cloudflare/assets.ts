import { EXAMPLE_FILES } from '../../features/headbop/examples.files.ts'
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

/**
 * 支持分段的静态文件：只有画廊里登记过的视频（examples.files.ts，生成脚本已核对体积，每个约 2 MB）。
 * 文件已知且小，整份读进内存再切片；不在名单里的一律原样透传。
 */
const RANGE_FILES: ReadonlySet<string> = new Set(
  Object.entries(EXAMPLE_FILES)
    .filter(([, file]) => file.ext === 'mp4' || file.ext === 'webm')
    .map(([id, file]) => `/examples/${id}.${file.ext}`),
)

/**
 * 按 Range 请求头切出画廊视频的一段（206）。Workers 静态资源对 Range 一律回 200 整份，需要分段时让该路径先走
 * Worker 再自行返回 206（https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/#range-requests ，
 * 2026-12-15 核对；同日线上实测静态文件带 Range 仍回 200 整份）。Safari 播放 <video> 要求服务器支持分段。
 * 只处理 RANGE_FILES 里未编码的 GET 单段请求；If-Range 与强 ETag 不一致时回整份；
 * 格式不对或多段的 Range 按规范忽略；超出文件的回 416。其余响应（含 HEAD、304）原样返回，不重建。
 */
export async function byteRange(request: Request, asset: Response): Promise<Response> {
  const range = request.headers.get('range')
  if (request.method !== 'GET' || !range || asset.status !== 200 || !asset.body) return asset
  if (!RANGE_FILES.has(new URL(request.url).pathname)) return asset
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
