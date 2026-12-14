import { createFileRoute } from '@tanstack/react-router'
import { sitePage } from '../features/headbop/content.ts'
import { siteHead } from '../features/headbop/head.ts'
import {  SitePageView } from '../features/headbop/site-page.tsx'

const PATH = '/privacy'

export const Route = createFileRoute('/privacy')({
  head: ({ matches }) => siteHead(PATH, matches),
  component: () => <SitePageView page={sitePage(PATH)} />,
})
