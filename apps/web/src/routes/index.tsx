import { createFileRoute } from '@tanstack/react-router'
import { HOME_KEY_POINTS, sitePage } from '../features/headbop/content.ts'
import HeadbopStudio from '../features/headbop/HeadbopStudio.tsx'
import { PRESETS } from '../features/headbop/presets.ts'
import {
  ContentSection,
  FaqList,
  faqData,
  webApplicationData,
} from '../features/headbop/site-page.tsx'
import { MarketingShell } from '../features/marketing/marketing-shell.tsx'
import { originFromMatches, pageHead, staticPage } from '../features/seo/metadata.ts'
import { organizationData, websiteData } from '../features/seo/structured-data.ts'

const page = sitePage('/')

// 首页：工作台 + 预设快捷条 + 步骤 + FAQ，正文构建期预渲染，不依赖数据库
export const Route = createFileRoute('/')({
  head: ({ matches }) =>
    pageHead(staticPage('/', 'en'), originFromMatches(matches), [
      organizationData(originFromMatches(matches)),
      websiteData(originFromMatches(matches)),
      webApplicationData(page),
      faqData(page.faq ?? []),
    ]),
  component: HomePage,
})

function HomePage() {
  return (
    <MarketingShell>
      <div className="mx-auto grid w-full max-w-6xl gap-12 px-4 py-4 md:px-8 md:py-12">
        <div className="grid gap-4 md:gap-8">
          <div className="grid gap-2">
            <h1 className="font-semibold text-heading-lg">{page.title}</h1>
            <div className="flex flex-wrap gap-x-6 gap-y-1 text-body text-muted-foreground">
              <p>
                <span className="font-semibold text-foreground">Free 2D</span>
                {HOME_KEY_POINTS.free.map((point) => ` · ${point}`)}
              </p>
              <p>
                <span className="font-semibold text-foreground">AI with credits</span>
                {HOME_KEY_POINTS.ai.map((point) => ` · ${point}`)}
              </p>
            </div>
          </div>
          <HeadbopStudio />
        </div>
        <nav aria-label="Popular presets" className="grid gap-3">
          <h2 className="font-semibold text-title">Popular presets</h2>
          <ul className="flex gap-2 overflow-x-auto pb-2">
            {PRESETS.slice(0, 8).map((preset) => (
              <li key={preset.id} className="shrink-0">
                <a
                  href={preset.href}
                  className="inline-flex rounded-full border px-3 py-1.5 text-body hover:bg-muted"
                >
                  {preset.name}
                </a>
              </li>
            ))}
            <li className="shrink-0">
              <a
                href="/presets"
                className="inline-flex px-3 py-1.5 text-body text-primary-text hover:underline"
              >
                All presets
              </a>
            </li>
          </ul>
        </nav>
        <div className="mx-auto grid w-full max-w-3xl gap-12">
          {page.sections.map((section) => (
            <ContentSection key={section.heading} section={section} />
          ))}
          {page.faq && <FaqList faq={page.faq} />}
        </div>
        <p data-testid="version" className="sr-only">
          v{__APP_VERSION__}
        </p>
      </div>
    </MarketingShell>
  )
}
