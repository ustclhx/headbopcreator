import type { AnyRouteMatch } from '@tanstack/react-router'
import { originFromMatches, pageHead, type SeoPage } from '../seo/metadata.ts'
import { sitePage } from './content.ts'

/** 站内页的 head：标题、描述、canonical、OG 与结构化数据 */
export function siteHead(
  path: string,
  matches: readonly Pick<AnyRouteMatch, 'loaderData' | 'routeId'>[],
  structuredData: (page: ReturnType<typeof sitePage>) => unknown[] = () => [],
) {
  const page = sitePage(path)
  const seo: SeoPage = {
    path,
    locale: 'en',
    title: page.headTitle ?? page.title,
    description: page.description,
    titleMain: page.label,
    ...(path !== '/' && { parent: '/' }),
  }
  return pageHead(seo, originFromMatches(matches), structuredData(page))
}
