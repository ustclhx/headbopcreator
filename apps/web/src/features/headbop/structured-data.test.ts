import { existsSync, readFileSync } from 'node:fs'
import { CREDIT_PACKS } from '@headbopcreator/billing'
import { FIRST_TOUCH_COOKIE, FIRST_TOUCH_MAX_AGE_SECONDS } from '@headbopcreator/shared/analytics'
import { describe, expect, it } from 'vitest'
import { Route as AiVideoRoute } from '../../routes/ai-headbop-video.tsx'
import { Route as BpmCalculatorRoute } from '../../routes/bpm-to-loop-calculator.tsx'
import { Route as ExamplesRoute } from '../../routes/examples.tsx'
import { Route as GifRoute } from '../../routes/gif-export-tips.tsx'
import { Route as GifMakerRoute } from '../../routes/headbop-gif-maker.tsx'
import { Route as HomeRoute } from '../../routes/index.tsx'
import { Route as PhotoMakerRoute } from '../../routes/photo-headbop-maker.tsx'
import { Route as PresetsRoute } from '../../routes/presets.tsx'
import { Route as VectorRoute } from '../../routes/vector-headbop-guide.tsx'
import { templateConfig } from '../../server/template-config.ts'
import { AI_SOURCES, ASSISTANT_NAME } from '../ai-question/source.ts'
import { isPrivateRoute, PRIVATE_PATHS } from '../seo/private-paths.ts'
import { AI_MODES } from './ai/models.ts'
import { prepareHeadbopParams } from './ai/submit.server.ts'
import { BPM_PAGE, TABLE_BPMS } from './bpm-page.ts'
import {
  AI_CREDITS,
  AI_VIDEO_SECONDS,
  BONUS_LINE,
  PACK_CREDIT_DAYS,
  SIGNUP_BONUS_CREDITS,
  sitePage,
} from './content.ts'
import { EXAMPLES } from './examples-list.ts'
import { EMOTE_START_HREF, GIF_PAGE, GIF_PAGE_IMAGES, GIF_START_HREF } from './gif-page.ts'
import { PHOTO_MODE_SHOTS, PHOTO_PAGE } from './photo-page.ts'
import { PRESETS } from './presets.ts'
import { DEFAULTS, PHOTO_START_HREF, parseSettings, parseStartMode } from './settings.ts'
import { PAGE_TRAIL, sectionImages } from './site-page.tsx'

const appUrl = 'https://preview.example'
const matches = [{ routeId: '__root__', loaderData: { appUrl } }]

/** 经路由真实的 head 输出取 JSON-LD 与 <title>，路由里删掉注入就会失败 */
function headOf(route: { options: { head?: unknown } }, loaderData?: unknown) {
  const head = route.options.head as (ctx: { matches: unknown; loaderData?: unknown }) => {
    meta: { title?: string; name?: string; content?: string }[]
    links?: { rel: string; href: string }[]
    scripts: { type: string; children: string }[]
  }
  const result = head({ matches, loaderData })
  return {
    title: result.meta.find((meta) => meta.title)?.title,
    description: result.meta.find((meta) => meta.name === 'description')?.content,
    canonical: result.links?.find((link) => link.rel === 'canonical')?.href,
    data: result.scripts
      .filter((script) => script.type === 'application/ld+json')
      .map((script) => JSON.parse(script.children)),
  }
}

it('项目实际隐私页列出首触 Cookie 及与程序一致的保存天数', () => {
  const disclosure = sitePage('/privacy')
    .sections.flatMap((section) => section.paragraphs ?? [])
    .find((text) => text.includes(FIRST_TOUCH_COOKIE))
  expect(disclosure, '请在 /privacy 的分析说明里同步首触 Cookie 和保留期限').toContain(
    String(FIRST_TOUCH_MAX_AGE_SECONDS / 86400),
  )
})

// 本站 /privacy 渲染 content.ts 的 sitePage，不读 content/legal/*.mdx；收集用户数据的新功能必须写进这里
it('项目实际隐私页说明 AI 来源选填提问及每个来源', () => {
  const disclosure = sitePage('/privacy')
    .sections.flatMap((section) => section.paragraphs ?? [])
    .find((text) => AI_SOURCES.every((source) => text.includes(ASSISTANT_NAME[source])))
  expect(
    disclosure,
    '请在 content.ts 的 /privacy 段落里说明 AI 来源选填提问，并列出 ASSISTANT_NAME 的每个来源',
  ).toBeDefined()
})

describe('需要登录的路径', () => {
  it('大小写与百分号编码变体也算私有路径，公开页与相近前缀不算', () => {
    for (const path of [
      '/create',
      '/Create',
      '/%63reate',
      '/Login',
      '/%6Cogin',
      '/app/x',
      '/ACCOUNT',
    ])
      expect(isPrivateRoute(path, PRIVATE_PATHS), path).toBe(true)
    for (const path of ['/', '/pricing', '/presets', '/createx', '/%E0%A4%A'])
      expect(isPrivateRoute(path, PRIVATE_PATHS), path).toBe(false)
  })
})

describe('站内页结构化数据（经路由 head 输出）', () => {
  it('/presets 是 CollectionPage + ItemList，条目与预设一一对应，地址用运行时站点地址', () => {
    const { data } = headOf(PresetsRoute)
    const collection = data.find((item) => item['@type'] === 'CollectionPage')
    expect(collection.url).toBe(`${appUrl}/presets`)
    expect(collection.mainEntity['@type']).toBe('ItemList')
    expect(collection.mainEntity.itemListElement).toHaveLength(PRESETS.length)
    expect(collection.mainEntity.itemListElement[0]).toMatchObject({
      position: 1,
      name: PRESETS[0]?.name,
      url: `${appUrl}${PRESETS[0]?.href}`,
    })
    expect(data.some((item) => item['@type'] === 'BreadcrumbList')).toBe(true)
  })

  it('/examples 是 CollectionPage + ItemList：每项带真实文件的 ImageObject / VideoObject 与面包屑', () => {
    const { title, description, data } = headOf(ExamplesRoute)
    expect(title?.length).toBeLessThanOrEqual(60)
    expect(title?.toLowerCase()).toContain('headbop examples')
    expect(description?.length).toBeLessThanOrEqual(160)
    const collection = data.find((item) => item['@type'] === 'CollectionPage')
    expect(collection.url).toBe(`${appUrl}/examples`)
    const items = collection.mainEntity.itemListElement
    expect(items).toHaveLength(EXAMPLES.length)
    for (const [index, example] of EXAMPLES.entries()) {
      const media = items[index].item
      expect(media['@type']).toBe(
        example.spec.mime.startsWith('video/') ? 'VideoObject' : 'ImageObject',
      )
      expect(media).toMatchObject({
        contentUrl: `${appUrl}${example.file}`,
        thumbnailUrl: `${appUrl}${example.preview}`,
        encodingFormat: example.spec.mime,
        width: { '@type': 'QuantitativeValue', value: example.spec.width, unitText: 'px' },
        height: { '@type': 'QuantitativeValue', value: example.spec.height, unitText: 'px' },
      })
      if (media['@type'] === 'VideoObject') {
        expect(media.uploadDate).toMatch(/^\d{4}-\d{2}-\d{2}$/)
        expect(media.duration).toMatch(/^PT[\d.]+S$/)
      }
    }
    expect(data.some((item) => item['@type'] === 'BreadcrumbList')).toBe(true)
  })

  it('首页 canonical 是不带参数的首页（预设链接 /?c=… 的 HTML 与首页同一份）', () => {
    expect(headOf(HomeRoute).canonical).toBe(`${appUrl}/`)
  })

  it.each([
    ['/vector-headbop-guide', VectorRoute],
    ['/gif-export-tips', GifRoute],
  ])('%s 是 Article + BreadcrumbList，headline 与 <title> 一致', (path, route) => {
    const { title, data } = headOf(route)
    const article = data.find((item) => item['@type'] === 'Article')
    expect(article.headline).toBe(title)
    expect(article.headline).toMatch(/ \| Headbop Creator$/)
    expect(article.datePublished).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(article.dateModified).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(article.author.name).toBe('Headbop Creator')
    expect(article.publisher.name).toBe('Headbop Creator')
    expect(article.mainEntityOfPage).toBe(`${appUrl}${path}`)
    expect(article.image).toMatch(new RegExp(`^${appUrl}/examples/[a-z-]+\\.webp$`))
    const crumbs = data.find((item) => item['@type'] === 'BreadcrumbList')
    expect(crumbs.itemListElement[0]).toMatchObject({ position: 1, item: `${appUrl}/` })
    expect(crumbs.itemListElement).toHaveLength(2)
  })
})

describe('/ai-headbop-video', () => {
  const page = sitePage('/ai-headbop-video')

  it('标题含主词且不超长；WebApplication 指向本页且不带零价报价，FAQPage 问答与页面逐条相同，面包屑为首页 → 本页', () => {
    const { title, description, canonical, data } = headOf(AiVideoRoute)
    expect(title?.length).toBeLessThanOrEqual(60)
    expect(title).toContain(AI_MODES.video.name)
    expect(description?.length).toBeLessThanOrEqual(160)
    expect(canonical).toBe(`${appUrl}/ai-headbop-video`)
    const app = data.find((item) => item['@type'] === 'WebApplication')
    expect(app.url).toBe(`${appUrl}/ai-headbop-video`)
    expect(app.featureList).toEqual([AI_MODES.video.line, AI_MODES.avatar.line])
    // AI 按次消耗积分、赠分有资格条件：不能出现无条件的 price 0
    expect(app.offers).toBeUndefined()
    const faq = data.find((item) => item['@type'] === 'FAQPage')
    expect(
      faq.mainEntity.map((item: { name: string; acceptedAnswer: { text: string } }) => [
        item.name,
        item.acceptedAnswer.text,
      ]),
    ).toEqual(page.faq?.map((item) => [item.q, item.a]))
    const crumbs = data.find((item) => item['@type'] === 'BreadcrumbList')
    expect(crumbs.itemListElement).toEqual([
      { '@type': 'ListItem', position: 1, name: PAGE_TRAIL[0].label, item: `${appUrl}/` },
      { '@type': 'ListItem', position: 2, name: page.label },
    ])
  })

  it('赠分写明资格：正文与问答提到免费积分的地方都用 BONUS_LINE，不出现无条件的「新账号送分」', () => {
    const texts = [
      page.intro ?? '',
      ...page.sections.flatMap((section) => [
        ...(section.paragraphs ?? []),
        ...(section.steps ?? []).map((step) => step.text),
        ...(section.table?.note ? [section.table.note] : []),
      ]),
      ...(page.faq ?? []).map((item) => item.a),
    ]
    const mentions = texts.filter((text) => /free (AI )?credits/.test(text))
    expect(mentions.length).toBeGreaterThan(0)
    for (const text of mentions) expect(text).toContain(BONUS_LINE)
    expect(texts.join(' ')).not.toMatch(/(^|\. )New accounts/)
  })

  it('正文图片都是 public 下真实存在的文件', () => {
    const images = page.sections.flatMap(sectionImages)
    expect(images.length).toBeGreaterThan(0)
    for (const image of images)
      expect(existsSync(new URL(`../../../public${image.src}`, import.meta.url)), image.src).toBe(
        true,
      )
  })

  it('页面上的数字与代码一致：视频时长、注册赠送积分、积分包有效期', () => {
    expect(prepareHeadbopParams('video', 'file').duration).toBe(String(AI_VIDEO_SECONDS))
    expect(AI_MODES.video.line).toContain(`${AI_VIDEO_SECONDS}-second`)
    expect(SIGNUP_BONUS_CREDITS).toBe(templateConfig.billing.signupBonusCredits)
    for (const pack of CREDIT_PACKS) expect(pack.creditExpiryDays).toBe(PACK_CREDIT_DAYS)
  })
})

describe('/photo-headbop-maker', () => {
  const page = PHOTO_PAGE
  const texts = [
    page.intro ?? '',
    ...page.sections.flatMap((section) => [
      ...(section.paragraphs ?? []),
      ...(section.list ?? []),
      ...(section.steps ?? []).map((step) => step.text),
      ...(section.table?.rows.flat() ?? []),
    ]),
    ...(page.faq ?? []).map((item) => item.a),
  ]

  it('正文按路由 loader 取得；首页等共用的目录只有标题与摘要，不带本页正文', async () => {
    const loader = PhotoMakerRoute.options.loader as () => Promise<unknown>
    expect(await loader()).toBe(PHOTO_PAGE)
    expect(sitePage(page.path).sections).toEqual([])
    expect(sitePage(page.path).description).toBe(page.description)
  })

  it('标题含主词且不超长；WebApplication 指向本页，HowTo 与 FAQPage 与页面逐条相同，面包屑为首页 → 本页', () => {
    const { title, description, canonical, data } = headOf(PhotoMakerRoute, PHOTO_PAGE)
    expect(title?.length).toBeLessThanOrEqual(60)
    expect(title).toContain('Photo Headbop Maker')
    expect(description?.length).toBeLessThanOrEqual(160)
    expect(canonical).toBe(`${appUrl}/photo-headbop-maker`)
    const app = data.find((item) => item['@type'] === 'WebApplication')
    expect(app.url).toBe(`${appUrl}/photo-headbop-maker`)
    const howTo = data.find((item) => item['@type'] === 'HowTo')
    const steps = page.sections.flatMap((section) => section.steps ?? [])
    expect(steps.length).toBeGreaterThan(0)
    expect(
      howTo.step.map((step: { name: string; text: string }) => [step.name, step.text]),
    ).toEqual(steps.map((step) => [step.name, step.text]))
    const faq = data.find((item) => item['@type'] === 'FAQPage')
    expect(
      faq.mainEntity.map((item: { name: string; acceptedAnswer: { text: string } }) => [
        item.name,
        item.acceptedAnswer.text,
      ]),
    ).toEqual(page.faq?.map((item) => [item.q, item.a]))
    const crumbs = data.find((item) => item['@type'] === 'BreadcrumbList')
    expect(crumbs.itemListElement).toEqual([
      { '@type': 'ListItem', position: 1, name: PAGE_TRAIL[0].label, item: `${appUrl}/` },
      { '@type': 'ListItem', position: 2, name: page.label },
    ])
  })

  it('主按钮地址带 mode=photo，进工作台即为照片模式', () => {
    expect(parseStartMode(new URL(PHOTO_START_HREF, appUrl).search)).toBe('photo')
    expect(new URL(PHOTO_START_HREF, appUrl).pathname).toBe('/')
    // 宠物向的次要入口用的预设必须存在
    expect(PRESETS.some((preset) => preset.id === 'cat-snappy')).toBe(true)
  })

  it('AI 部分的数字取常量，赠分写明资格，正文与首页问答不逐字重复', () => {
    const joined = texts.join(' ')
    expect(joined).toContain(`${AI_CREDITS.avatar}\u00a0credits`)
    expect(joined).toContain(`${AI_CREDITS.video}\u00a0credits`)
    expect(joined).toContain(`about ${AI_VIDEO_SECONDS} seconds`)
    // 赠分与 /ai-headbop-video 用同一整句（含资格与验邮条件），删掉或改写都会失败
    expect(joined).toContain(`${BONUS_LINE} after email verification.`)
    const homeAnswers = new Set((sitePage('/').faq ?? []).flatMap((item) => [item.q, item.a]))
    for (const item of page.faq ?? []) {
      expect(homeAnswers.has(item.q), item.q).toBe(false)
      expect(homeAnswers.has(item.a), item.q).toBe(false)
    }
  })

  it('不写超出实现的承诺：隐私只承诺照片与导出留在本机，不保证每次对拍、视频更小或原样保留照片', () => {
    const all = [page.description, page.headTitle ?? '', ...texts].join(' ')
    for (const claim of [
      /nothing is uploaded/i,
      /never reaches/i,
      /exactly as it is/i,
      /every time/i,
      /smaller than/i,
      /every nod lands/i,
      /without a jump/i,
    ])
      expect(all, `改成只承诺照片、音频与导出留在本机，或按实现写：${claim}`).not.toMatch(claim)
  })

  it('正文与首图都是 public 下真实存在的文件', () => {
    const images = [
      ...page.sections.flatMap(sectionImages).map((image) => image.src),
      ...Object.values(PHOTO_MODE_SHOTS),
    ]
    for (const src of images)
      expect(existsSync(new URL(`../../../public${src}`, import.meta.url)), src).toBe(true)
  })
})

describe('/headbop-gif-maker', () => {
  const page = GIF_PAGE
  const texts = [
    page.intro ?? '',
    ...page.sections.flatMap((section) => [
      ...(section.paragraphs ?? []),
      ...(section.list ?? []),
      ...(section.steps ?? []).map((step) => step.text),
      ...(section.table?.rows.flat() ?? []),
    ]),
    ...(page.faq ?? []).map((item) => item.a),
  ]

  it('正文按路由 loader 取得；首页等共用的目录只有标题与摘要，不带本页正文', async () => {
    const loader = GifMakerRoute.options.loader as () => Promise<unknown>
    expect(await loader()).toBe(GIF_PAGE)
    expect(sitePage(page.path).sections).toEqual([])
    expect(sitePage(page.path).faq).toBeUndefined()
    expect(sitePage(page.path).description).toBe(page.description)
  })

  it('标题含主词且不超长；WebApplication 指向本页，HowTo 与 FAQPage 与页面逐条相同，面包屑为首页 → 本页', () => {
    const { title, description, canonical, data } = headOf(GifMakerRoute, GIF_PAGE)
    expect(title?.length).toBeLessThanOrEqual(60)
    expect(title).toContain('Headbop GIF Maker')
    expect(description?.length).toBeLessThanOrEqual(160)
    expect(canonical).toBe(`${appUrl}/headbop-gif-maker`)
    const app = data.find((item) => item['@type'] === 'WebApplication')
    expect(app.url).toBe(`${appUrl}/headbop-gif-maker`)
    const howTo = data.find((item) => item['@type'] === 'HowTo')
    const steps = page.sections.flatMap((section) => section.steps ?? [])
    expect(steps.length).toBeGreaterThan(0)
    expect(
      howTo.step.map((step: { name: string; text: string }) => [step.name, step.text]),
    ).toEqual(steps.map((step) => [step.name, step.text]))
    const faq = data.find((item) => item['@type'] === 'FAQPage')
    expect(
      faq.mainEntity.map((item: { name: string; acceptedAnswer: { text: string } }) => [
        item.name,
        item.acceptedAnswer.text,
      ]),
    ).toEqual(page.faq?.map((item) => [item.q, item.a]))
    expect(page.faq?.length).toBeGreaterThanOrEqual(5)
    expect(page.faq?.length).toBeLessThanOrEqual(7)
    const crumbs = data.find((item) => item['@type'] === 'BreadcrumbList')
    expect(crumbs.itemListElement).toEqual([
      { '@type': 'ListItem', position: 1, name: PAGE_TRAIL[0].label, item: `${appUrl}/` },
      { '@type': 'ListItem', position: 2, name: page.label },
    ])
  })

  it('主按钮打开透明背景、默认 480 的工作台，次按钮在同样设置上选 128', () => {
    const main = parseSettings(new URL(GIF_START_HREF, appUrl).search)
    expect(new URL(GIF_START_HREF, appUrl).pathname).toBe('/')
    expect(main.bg).toBe('transparent')
    expect(main.gif).toBe(DEFAULTS.gif)
    const emote = parseSettings(new URL(EMOTE_START_HREF, appUrl).search)
    expect(emote).toEqual({ ...main, gif: 128 })
  })

  it('问答不与首页、/gif-export-tips 逐字重复；/gif-export-tips 正文段落不被照抄', () => {
    const others = [sitePage('/'), sitePage('/gif-export-tips')]
    const seen = new Set(
      others.flatMap((other) => [
        ...(other.faq ?? []).flatMap((item) => [item.q, item.a]),
        ...other.sections.flatMap((section) => [
          ...(section.paragraphs ?? []),
          ...(section.list ?? []),
        ]),
      ]),
    )
    for (const item of page.faq ?? []) {
      expect(seen.has(item.q), item.q).toBe(false)
      expect(seen.has(item.a), item.q).toBe(false)
    }
    for (const text of texts) expect(seen.has(text), text).toBe(false)
  })

  it('不写超出实现的承诺，不写死第三方平台的数值上限', () => {
    const all = [page.description, page.headTitle ?? '', ...texts].join(' ')
    for (const claim of [
      /nothing is uploaded/i,
      /never reaches/i,
      /every time/i,
      // 「视频不一定更小」可以写，「视频更小」不行
      /(?<!n’t always )smaller than/i,
      /without a jump/i,
      /\b\d+\s?(KB|MB)\b/,
      /discord|slack|twitch|tiktok|google/i,
    ])
      expect(all, `按实现改写或去掉：${claim}`).not.toMatch(claim)
  })

  it('配图是 public 下真实存在、单张小于 300 KB 的 GIF，宽高与文件头一致', () => {
    for (const image of Object.values(GIF_PAGE_IMAGES)) {
      const file = new URL(`../../../public${image.src}`, import.meta.url)
      expect(existsSync(file), image.src).toBe(true)
      const bytes = new Uint8Array(readFileSync(file))
      expect(bytes.length, image.src).toBeLessThan(300_000)
      expect(String.fromCharCode(...bytes.subarray(0, 6))).toBe('GIF89a')
      const view = new DataView(bytes.buffer)
      expect([view.getUint16(6, true), view.getUint16(8, true)]).toEqual([
        image.width,
        image.height,
      ])
    }
  })

  it('配图默认显示的静图是同尺寸的 WebP（GIF 第一帧），点 Play 才播放 GIF', () => {
    for (const image of Object.values(GIF_PAGE_IMAGES)) {
      const file = new URL(`../../../public${image.still}`, import.meta.url)
      expect(existsSync(file), image.still).toBe(true)
      const bytes = new Uint8Array(readFileSync(file))
      const tag = (at: number, n: number) => String.fromCharCode(...bytes.subarray(at, at + n))
      expect([tag(0, 4), tag(8, 4)]).toEqual(['RIFF', 'WEBP'])
      const view = new DataView(bytes.buffer)
      const u24 = (at: number) => view.getUint16(at, true) + (bytes[at + 2]! << 16)
      // 有透明通道时是 VP8X 扩展头（画布宽高减一，各 24 位），否则是有损 VP8 帧头（各 14 位）
      const size =
        tag(12, 4) === 'VP8X'
          ? [u24(24) + 1, u24(27) + 1]
          : [view.getUint16(26, true) & 0x3fff, view.getUint16(28, true) & 0x3fff]
      expect(size, image.still).toEqual([image.width, image.height])
    }
  })
})

describe('/bpm-to-loop-calculator', () => {
  const page = BPM_PAGE

  it('正文按路由 loader 取得；首页等共用的目录只有标题与摘要，不带本页正文', async () => {
    const loader = BpmCalculatorRoute.options.loader as () => Promise<unknown>
    expect(await loader()).toBe(BPM_PAGE)
    expect(sitePage(page.path).sections).toEqual([])
    expect(sitePage(page.path).faq).toBeUndefined()
  })

  it('标题含主词且不超长；canonical 不带参数；WebApplication 指向本页，HowTo、FAQPage 与页面逐条相同，面包屑为首页 → 本页', () => {
    const { title, description, canonical, data } = headOf(BpmCalculatorRoute, BPM_PAGE)
    expect(title?.length).toBeLessThanOrEqual(60)
    expect(title).toContain('BPM to Loop')
    expect(description?.length).toBeLessThanOrEqual(160)
    expect(canonical).toBe(`${appUrl}/bpm-to-loop-calculator`)
    const app = data.find((item) => item['@type'] === 'WebApplication')
    expect(app.url).toBe(`${appUrl}/bpm-to-loop-calculator`)
    expect(app.applicationCategory).toBe('MultimediaApplication')
    const howTo = data.find((item) => item['@type'] === 'HowTo')
    const steps = page.sections.flatMap((section) => section.steps ?? [])
    expect(howTo.step.map((step: { name: string }) => step.name)).toEqual(
      steps.map((step) => step.name),
    )
    const faq = data.find((item) => item['@type'] === 'FAQPage')
    expect(faq.mainEntity.map((item: { name: string }) => item.name)).toEqual(
      page.faq?.map((item) => item.q),
    )
    expect(page.faq?.length).toBeGreaterThanOrEqual(5)
    expect(page.faq?.length).toBeLessThanOrEqual(7)
    const crumbs = data.find((item) => item['@type'] === 'BreadcrumbList')
    expect(crumbs.itemListElement.at(-1)).toEqual({
      '@type': 'ListItem',
      position: 2,
      name: page.label,
    })
  })

  it('对照表每个 BPM 一行，数字由计算器函数生成', () => {
    const table = page.sections.find((section) => section.table)?.table
    expect(table?.rows.map((row) => row[0])).toEqual(TABLE_BPMS.map(String))
  })
})
