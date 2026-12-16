import { Button, buttonVariants, cn } from '@headbopcreator/ui'
import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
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
            Make a 128 px emote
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
            <GifSample
              image={loop}
              name="480 px GIF"
              alt="Cartoon frog swaying to the beat on a yellow background"
              priority
              imageClassName="h-auto w-full rounded-xl border"
            />
            <figcaption className="text-caption text-muted-foreground">
              480 px GIF · Frog with Groove Sway at 112 BPM
            </figcaption>
          </figure>
          <figure className="grid content-start gap-2">
            <GifSample
              image={emote}
              name="128 px emote"
              alt="A Shiba dog nodding on a transparent background"
              className="grid place-items-center rounded-xl border bg-muted p-6"
              imageClassName="size-32"
            />
            <figcaption className="text-caption text-muted-foreground">
              128 px transparent emote, shown at actual size
            </figcaption>
          </figure>
        </div>
      </div>
    </SitePageView>
  )
}

/**
 * 样例 GIF 默认显示第一帧静图，点 Play 才换成循环播放的 GIF，再点 Stop 回到静图（WCAG 2.2.2）。
 * 与 /examples 的示例卡同一做法：不自动播放，所以系统设了减少动态效果时也不会动。
 */
function GifSample({
  image,
  name,
  alt,
  priority = false,
  className,
  imageClassName,
}: {
  image: (typeof GIF_PAGE_IMAGES)[keyof typeof GIF_PAGE_IMAGES]
  name: string
  alt: string
  priority?: boolean
  /** 外框（Play 按钮停在它的左上角） */
  className?: string
  imageClassName: string
}) {
  const [playing, setPlaying] = useState(false)
  return (
    <div className={cn('relative', className)}>
      <img
        src={playing ? image.src : image.still}
        alt={alt}
        width={image.width}
        height={image.height}
        fetchPriority={priority ? 'high' : undefined}
        decoding="async"
        className={imageClassName}
      />
      <Button
        type="button"
        aria-pressed={playing}
        aria-label={`${playing ? 'Stop' : 'Play'} ${name} preview`}
        onClick={() => setPlaying(!playing)}
        className="absolute top-2 left-2"
      >
        {playing ? 'Stop' : 'Play'}
      </Button>
    </div>
  )
}
