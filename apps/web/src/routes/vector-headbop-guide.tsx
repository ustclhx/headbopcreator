import { createFileRoute } from '@tanstack/react-router'
import { sitePage } from '../features/headbop/content.ts'
import { siteHead } from '../features/headbop/head.ts'
import {
  guideArticleData,
  pageBreadcrumbData,
  SitePageView,
} from '../features/headbop/site-page.tsx'

const PATH = '/vector-headbop-guide'

export const Route = createFileRoute('/vector-headbop-guide')({
  head: ({ matches }) =>
    siteHead(PATH, matches, (page, context) => [
      guideArticleData(context),
      pageBreadcrumbData(page, context),
    ]),
  component: () => <SitePageView page={sitePage(PATH)} />,
})
