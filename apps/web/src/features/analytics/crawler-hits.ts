// pvuv.ai 爬虫上报（https://api.pvuv.ai/docs/crawler-sync.md，2026-12-14 核对）。
// 浏览器脚本看不到不执行 JS 的 AI 助手与搜索引擎爬虫；Worker 在响应之后把命中的抓取异步报给 pvuv，
// 由 pvuv 按爬虫官方 IP 段核验。上报失败、超时或未配置令牌都不影响页面响应，也不写日志。
import { pvuvSite, resolvePlausibleSite } from '@headbopcreator/config'
import {
  isPvuvAppAreaPath,
  pvuvPrefixEnds,
  pvuvRoute,
  pvuvRouteKeys,
} from '@headbopcreator/shared/route-path'
import { templateConfig } from '../../server/template-config.ts'
import { INDEXNOW_KEY } from '../headbop/content.ts'
import { APP_AREA_PREFIXES } from '../i18n/app-area.ts'
import { requestLogPath } from '../seo/indexnow-key.ts'
import { PVUV_TOKEN_PATHS, rewritePvuvPath } from './pvuv-rewrite.ts'

export const PVUV_CRAWLER_HITS_ORIGIN = 'https://api.pvuv.ai'

/** 文档给出的爬虫 UA 列表（忽略大小写） */
const CRAWLERS =
  /chatgpt-user|oai-searchbot|gptbot|perplexity-user|perplexitybot|claude-user|claude-searchbot|claudebot|bingbot|googlebot|applebot|duckduckbot|duckassistbot|yandexbot|meta-externalagent|bytespider/i
/** 有扩展名且不是 .html/.htm/.txt/.xml/.md 的路径是静态资源，不上报 */
const ASSET = /\.(?!(?:html?|txt|xml|md)$)[a-z0-9]{1,8}$/i
/** 上报请求的超时：只占 waitUntil 的后台时间，不影响已返回的页面 */
const TIMEOUT_MS = 3000

declare const outbound: unique symbol
type OutboundPath = string & { readonly [outbound]: true }

export interface CrawlerHit {
  ua: string
  path: OutboundPath
  ip?: string
  status: number
  asn?: number
  as_org?: string
  ts: number
  id: string
}

interface CfProperties {
  asn?: unknown
  asOrganization?: unknown
}

const excluded = [...APP_AREA_PREFIXES, '/share-card']

/** 唯一生成外发路径的入口。原文和归一化路径任一命中内部路由都不报。 */
function outboundPath(url: string): OutboundPath | null {
  // URL 会消掉点段、把反斜杠转成斜杠，必须另取请求里的路径原文。
  const raw = /^[a-z]+:\/\/[^/\\?#]*([^?#]*)/i.exec(url)?.[1] || '/'
  let pathname = new URL(url).pathname
  const keys = pvuvRouteKeys(pathname)
  if (!keys) return null
  if (
    [raw, pathname, `/${keys.join('/')}`].some(
      (path) => path.startsWith('/api/') || path.startsWith('/_') || ASSET.test(path),
    )
  )
    return null
  const locales = templateConfig.i18n.locales
  // 只有 /s 会把后续路径整段折叠，可在判断前合并连续斜杠。
  if (
    pathname.includes('//') &&
    pvuvPrefixEnds(pvuvRoute(pathname, locales), keys, '/s', locales).length > 0
  )
    pathname = pathname.replace(/\/{2,}/g, '/')
  const original = pvuvRoute(raw, locales)
  const keyFile = requestLogPath(raw) !== raw
  // 日志规则也接受密钥文件末尾的多个斜杠。
  if (keyFile) pathname = pathname.replace(/\/+$/, '')
  if (
    isPvuvAppAreaPath(pathname, locales, excluded) ||
    excluded.some((prefix) => pvuvPrefixEnds(original, null, prefix, locales).length > 0)
  )
    return null

  // 日志能识别的编码密钥文件也记作模板，其余非常规路径不外发任何原文。
  if (/[\\]|%5c|\/(?:\.|%2e){1,2}(?:\/|$)/i.test(raw)) return '/{nonstandard}' as OutboundPath
  if (keyFile) return '/{key}.txt' as OutboundPath
  if (raw.includes('%') || pathname.includes('%')) return '/{nonstandard}' as OutboundPath
  if (pathname.toLowerCase().includes(INDEXNOW_KEY.toLowerCase()))
    return '/{key}.txt' as OutboundPath
  return rewritePvuvPath(pathname, {
    tokenPaths: PVUV_TOKEN_PATHS,
    locales,
    appAreaPrefixes: APP_AREA_PREFIXES,
  }) as OutboundPath
}

/** 本次请求需要上报时返回一条 hit，否则返回 null。 */
export function crawlerHit(
  request: Request,
  status: number,
  now: number = Date.now(),
  id: string = crypto.randomUUID(),
): CrawlerHit | null {
  if (request.method !== 'GET' && request.method !== 'HEAD') return null
  const ua = request.headers.get('user-agent') ?? ''
  if (!CRAWLERS.test(ua)) return null
  const path = outboundPath(request.url)
  if (!path) return null
  const hit: CrawlerHit = { ua, path, status, ts: now, id }
  const ip = request.headers.get('cf-connecting-ip')
  if (ip) hit.ip = ip
  const cf = (request as Request & { cf?: CfProperties }).cf
  if (typeof cf?.asn === 'number') hit.asn = cf.asn
  if (typeof cf?.asOrganization === 'string') hit.as_org = cf.asOrganization
  return hit
}

export interface CrawlerReportEnv {
  PVUV_SITE?: string | undefined
  PVUV_SITES?: string | undefined
  PVUV_INGEST_TOKEN?: string | undefined
}

/**
 * 命中时把上报放进 waitUntil；未配置令牌或 site、不是爬虫页面请求时什么都不做。
 * site 与页面统计一致（pvuvSite）：PVUV_SITES 按访问域名选择，未登记的域名用 PVUV_SITE；随 features.analytics 关闭。
 */
export function reportCrawlerHit(
  request: Request,
  status: number,
  analytics: 'plausible' | 'posthog' | false,
  env: CrawlerReportEnv,
  waitUntil: (pending: Promise<unknown>) => void,
  send: typeof fetch = fetch,
): void {
  const token = env.PVUV_INGEST_TOKEN?.trim()
  if (!token) return
  const hit = crawlerHit(request, status)
  if (!hit) return
  const site = crawlerSite(analytics, env, new URL(request.url).hostname)
  if (!site) return
  waitUntil(
    send(`${PVUV_CRAWLER_HITS_ORIGIN}/v1/sites/${encodeURIComponent(site)}/crawler_hits`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ hits: [hit] }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
      .then((response) => response.body?.cancel())
      .catch(() => {
        // 吞掉网络错误与超时：上报是附加统计，不打日志避免爬虫高峰刷屏
      }),
  )
}

function crawlerSite(
  analytics: 'plausible' | 'posthog' | false,
  env: CrawlerReportEnv,
  host: string,
): string {
  const configured = pvuvSite(analytics, env)
  return configured ? resolvePlausibleSite(configured.sites, configured.fallback, host) : ''
}
