// 导出结果的反馈层：通知条（成功、分享保存入口）与应用内浏览器的保存预览。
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
} from '@headbopcreator/ui'
import { m } from '../../paraglide/messages.js'
import { usePageLocale } from '../i18n/page-locale.ts'

export interface ExportPreview {
  /** 图片用 data: 地址（应用内浏览器长按保存 blob: 图片不可靠），视频用 blob: 地址 */
  src: string
  kind: 'image' | 'video'
  format: string
}

export default function ExportFeedback({
  preview,
  onClosePreview,
}: {
  preview: ExportPreview | null
  onClosePreview: () => void
}) {
  const locale = usePageLocale()
  return (
    <>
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
