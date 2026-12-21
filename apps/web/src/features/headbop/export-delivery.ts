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
  /** 分享面板确实打开过（用户保存或取消），首次与点「保存」后都会调 */
  shared: (file: File) => void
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
  const settle = (outcome: ShareOutcome) => {
    if (outcome === 'failed') fallback(nav, file, ui)
    else if (outcome !== 'needs-gesture') ui.shared(file)
    return outcome
  }
  // 点「保存」时重新判断：还能分享就在这次新的点击里调 share，已不能分享就走预览或下载
  ui.ready(file, () => {
    if (canShareFile(nav, file)) void shareFile(nav, file).then(settle)
    else fallback(nav, file, ui)
  })
  return settle(await shareFile(nav, file))
}
