import { createFileRoute } from '@tanstack/react-router'
import { sitePage } from '../features/headbop/content.ts'
import { siteHead } from '../features/headbop/head.ts'
import { faqData, howToData, SitePageView } from '../features/headbop/site-page.tsx'

const PATH = '/how-to-make-headbop-animation'

export const Route = createFileRoute('/how-to-make-headbop-animation')({
  head: ({ matches }) =>
    siteHead(PATH, matches, (page) => [howToData(page), faqData(page.faq ?? [])]),
  component: () => <SitePageView page={sitePage(PATH)} />,
})
