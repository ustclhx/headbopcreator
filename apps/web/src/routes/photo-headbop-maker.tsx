import { buttonVariants } from '@headbopcreator/ui'
import { createFileRoute } from '@tanstack/react-router'
import { PHOTO_PAGE_PATH } from '../features/headbop/content.ts'
import { siteHead } from '../features/headbop/head.ts'
import { PHOTO_MODE_SHOTS } from '../features/headbop/photo-page.ts'
import { PRESETS } from '../features/headbop/presets.ts'
import { PHOTO_START_HREF } from '../features/headbop/settings.ts'
import {
  faqData,
  howToData,
  pageBreadcrumbData,
  SitePageView,
  webApplicationData,
} from '../features/headbop/site-page.tsx'
import { absoluteUrl } from '../features/seo/metadata.ts'

const PATH = PHOTO_PAGE_PATH

/** 宠物向的现有预设 */
const PET_PRESET = PRESETS.find((preset) => preset.id === 'cat-snappy')

/** 首图：工作台照片模式的真实截图，固有尺寸写进 width/height 防止版面跳动 */
const STUDIO_SHOT = { width: 1200, height: 716 }

// 免费照片模式介绍页：构建期预渲染、不查库；照片只在访客浏览器里处理。
// 正文在 photo-page.ts，loader 里动态加载：路由文件未拆分的部分（head、loader）会进首页水合包，不能静态导入正文
export const Route = createFileRoute('/photo-headbop-maker')({
  loader: async () => (await import('../features/headbop/photo-page.ts')).PHOTO_PAGE,
  head: ({ matches, loaderData }) =>
    siteHead(loaderData ?? PATH, matches, (page, context) => [
      webApplicationData(page, { url: absoluteUrl(context.appUrl, PATH) }),
      howToData(page),
      faqData(page.faq ?? []),
      pageBreadcrumbData(page, context),
    ]),
  component: PhotoHeadbopMakerPage,
})

function PhotoHeadbopMakerPage() {
  return (
    <SitePageView page={Route.useLoaderData()} breadcrumb>
      <div className="grid gap-6">
        <div className="flex flex-wrap items-center gap-3">
          <a
            href={PHOTO_START_HREF}
            data-link-zone="action"
            className={buttonVariants({ size: 'lg' })}
          >
            Make a photo headbop
          </a>
          {PET_PRESET && (
            <a
              href={PET_PRESET.href}
              data-link-zone="action"
              className={buttonVariants({ variant: 'outline', size: 'lg' })}
            >
              Try {PET_PRESET.name}
            </a>
          )}
          <a
            href="/examples"
            className="text-primary underline underline-offset-4 dark:text-foreground"
          >
            See examples
          </a>
        </div>
        <figure className="grid gap-2">
          <img
            src={PHOTO_MODE_SHOTS.studio}
            alt="Shiba avatar in a circle beside the Zoom, Sticker outline, and Cartoon body controls"
            width={STUDIO_SHOT.width}
            height={STUDIO_SHOT.height}
            fetchPriority="high"
            decoding="async"
            className="h-auto w-full rounded-xl border"
          />
          <figcaption className="text-caption text-muted-foreground">
            Photo mode with our Shiba avatar.
          </figcaption>
        </figure>
      </div>
    </SitePageView>
  )
}
