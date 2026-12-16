import { buttonVariants } from '@headbopcreator/ui'
import { createFileRoute } from '@tanstack/react-router'
import { GIF_PAGE_PATH } from '../features/headbop/content.ts'
import { EMOTE_START_HREF, GIF_PAGE_IMAGES, GIF_START_HREF } from '../features/headbop/gif-page.ts'
import { siteHead } from '../features/headbop/head.ts'
import {
  faqData,
  howToData,
  pageBreadcrumbData,
  SitePageView,
  webApplicationData,
} from '../features/headbop/site-page.tsx'
import { absoluteUrl } from '../features/seo/metadata.ts'

const PATH = GIF_PAGE_PATH

// GIF 制作落地页：构建期预渲染、不查库；GIF 只在访客浏览器里生成。
// 正文在 gif-page.ts，loader 里动态加载：路由文件未拆分的部分（head、loader）会进首页水合包，不能静态导入正文
export const Route = createFileRoute('/headbop-gif-maker')({
  loader: async () => (await import('../features/headbop/gif-page.ts')).GIF_PAGE,
  head: ({ matches, loaderData }) =>
    siteHead(loaderData ?? PATH, matches, (page, context) => [
      webApplicationData(page, { url: absoluteUrl(context.appUrl, PATH) }),
      howToData(page),
      faqData(page.faq ?? []),
      pageBreadcrumbData(page, context),
    ]),
  component: HeadbopGifMakerPage,
})

function HeadbopGifMakerPage() {
  const { loop, emote } = GIF_PAGE_IMAGES
  return (
    <SitePageView page={Route.useLoaderData()} breadcrumb>
      <div className="grid gap-6">
        <div className="flex flex-wrap items-center gap-3">
          <a
            href={GIF_START_HREF}
            data-link-zone="action"
            className={buttonVariants({ size: 'lg' })}
          >
            Make a transparent GIF
          </a>
          <a
            href={EMOTE_START_HREF}
            data-link-zone="action"
            className={buttonVariants({ variant: 'outline', size: 'lg' })}
          >
            Start a 128 px emote
          </a>
          <a
            href="/examples"
            className="text-primary underline underline-offset-4 dark:text-foreground"
          >
            See examples
          </a>
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <figure className="grid gap-2 sm:col-span-2">
            <img
              src={loop.src}
              alt="Cartoon frog swaying to the beat on a yellow background"
              width={loop.width}
              height={loop.height}
              fetchPriority="high"
              decoding="async"
              className="h-auto w-full rounded-xl border"
            />
            <figcaption className="text-caption text-muted-foreground">
              A 480 px GIF: Frog with Groove Sway at 112 BPM.
            </figcaption>
          </figure>
          <figure className="grid content-start gap-2">
            <div className="grid place-items-center rounded-xl border bg-muted p-6">
              <img
                src={emote.src}
                alt="Small Shiba emote nodding on a transparent background"
                width={emote.width}
                height={emote.height}
                decoding="async"
                className="size-32"
              />
            </div>
            <figcaption className="text-caption text-muted-foreground">
              A 128 px emote with a transparent background, shown at actual size.
            </figcaption>
          </figure>
        </div>
      </div>
    </SitePageView>
  )
}
