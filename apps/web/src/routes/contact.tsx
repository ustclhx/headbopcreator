import { createFileRoute } from '@tanstack/react-router'
import { CONTACT_EMAIL, sitePage } from '../features/headbop/content.ts'
import { siteHead } from '../features/headbop/head.ts'
import { SitePageView } from '../features/headbop/site-page.tsx'

const PATH = '/contact'

export const Route = createFileRoute('/contact')({
  head: ({ matches }) => siteHead(PATH, matches),
  component: () => (
    <SitePageView page={sitePage(PATH)}>
      <p>
        <a href={`mailto:${CONTACT_EMAIL}`} className="font-medium text-primary hover:underline">
          {CONTACT_EMAIL}
        </a>
      </p>
    </SitePageView>
  ),
})
