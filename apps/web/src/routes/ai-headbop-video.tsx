import { buttonVariants } from '@headbopcreator/ui'
import { createFileRoute } from '@tanstack/react-router'
import { AI_MODES } from '../features/headbop/ai/models.ts'
import { SIGNUP_BONUS_CREDITS, sitePage } from '../features/headbop/content.ts'
import { siteHead } from '../features/headbop/head.ts'
import {
  faqData,
  pageBreadcrumbData,
  SitePageView,
  webApplicationData,
} from '../features/headbop/site-page.tsx'
import { absoluteUrl } from '../features/seo/metadata.ts'

const PATH = '/ai-headbop-video'

// AI 功能介绍页：正文全部来自 content.ts，构建期预渲染、不查库；生成本身在需要登录的 /create
export const Route = createFileRoute('/ai-headbop-video')({
  head: ({ matches }) =>
    siteHead(PATH, matches, (page, context) => [
      webApplicationData(page, {
        url: absoluteUrl(context.appUrl, PATH),
        featureList: [AI_MODES.video.line, AI_MODES.avatar.line],
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'USD',
          description: `New accounts get ${SIGNUP_BONUS_CREDITS} free credits. ${AI_MODES.video.name} uses ${AI_MODES.video.credits} credits per run; ${AI_MODES.avatar.name} uses ${AI_MODES.avatar.credits}.`,
        },
      }),
      faqData(page.faq ?? []),
      pageBreadcrumbData(page, context),
    ]),
  component: AiHeadbopVideoPage,
})

function AiHeadbopVideoPage() {
  return (
    <SitePageView page={sitePage(PATH)}>
      <div className="flex flex-wrap items-center gap-3">
        <a
          href="/create?mode=video"
          data-link-zone="action"
          className={buttonVariants({ size: 'lg' })}
        >
          Make an AI headbop video
        </a>
        <a
          href="/"
          data-link-zone="action"
          className={buttonVariants({ variant: 'outline', size: 'lg' })}
        >
          Try the free 2D maker
        </a>
        <a
          href="/pricing"
          className="text-primary underline underline-offset-4 dark:text-foreground"
        >
          See credit packs
        </a>
      </div>
    </SitePageView>
  )
}
