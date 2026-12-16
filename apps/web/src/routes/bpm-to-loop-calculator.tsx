import { createFileRoute } from '@tanstack/react-router'
import { BPM_PAGE_PATH } from '../features/headbop/content.ts'
import { siteHead } from '../features/headbop/head.ts'
import { LoopCalculator } from '../features/headbop/LoopCalculator.tsx'
import {
  faqData,
  howToData,
  pageBreadcrumbData,
  SitePageView,
  webApplicationData,
} from '../features/headbop/site-page.tsx'
import { absoluteUrl } from '../features/seo/metadata.ts'

const PATH = BPM_PAGE_PATH

// BPM 循环计算器：构建期预渲染、不查库，计算只在访客浏览器里进行；canonical 固定为不带参数的本页地址。
// 正文在 bpm-page.ts，loader 里动态加载：路由文件未拆分的部分（head、loader）会进首页水合包，不能静态导入正文
export const Route = createFileRoute('/bpm-to-loop-calculator')({
  loader: async () => (await import('../features/headbop/bpm-page.ts')).BPM_PAGE,
  head: ({ matches, loaderData }) =>
    siteHead(loaderData ?? PATH, matches, (page, context) => [
      webApplicationData(page, {
        name: page.title,
        url: absoluteUrl(context.appUrl, PATH),
      }),
      howToData(page),
      faqData(page.faq ?? []),
      pageBreadcrumbData(page, context),
    ]),
  component: BpmToLoopCalculatorPage,
})

function BpmToLoopCalculatorPage() {
  return (
    <SitePageView page={Route.useLoaderData()} breadcrumb>
      <LoopCalculator />
    </SitePageView>
  )
}
