// 导出结果的反馈层：通知条（成功、分享保存入口）、应用内浏览器的保存预览，以及 AI 助手来访者的选填问题。
// 含动效库，由工作台在第一次导出时动态加载，首页首屏不带这段代码。
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Toaster,
  toast,
} from '@headbopcreator/ui'
import { useEffect, useSyncExternalStore } from 'react'
import { m } from '../../paraglide/messages.js'
import type { Locale } from '../../paraglide/runtime.js'
import { AiQuestion } from '../ai-question/lazy.tsx'
import { usePageLocale } from '../i18n/page-locale.ts'
import { deliverFile, downloadFile } from './export-delivery.ts'

// 同一条通知反复更新，连点不会叠出好几条
const EXPORT_TOAST_ID = 'headbop-export'

/** 导出失败或作废：把状态行那句话弹到屏幕上，点哪个按钮都看得见 */
export function notifyFailure(text: string) {
  toast.error(text, { id: EXPORT_TOAST_ID })
}

interface DeliverOptions {
  file: File
  format: string
  details: string | undefined
  locale: Locale
  /** 状态行全文与导出后提示卡标题，按实际交付路线给出；分享结果出来后可能再更新一次 */
  note: (status: string, cardTitle: string) => void
}

/** 交付文件：手机能分享走分享面板，iOS 应用内浏览器给预览，其余照常下载（export-delivery.ts） */
export async function deliverExport({ file, format, details, locale, note }: DeliverOptions) {
  const say = (lead: string, cardTitle: string) =>
    note(details ? `${lead} · ${details}` : lead, cardTitle)
  return deliverFile(navigator, file, {
    download: downloadFile,
    downloaded: () => {
      say(
        m.headbop_export_downloaded({ format }, { locale }),
        m.headbop_export_bridge_title({}, { locale }),
      )
      toast.success(m.headbop_export_downloaded({ format }, { locale }), {
        id: EXPORT_TOAST_ID,
        description: details,
      })
    },
    ready: (_f, save) => {
      say(
        m.headbop_export_ready({ format }, { locale }),
        m.headbop_export_bridge_title_ready({}, { locale }),
      )
      toast.success(m.headbop_export_ready({ format }, { locale }), {
        id: EXPORT_TOAST_ID,
        description: m.headbop_export_share_hint({}, { locale }),
        // 保存入口一直留着，直到用户关掉
        duration: Number.POSITIVE_INFINITY,
        action: {
          label: m.headbop_export_save({}, { locale }),
          // 不随点击关闭：取消了分享面板还能再点一次
          onClick: (e) => {
            e.preventDefault()
            save()
          },
        },
      })
    },
    preview: (f) => {
      say(
        m.headbop_export_status_preview({ format }, { locale }),
        m.headbop_export_bridge_title_preview({}, { locale }),
      )
      void openPreview(f, format)
    },
    // 分享面板确实打开过（保存或取消）才说「已打开分享」；手势失效时保持「已生成，点保存」
    shared: () =>
      say(
        m.headbop_export_status_shared({ format }, { locale }),
        m.headbop_export_bridge_title_shared({}, { locale }),
      ),
  })
}

export interface ExportPreview {
  /** 图片用 data: 地址（应用内浏览器长按保存 blob: 图片不可靠），视频用 blob: 地址 */
  src: string
  kind: 'image' | 'video'
  format: string
}

// 预览放在模块级小仓库里：交付时通知层可能还没挂上；替换、关闭与卸载时都回收视频的 blob: 地址
let current: ExportPreview | null = null
const listeners = new Set<() => void>()

export function setPreview(next: ExportPreview | null) {
  if (current?.src.startsWith('blob:')) URL.revokeObjectURL(current.src)
  current = next
  for (const listener of listeners) listener()
}

export const getPreview = () => current

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

async function openPreview(file: File, format: string) {
  if (file.type.startsWith('video/')) {
    setPreview({ src: URL.createObjectURL(file), kind: 'video', format })
    return
  }
  const src = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
  setPreview({ src, kind: 'image', format })
}

/** 只用到闸门的失效通知，测试里可传普通对象 */
interface GateLike {
  onInvalidate?: (() => void) | undefined
}

export default function ExportFeedback({
  gate,
  exported = false,
}: {
  gate: GateLike
  /** 已成功导出过：可以问 AI 助手来的访客那个选填问题（挂在本分包里，首页首屏不带） */
  exported?: boolean
}) {
  const preview = useSyncExternalStore(subscribe, getPreview, () => null)
  // 设置变了或工作台卸载：关掉还能分享旧文件的「保存」通知；卸载时一并关预览、回收地址
  useEffect(() => {
    const dismiss = () => toast.dismiss(EXPORT_TOAST_ID)
    gate.onInvalidate = dismiss
    return () => {
      gate.onInvalidate = undefined
      // 开发模式的 StrictMode 会卸载后立刻重挂：等一拍，重挂了就不收，免得刚弹出的失败提示被关掉
      queueMicrotask(() => {
        if (gate.onInvalidate) return
        dismiss()
        setPreview(null)
      })
    }
  }, [gate])
  const onClosePreview = () => setPreview(null)
  const locale = usePageLocale()
  return (
    <>
      {exported && <AiQuestion />}
      <Toaster
        position="bottom-center"
        labels={{
          // Radix 把 {hotkey} 替换为 F8，原样传给它
          region: m.headbop_export_toast_region({ hotkey: '{hotkey}' }, { locale }),
          announcement: m.headbop_export_toast_announcement({}, { locale }),
          close: m.headbop_export_toast_close({}, { locale }),
        }}
      />
      <Dialog open={preview !== null} onOpenChange={(open) => !open && onClosePreview()}>
        {preview && (
          <DialogContent closeLabel={m.headbop_export_preview_done({}, { locale })}>
            <DialogHeader>
              <DialogTitle>
                {m.headbop_export_preview_title({ format: preview.format }, { locale })}
              </DialogTitle>
              <DialogDescription>
                {preview.kind === 'image'
                  ? m.headbop_export_preview_image_hint({}, { locale })
                  : m.headbop_export_preview_video_hint({}, { locale })}
              </DialogDescription>
            </DialogHeader>
            <div data-testid="studio-export-preview" className="grid place-items-center">
              {preview.kind === 'image' ? (
                <img
                  src={preview.src}
                  alt={m.headbop_export_preview_alt({ format: preview.format }, { locale })}
                  className="h-auto max-h-96 w-auto max-w-full rounded-xl border"
                />
              ) : (
                <video
                  src={preview.src}
                  aria-label={m.headbop_export_preview_alt({ format: preview.format }, { locale })}
                  className="h-auto max-h-96 w-auto max-w-full rounded-xl border"
                  autoPlay
                  loop
                  muted
                  playsInline
                  controls
                />
              )}
            </div>
            <DialogFooter>
              <Button type="button" onClick={onClosePreview}>
                {m.headbop_export_preview_done({}, { locale })}
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </>
  )
}
