import { createFileRoute } from '@tanstack/react-router'
import { CONTACT_EMAIL, sitePage } from '../features/headbop/content.ts'
import { siteHead } from '../features/headbop/head.ts'
import { SitePageView } from '../features/headbop/site-page.tsx'

const PATH = '/contact'

export const Route = createFileRoute('/contact')({
  head: ({ matches }) => siteHead(PATH, matches),
  component: ContactPage,
})

// 联系页只有一句话：正文取自 content.ts，邮箱只出现一次并做成链接，不加小标题
function ContactPage() {
  const page = sitePage(PATH)
  const text = page.sections.flatMap((section) => section.paragraphs ?? []).join(' ')
  const [before = '', after = ''] = text.split(CONTACT_EMAIL)
  return (
    <SitePageView page={{ ...page, sections: [] }}>
      <p className="text-muted-foreground">
        {before}
        <a
          href={`mailto:${CONTACT_EMAIL}`}
          className="font-medium text-primary-text hover:underline"
        >
          {CONTACT_EMAIL}
        </a>
        {after}
      </p>
    </SitePageView>
  )
}
