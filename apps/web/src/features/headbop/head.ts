import type { AnyRouteMatch } from '@tanstack/react-router'
import { templateConfig } from '../../server/template-config.ts'
import { originFromMatches, pageHead, type SeoPage } from '../seo/metadata.ts'
import { withBrand } from '../seo/page-title.ts'
import { type SitePage, sitePage } from './content.ts'

/** 结构化数据可用的页面信息：与 pageHead 同源的 SeoPage、带站名的 <title> 与运行时站点地址 */
export interface SiteHeadContext {
  seo: SeoPage
  title: string
  appUrl: string
}

/**
 * 站内页的 head：标题、描述、canonical、OG 与结构化数据。
 * 传地址时从目录取页面；正文另放的页面（如 photo-page.ts）传完整页面，结构化数据才能用上步骤与问答
 */
export function siteHead(
  target: string | SitePage,
  matches: readonly Pick<AnyRouteMatch, 'loaderData' | 'routeId'>[],
  structuredData: (page: SitePage, context: SiteHeadContext) => unknown[] = () => [],
) {
  const page = typeof target === 'string' ? sitePage(target) : target
  const path = page.path
  const seo: SeoPage = {
    path,
    locale: 'en',
    title: page.headTitle ?? page.title,
    description: page.description,
    titleMain: page.label,
    ...(path !== '/' && { parent: '/' }),
  }
  const appUrl = originFromMatches(matches)
  const title = withBrand(seo.title, templateConfig.app.name)
  return pageHead(seo, appUrl, structuredData(page, { seo, title, appUrl }))
}
