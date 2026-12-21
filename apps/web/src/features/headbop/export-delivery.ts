// 导出文件交到用户手里的方式：手机能分享文件就走系统分享面板（可「存储图像／存储视频」），
// iOS 应用内浏览器（Instagram、TikTok、Facebook 等 WKWebView）会静默忽略 <a download>，改为显示预览让用户长按保存；
// 其余（桌面与普通浏览器）保持原来的下载。

/** 只取用到的 navigator 字段，测试里可直接传对象 */
export interface NavigatorLike {
  userAgent: string
  maxTouchPoints?: number
  canShare?: (data: ShareData) => boolean
  share?: (data: ShareData) => Promise<void>
}

export type SaveRoute = 'share' | 'preview' | 'download'
export type ShareOutcome = 'shared' | 'cancelled' | 'needs-gesture' | 'failed'

/** 同一格式成功导出后这段时间内再点，直接再给一次刚才的结果，不重新导出 */
export const REPEAT_MS = 15_000

const IOS_DEVICE = /iPhone|iPad|iPod/
// 常见应用内浏览器的 UA 标记；有些（如 TikTok）也带 Safari/，只看「缺 Safari/」会漏
const IN_APP =
  /FBAN|FBAV|FB_IAB|Instagram|musical_ly|BytedanceWebview|TikTok|Snapchat|Line\/|MicroMessenger|Twitter|Pinterest|LinkedInApp/i

/** iPhone / iPad（含报桌面 UA 的 iPadOS：Macintosh 且有多点触控） */
export function isIos(nav: NavigatorLike) {
  return (
    IOS_DEVICE.test(nav.userAgent) ||
    (/Macintosh/.test(nav.userAgent) && (nav.maxTouchPoints ?? 0) > 1)
  )
}

export function isMobile(nav: NavigatorLike) {
  return isIos(nav) || /Android|Mobi/.test(nav.userAgent)
}

/** iOS 上的应用内浏览器：带已知应用标记，或不是 Safari（iOS 版 Chrome、Firefox 也带 Safari/，不算） */
export function isIosInAppBrowser(nav: NavigatorLike) {
  if (!isIos(nav)) return false
  return IN_APP.test(nav.userAgent) || !/Safari\//.test(nav.userAgent)
}

export function canShareFile(nav: NavigatorLike, file: File) {
  if (typeof nav.share !== 'function' || typeof nav.canShare !== 'function') return false
  try {
    return nav.canShare({ files: [file] })
  } catch {
    return false
  }
}

export function saveRoute(nav: NavigatorLike, file: File): SaveRoute {
  if (isMobile(nav) && canShareFile(nav, file)) return 'share'
  if (isIosInAppBrowser(nav)) return 'preview'
  return 'download'
}

/**
 * 打开系统分享面板。用户取消不算失败；编码耗时后点击手势可能已失效（NotAllowedError），
 * 这时由调用方给一个「保存」按钮，在新的点击里再调一次。
 */
export async function shareFile(nav: NavigatorLike, file: File): Promise<ShareOutcome> {
  try {
    await nav.share?.({ files: [file] })
    return 'shared'
  } catch (e) {
    const name = e instanceof Error ? e.name : ''
    if (name === 'AbortError') return 'cancelled'
    if (name === 'NotAllowedError') return 'needs-gesture'
    return 'failed'
  }
}

export function downloadFile(file: File) {
  const url = URL.createObjectURL(file)
  const a = document.createElement('a')
  a.href = url
  a.download = file.name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}

/** 交付各环节由工作台实现：下载、下载后的通知、分享路线的「已生成＋保存」通知、应用内预览 */
export interface DeliveryUi {
  download: (file: File) => void
  downloaded: (file: File) => void
  ready: (file: File, save: () => void) => void
  preview: (file: File) => void
}

/** 分享不可用时的退路：应用内浏览器给预览，其余照常下载 */
function fallback(nav: NavigatorLike, file: File, ui: DeliveryUi) {
  if (isIosInAppBrowser(nav)) ui.preview(file)
  else {
    ui.download(file)
    ui.downloaded(file)
  }
}

/**
 * 把导出的文件交给用户。分享路线先亮出带「保存」的通知再开分享面板：
 * 用户取消或手势已失效时，通知里的「保存」在新的点击里再开一次面板。
 */
export async function deliverFile(
  nav: NavigatorLike,
  file: File,
  ui: DeliveryUi,
): Promise<SaveRoute | ShareOutcome> {
  const route = saveRoute(nav, file)
  if (route !== 'share') {
    fallback(nav, file, ui)
    return route
  }
  const save = () => {
    void shareFile(nav, file).then((outcome) => {
      if (outcome === 'failed') fallback(nav, file, ui)
    })
  }
  ui.ready(file, save)
  const outcome = await shareFile(nav, file)
  if (outcome === 'failed') fallback(nav, file, ui)
  return outcome
}

export type GateDecision<F> =
  | { kind: 'busy' }
  | { kind: 'repeat'; format: F; file: File }
  | { kind: 'start' }

/**
 * 导出闸门：开始时同步上锁（同一帧里的连续点击只开一次导出）；
 * 同一格式成功后 REPEAT_MS 内再点，交回刚才的文件，不重新导出也不重复统计。
 */
export class ExportGate<F extends string> {
  private locked = false
  private last: { format: F; file: File; at: number } | null = null

  begin(format: F, now: number): GateDecision<F> {
    if (this.locked) return { kind: 'busy' }
    const last = this.last
    if (last && last.format === format && now - last.at < REPEAT_MS)
      return { kind: 'repeat', format, file: last.file }
    this.locked = true
    return { kind: 'start' }
  }

  succeed(format: F, file: File, now: number) {
    this.last = { format, file, at: now }
  }

  end() {
    this.locked = false
  }

  /** 设置变了：之前的结果不再代表当前画面 */
  invalidate() {
    this.last = null
  }
}
