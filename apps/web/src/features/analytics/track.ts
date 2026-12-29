import { resolvePlausibleSite } from '@headbopcreator/config'
import {
  analyticsDevice,
  analyticsProps,
  analyticsUrl,
  type ClientAnalyticsEvent,
  type CreateFunnelEvents,
  captureFirstTouch,
  encodeFirstTouch,
  FIRST_TOUCH_COOKIE,
  FIRST_TOUCH_MAX_AGE_SECONDS,
  isPvuvVisitorId,
  parseFirstTouch,
  plausibleEventName,
  readCookie,
} from '@headbopcreator/shared/analytics'
import { getLocale } from '../../paraglide/runtime.js'
import { templateConfig } from '../../server/template-config.ts'
import { isAppAreaPath } from '../i18n/app-area.ts'
import { CLARITY_BUNDLED, POSTHOG_BUNDLED } from './bundled.ts'
import { installClarityGate } from './clarity-gate.ts'
import { mayCapture } from './client.ts'
import { type MultiSiteConfig, PLAUSIBLE_CONFIG_ID } from './head.ts'
import { loadPvuv, PVUV_SCRIPT_ID, pvuvEventsActive, sendPvuvEvent } from './pvuv.ts'
import { sawTokenAddress } from './token-address.ts'

interface PlausibleQueue {
  (event: string, options: { u: string; props: Record<string, string> }): void
  q?: unknown[]
}
type AnalyticsWindow = Window & {
  plausible?: PlausibleQueue
  posthog?: { capture(event: string, properties: Record<string, unknown>): void }
}

const MAX_QUEUED = 100
const NOT_TRACKED = /^\/(?:admin|api)(?:\/|$)/

/** 无 Cookie 统计也尊重 DNT / GPC；后台与接口路径从不上报。 */
function trackingAllowed(): boolean {
  if (typeof window === 'undefined' || NOT_TRACKED.test(window.location.pathname)) return false
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean }
  const dnt = nav.doNotTrack ?? (window as Window & { doNotTrack?: string }).doNotTrack
  return !(dnt === '1' || dnt === 'yes' || nav.globalPrivacyControl === true)
}

function providerAllowed(): boolean {
  const { analytics } = templateConfig.features
  if (analytics === false) return false
  return POSTHOG_BUNDLED && analytics === 'posthog' ? mayCapture(templateConfig) : true
}

function firstTouchCookie() {
  return readCookie(document.cookie, FIRST_TOUCH_COOKIE)
}

/** 只写一次：已有 Cookie 时不覆盖，后续来访不会改变首触来源。 */
export function ensureFirstTouch() {
  if (!trackingAllowed() || !providerAllowed() || firstTouchCookie()) return
  const touch = captureFirstTouch({
    url: new URL(window.location.href),
    referrer: document.referrer,
    userAgent: navigator.userAgent,
  })
  const secure = window.location.protocol === 'https:' ? '; Secure' : ''
  // biome-ignore lint/suspicious/noDocumentCookie: 首触需在注册请求中随 Cookie 到达服务端，且公开页可能是静态预渲染。
  document.cookie = `${FIRST_TOUCH_COOKIE}=${encodeFirstTouch(touch)}; Path=/; Max-Age=${FIRST_TOUCH_MAX_AGE_SECONDS}; SameSite=Lax${secure}`
}

const CLARITY_SCRIPT_ID = 'headbopcreator-clarity'
const PLAUSIBLE_SCRIPT_ID = 'headbopcreator-plausible-script'

/** 读取多站内联配置；单站页面没有该元素，内容异常时同样按单站处理（不会自行插入脚本）。 */
function multiSiteConfig(): MultiSiteConfig | null {
  const text = document.getElementById(PLAUSIBLE_CONFIG_ID)?.textContent
  if (!text) return null
  try {
    const value = JSON.parse(text) as Partial<MultiSiteConfig>
    if (
      !value.sites ||
      typeof value.sites !== 'object' ||
      typeof value.fallback !== 'string' ||
      typeof value.scriptUrl !== 'string'
    )
      return null
    return value as MultiSiteConfig
  } catch {
    return null
  }
}

/**
 * manual 脚本只在加载时读取 data-domain，按次调用改不了 site：多站时按当前访问域名选出 site，
 * 再插入一次脚本；在此之前的事件留在 window.plausible.q，脚本加载后按序补发。
 */
function loadPlausible(scriptUrl: string, domain: string) {
  if (document.getElementById(PLAUSIBLE_SCRIPT_ID)) return
  const script = document.createElement('script')
  script.id = PLAUSIBLE_SCRIPT_ID
  script.defer = true
  script.src = scriptUrl
  script.setAttribute('data-domain', domain)
  document.head.appendChild(script)
}

/**
 * 可选热力图：默认关闭，只看公开页面，水合后到过带令牌地址的文档不启动（token-address.ts），且不进入任何事件字典（不作为转化真相源）。
 * 由客户端注入才能判断 DNT / GPC。脚本加载后会持续录制，站内导航进入应用区时整页刷新卸载它，
 * 这一步只影响主动开启 Clarity 的站点。站内进入公开页面里带令牌的地址时不刷新，由 clarity-gate.ts 就地停掉。
 */
export function startClarity(pathname: string) {
  if (!CLARITY_BUNDLED) return
  const id = templateConfig.analytics.clarityProjectId.trim()
  if (!id || !/^[a-z0-9]+$/i.test(id)) return
  const loaded = Boolean(document.getElementById(CLARITY_SCRIPT_ID))
  if (isAppAreaPath(pathname)) {
    if (loaded) window.location.reload()
    return
  }
  if (loaded || sawTokenAddress() || !trackingAllowed()) return
  // 插入脚本之前先装好出站闸
  installClarityGate()
  const script = document.createElement('script')
  script.id = CLARITY_SCRIPT_ID
  script.async = true
  script.src = `https://www.clarity.ms/tag/${id}`
  document.head.appendChild(script)
}

/**
 * 可选的 pvuv.ai 页面统计：由脚本判断是否使用访客 Cookie，
 * 随 features.analytics = false 关闭并尊重 DNT / GPC；只在公开页面、头部有 #headbopcreator-pvuv 配置时插入脚本。
 * 等浏览器空闲再加载传输闸分包，返回的 Promise 在插入（或放弃插入）后完成。
 */
export function startPvuv(pathname: string): Promise<boolean> {
  if (templateConfig.features.analytics === false || !trackingAllowed())
    return Promise.resolve(false)
  return loadPvuv(pathname).then((inserted) => {
    if (!pvuvEventsActive() || readCookie(document.cookie, 'pv_su_hint') !== '1') return inserted
    const script = document.getElementById(PVUV_SCRIPT_ID)
    // f.js 执行时同步设置访客 Cookie。脚本已加载的站内导航也检查一次。
    if (script && inserted) script.onload = resumeSignUp
    else if (script) resumeSignUp()
    return inserted
  })
}

let resuming = false

function canResumeSignUp() {
  return (
    templateConfig.features.analytics !== false &&
    trackingAllowed() &&
    pvuvEventsActive() &&
    readCookie(document.cookie, 'pv_su_hint') === '1' &&
    readCookie(document.cookie, '_pv_c') !== '0' &&
    isPvuvVisitorId(readCookie(document.cookie, '_pv_id'))
  )
}

function resumeSignUp() {
  if (resuming || !canResumeSignUp()) return
  resuming = true
  void import('./pvuv-signup.functions.ts')
    .then(async ({ resumePvuvSignUp }) => {
      // 下载分包期间可能已进入敏感页。服务端通过同一次响应清除两个 Cookie。
      if (canResumeSignUp()) await resumePvuvSignUp()
    })
    .catch(() => {
      // 断网时保留提示，下一次进入允许统计的页面再试。
    })
    .finally(() => {
      resuming = false
    })
}

/** 只进 pvuv 的漏斗事件（docs/analytics.md §8）：首页创作工具与分享入口 */
export type PvuvFunnelEvent =
  | 'studio_export'
  | 'ai_tab_click'
  | 'share_click'
  | 'referral_copy'
  | 'post_export_cta_click'

let excluded: Promise<boolean> | undefined

/**
 * 登录的管理员与测试账号（含管理员模拟登录）在公开页也不发漏斗事件：可信会话只回一个排除标记，判定复用服务端的
 * 账号规则（features/analytics/exclusion.functions.ts）。每个页面只问一次；查询失败（出错、断网）时结果未知，
 * 这次的事件不发，也不记住失败，下一次事件再查。
 */
function excludedAccount(): Promise<boolean> {
  excluded ??= import('./exclusion.functions.ts')
    .then(({ getPvuvExclusion }) => getPvuvExclusion())
    .then((result) => result.excluded)
  const pending = excluded
  return pending.catch(() => {
    if (excluded === pending) excluded = undefined
    return true
  })
}

const pvuvEventsAllowed = () =>
  templateConfig.features.analytics !== false && trackingAllowed() && pvuvEventsActive()

/** 打开页面时先查好排除标记：点击后整页跳走的事件等不到点击之后才开始的查询 */
export function preparePvuvEvents() {
  if (pvuvEventsAllowed()) void excludedAccount()
}

/**
 * 漏斗事件只发给 pvuv，属性只带事件约定的字段（不附加首触来源等通用属性）。门禁与 startPvuv 相同：
 * features.analytics 关闭、DNT / GPC、未配置 pvuv（本地与测试环境）、应用区与敏感页都不发（规则见 pvuv.ts 的 sendPvuvEvent），
 * 登录的管理员与测试账号、以及查不清账号的这一次也不发。统计出错不影响页面功能。
 */
export function trackPvuvEvent<E extends keyof CreateFunnelEvents>(
  event: E,
  props: CreateFunnelEvents[E],
): void
export function trackPvuvEvent(
  event: PvuvFunnelEvent,
  props?: Readonly<Record<string, string>>,
): void
export function trackPvuvEvent(
  event: PvuvFunnelEvent | keyof CreateFunnelEvents,
  props: Readonly<Record<string, string>> = {},
) {
  try {
    if (!pvuvEventsAllowed()) return
    void excludedAccount()
      .then((skip) => {
        if (!skip) sendPvuvEvent(event, props)
      })
      .catch(() => {})
  } catch {
    // 附加统计，静默
  }
}

/**
 * 统一埋点入口。注册与付款事件由服务端上报，类型上不接受；
 * 脚本未注入（未配置或本环境关闭）时静默跳过。
 */
export function trackEvent(event: ClientAnalyticsEvent, input: { plan?: string } = {}) {
  if (!trackingAllowed() || !providerAllowed()) return
  const touch = parseFirstTouch(firstTouchCookie())
  const props = analyticsProps({
    source: touch?.source,
    landing_path: touch?.landingPath,
    locale: getLocale(),
    plan: input.plan,
    device: analyticsDevice(navigator.userAgent),
  })
  // 页面浏览由 f.js 自行统计；其余事件只在公开页面、解析到 site 时转发（规则见 pvuv.ts）
  if (event !== 'page_view') sendPvuvEvent(event, { ...props })
  const target = window as AnalyticsWindow
  if (POSTHOG_BUNDLED && templateConfig.features.analytics === 'posthog') {
    // 页面浏览由 startPostHog 负责，避免重复计数。SDK 自带当前地址，还会把它存进会话属性，带令牌时连调用都不能有。
    if (event !== 'page_view' && !sawTokenAddress()) target.posthog?.capture(event, { ...props })
    return
  }
  const multi = multiSiteConfig()
  if (multi) {
    const domain = resolvePlausibleSite(multi.sites, multi.fallback, window.location.hostname)
    if (!domain) {
      // 未登记且无兜底的访问域名（如 workers.dev 预览）不统计：不插入脚本，清空队列也不再排队。
      if (target.plausible?.q) target.plausible.q.length = 0
      return
    }
    loadPlausible(multi.scriptUrl, domain)
  }
  // 不能以 DOM 中的脚本标签判断是否启用：hydration 与导航时 head 会重新插入标签，
  // 此时页面 effect 已先执行。一律先进队列，脚本加载后按序回放；未配置的站点队列无人消费，限长丢弃。
  const plausible: PlausibleQueue =
    target.plausible ??
    Object.assign(
      (...args: unknown[]) => {
        plausible.q = plausible.q ?? []
        if (plausible.q.length < MAX_QUEUED) plausible.q.push(args)
      },
      { q: [] as unknown[] },
    )
  target.plausible = plausible
  plausible(plausibleEventName(event), {
    u: analyticsUrl(new URL(window.location.href)),
    props: { ...props },
  })
}
