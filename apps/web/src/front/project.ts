// 项目自有：模板只创建本文件，之后不再修改。前置 Worker（front/index.ts）是全站唯一的公开入口，两个钩子都在这里执行。
// 只引用轻量模块：这里的代码会让每个页面的冷启动变慢，大小与启动耗时有上限。
import { reportCrawlerHit } from '../features/analytics/crawler-hits.ts'
import type { FinalResponseContext, FrontEnv, ProjectGateResult } from './contract.ts'
import type { FrontProjectConfig } from './project-config.ts'

/** 项目钩子需要的密钥在这里声明，名称同时登记在 wrangler.front.jsonc 的 secrets.required。 */
export type ProjectFrontEnv = FrontEnv & {
  /** pvuv 爬虫上报的只写令牌；没有时不上报 */
  PVUV_INGEST_TOKEN?: string
}

/** 构建时注入（scripts/front-project.ts） */
declare const __FRONT_PROJECT__: FrontProjectConfig

const CANONICAL_HOST = 'headbopcreator.com'

/**
 * 早于静态页生效的规则，例如 www 跳转、按域名选预渲染目录、非本站语言前缀返回 404。返回值：
 *   - Response：直接作为响应返回，不再查静态文件与主 Worker；
 *   - Request：只用于查找静态文件的改写请求（例如把 /about 改为 /sites/b/about），未命中时转给主 Worker 的仍是原始请求；
 *   - undefined：不处理。
 * 静态目录（server/static-files.ts）里的文件由静态层直接返回，不经过这里。
 */
export function gateProjectRequest(request: Request, _env: ProjectFrontEnv): ProjectGateResult {
  // www 子域 301 到主域，路径与查询串不变；其余请求沿用模板流程
  const url = new URL(request.url)
  if (url.hostname !== `www.${CANONICAL_HOST}`) return undefined
  url.hostname = CANONICAL_HOST
  return Response.redirect(url.toString(), 301)
}

/**
 * 经过前置的每个响应（预渲染页、闸门、主 Worker）返回前调用一次，WebSocket 除外；能读到最终状态码，适合爬虫上报与整站 noindex。
 * 改响应头用 `withResponseHeaders(response, { 'x-robots-tag': 'noindex' })`（./response.ts），不要自己重建响应。
 * 例外：静态目录（server/static-files.ts）里存在的文件由静态层直接返回，不到这里；它们的响应头写在 public/_headers，
 * 整站 noindex 时在其中还没有 X-Robots-Tag 的目录下加上 `X-Robots-Tag: noindex`（模板是 /assets/*），不要写进 `/*`，同名头会重复。
 * 请求体可能已转给主 Worker，不能再读。抛错时只记录事件名与错误类型，并返回原响应。
 * 钩子里需要更多定位信息的，自己记录固定文字，不要把异常正文写进日志。
 */
export function finalizeResponse(
  request: Request,
  response: Response,
  { env, waitUntil }: FinalResponseContext<ProjectFrontEnv>,
): Response {
  // 带最终状态码上报 AI 与搜索爬虫的抓取；放在后台，访客不用等
  reportCrawlerHit(
    request,
    response.status,
    __FRONT_PROJECT__.crawler,
    env.PVUV_INGEST_TOKEN,
    waitUntil,
  )
  return response
}
