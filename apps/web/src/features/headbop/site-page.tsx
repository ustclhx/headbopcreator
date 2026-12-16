import { Breadcrumb } from '@headbopcreator/ui'
import { Fragment, type ReactNode } from 'react'
import { m } from '../../paraglide/messages.js'
import { MarketingShell } from '../marketing/marketing-shell.tsx'
import { absoluteUrl } from '../seo/metadata.ts'
import { articleData, breadcrumbListData, faqData } from '../seo/structured-data.ts'
import {
  CONTENT_PUBLISHED,
  CONTENT_UPDATED,
  EXAMPLE_IMAGE_SIZE,
  type Faq,
  PAGES,
  type Section,
  type SectionImage,
  SITE_NAME,
  SITE_URL,
  type SitePage,
  type Table,
} from './content.ts'
import { EXAMPLE_DEF_LIST } from './examples.defs.ts'
import { EXAMPLE_FILES } from './examples.files.ts'
import type { SiteHeadContext } from './head.ts'

/** 站内页面的 JSON-LD：步骤页给 HowTo，有问答的给 FAQPage */
export function howToData(page: SitePage) {
  const steps = page.sections.flatMap((section) => section.steps ?? [])
  return {
    '@context': 'https://schema.org',
    '@type': 'HowTo',
    name: page.title,
    description: page.description,
    step: steps.map((step, index) => ({
      '@type': 'HowToStep',
      position: index + 1,
      name: step.name,
      text: step.text,
    })),
  }
}

/** 指南页的文章配图：用站内已有的、可被索引的示例图（/og/* 带 noindex，不能给文章标记用） */
const GUIDE_COVERS: Record<string, string> = {
  '/vector-headbop-guide': '/examples/pixel-knight-headbop.webp',
  '/gif-export-tips': '/examples/shiba-headbop.webp',
}

/** 指南页的 Article：复用模板文章结构化数据，headline 与 <title> 一致（含站名），作者与发布者为站点品牌 */
export function guideArticleData({ seo, title, appUrl }: SiteHeadContext) {
  return articleData(
    {
      ...seo,
      title,
      date: CONTENT_PUBLISHED,
      lastmod: CONTENT_UPDATED,
      cover: GUIDE_COVERS[seo.path],
    },
    appUrl,
    'Article',
  )
}

/** 站内页的上级链：都是首页。BreadcrumbList 与页面上的可见面包屑都从这里取 */
export const PAGE_TRAIL = [{ href: '/', label: SITE_NAME }] as const

/** 首页 → 本页的面包屑（站内页的上级都是首页） */
export function pageBreadcrumbData(page: SitePage, { appUrl }: SiteHeadContext) {
  return breadcrumbListData(PAGE_TRAIL, page.label, appUrl, 'en')
}

/**
 * 列表页（预设、示例）：CollectionPage 加 ItemList，列表项与页面上展示的卡片一一对应。
 * 列表项可带 item（如示例文件的 ImageObject / VideoObject）。
 */
export function collectionPageData(
  page: SitePage,
  items: readonly { name: string; href: string; item?: Record<string, unknown> }[],
  { appUrl }: SiteHeadContext,
) {
  return {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: page.title,
    description: page.description,
    url: absoluteUrl(appUrl, page.path),
    mainEntity: {
      '@type': 'ItemList',
      numberOfItems: items.length,
      itemListElement: items.map((item, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name: item.name,
        url: absoluteUrl(appUrl, item.href),
        ...(item.item && { item: item.item }),
      })),
    },
  }
}

/**
 * 首页工作台的 WebApplication；AI 页传 overrides 换成本页地址、功能清单与报价说明，其余字段与首页一致。
 */
export function webApplicationData(page: SitePage, overrides: Record<string, unknown> = {}) {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: 'Headbop Creator',
    url: `${SITE_URL}/`,
    description: page.description,
    applicationCategory: 'MultimediaApplication',
    operatingSystem: 'Any',
    browserRequirements: 'Requires a modern web browser',
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    ...overrides,
  }
}

export { faqData }

export function DataTable({ table }: { table: Table }) {
  return (
    <figure className="grid gap-2">
      <div className="overflow-x-auto rounded-xl border">
        <table className="w-full border-collapse text-left text-body">
          <caption className="sr-only">{table.caption}</caption>
          <thead className="bg-muted">
            <tr>
              {table.head.map((cell, index) => (
                <th key={cell || index} scope="col" className="px-3 py-2 font-medium">
                  {cell}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row) => (
              <tr key={row.join('|')} className="border-t">
                {row.map((cell, index) =>
                  index === 0 ? (
                    <th key={cell} scope="row" className="px-3 py-2 font-medium">
                      {cell}
                    </th>
                  ) : (
                    <td key={table.head[index]} className="px-3 py-2 text-muted-foreground">
                      {cell}
                    </td>
                  ),
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {table.note && (
        <figcaption className="text-caption text-muted-foreground">{table.note}</figcaption>
      )}
    </figure>
  )
}

/** 段落配图；{ example: id } 换成 /examples 示例的预览图，名字、替代文字与 BPM 与 /examples 同源 */
export function sectionImages(section: Section): SectionImage[] {
  return (section.images ?? []).map((image) => {
    if (!('example' in image)) return image
    const def = EXAMPLE_DEF_LIST.find((entry) => entry.id === image.example)
    const file = EXAMPLE_FILES[image.example]
    if (!def || !file) throw new Error(`Unknown example: ${image.example}`)
    return {
      src: `/examples/${def.id}.webp`,
      alt: def.alt,
      caption: `${def.name} (${file.settings.bpm} BPM)`,
    }
  })
}

export function ContentSection({ section }: { section: Section }) {
  return (
    <section className="grid gap-4">
      <h2 className="font-semibold text-title">{section.heading}</h2>
      {section.paragraphs?.map((text) => (
        <p key={text} className="text-muted-foreground">
          <InlineLinks text={text} />
        </p>
      ))}
      {section.images && (
        <div className="grid grid-cols-2 gap-4">
          {sectionImages(section).map((image) => (
            <figure key={image.src} className="grid gap-2">
              <img
                src={image.src}
                alt={image.alt}
                width={EXAMPLE_IMAGE_SIZE}
                height={EXAMPLE_IMAGE_SIZE}
                loading="lazy"
                decoding="async"
                className="h-auto w-full rounded-xl border"
              />
              <figcaption className="text-caption text-muted-foreground">
                {image.caption}
              </figcaption>
            </figure>
          ))}
        </div>
      )}
      {section.steps && (
        <ol className="grid gap-3 sm:grid-cols-2">
          {section.steps.map((step, index) => (
            <li key={step.name} className="grid gap-1 rounded-xl border p-4">
              <span className="text-caption text-muted-foreground">Step {index + 1}</span>
              <span className="font-medium">{step.name}</span>
              <span className="text-muted-foreground text-body">{step.text}</span>
            </li>
          ))}
        </ol>
      )}
      {section.list && (
        <ul className="grid list-disc gap-2 pl-6 text-muted-foreground">
          {section.list.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      )}
      {section.table && <DataTable table={section.table} />}
    </section>
  )
}

/** 正文段落里的站内链接写成 [文字](/路径)：页面渲染成链接，llms-full.txt 原样输出为 Markdown 链接 */
const INLINE_LINK = /\[([^\]]+)\]\((\/[^)\s]*)\)/g

function InlineLinks({ text }: { text: string }) {
  const parts: ReactNode[] = []
  let last = 0
  for (const match of text.matchAll(INLINE_LINK)) {
    const [whole, label, href] = match
    parts.push(text.slice(last, match.index))
    parts.push(
      <a
        key={match.index}
        href={href}
        className="text-primary underline underline-offset-4 dark:text-foreground"
      >
        {label}
      </a>,
    )
    last = match.index + whole.length
  }
  parts.push(text.slice(last))
  return parts.map((part, index) => (
    // 片段顺序固定，用位置作 key
    // biome-ignore lint/suspicious/noArrayIndexKey: 同一段文字拆出的片段不会重排
    <Fragment key={index}>{part}</Fragment>
  ))
}

export function FaqList({ faq }: { faq: readonly Faq[] }) {
  return (
    <section className="grid gap-4">
      <h2 className="font-semibold text-title">FAQ</h2>
      <div className="grid divide-y rounded-xl border">
        {faq.map((item) => (
          <details key={item.q} className="p-4" open>
            <summary className="cursor-pointer font-medium">{item.q}</summary>
            <p className="mt-2 text-muted-foreground">{item.a}</p>
          </details>
        ))}
      </div>
    </section>
  )
}

/** 只经页脚（/examples 另有 /presets 正文）进入、不进其他页 Keep reading 的页面 */
const KEEP_READING_EXCLUDED = new Set([
  '/examples',
  '/ai-headbop-video',
  '/photo-headbop-maker',
  '/headbop-gif-maker',
  '/bpm-to-loop-calculator',
])

/** 指南页之间的互链 */
function GuideLinks({ current }: { current: string }) {
  const guides = PAGES.filter(
    (page) =>
      page.group !== 'site' && page.path !== current && !KEEP_READING_EXCLUDED.has(page.path),
  )
  return (
    <nav aria-label="Keep reading" className="grid gap-2 border-t pt-6">
      <p className="font-medium">Keep reading</p>
      <ul className="flex flex-wrap gap-x-6 gap-y-2">
        {guides.map((page) => (
          <li key={page.path}>
            <a
              href={page.path}
              className="text-primary underline underline-offset-4 dark:text-foreground"
            >
              {page.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  )
}

/** 指南、关于与法律页的通用版式：正文全部来自 content.ts，无需脚本即可阅读 */
export function SitePageView({
  page,
  breadcrumb = false,
  children,
}: {
  page: SitePage
  /** 正文上方显示可见面包屑（与 pageBreadcrumbData 同源） */
  breadcrumb?: boolean
  children?: ReactNode
}) {
  return (
    <MarketingShell>
      <article className="mx-auto grid w-full max-w-3xl gap-12 px-4 py-8 md:px-8 md:py-12">
        <header className="grid gap-3">
          {breadcrumb && (
            <Breadcrumb
              label={m.marketing_linking_breadcrumb()}
              items={PAGE_TRAIL}
              current={page.label}
            />
          )}
          <h1 className="font-semibold text-heading-lg">{page.title}</h1>
          {page.intro && <p className="text-muted-foreground text-subtitle">{page.intro}</p>}
        </header>
        {children}
        {page.sections.map((section) => (
          <ContentSection key={section.heading} section={section} />
        ))}
        {page.faq && <FaqList faq={page.faq} />}
        {/* 站点页（关于、隐私、条款、联系）很短，页脚已有同样的链接，不再重复 */}
        {page.group !== 'site' && <GuideLinks current={page.path} />}
      </article>
    </MarketingShell>
  )
}
