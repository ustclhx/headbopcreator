import {
  createFileRoute,
  notFound as featureNotFound,
  getRouteApi,
  useRouter,
} from '@tanstack/react-router'
import { type ReactNode, type Ref, useEffect, useRef } from 'react'
import { preparePvuvEvents, trackEvent, trackPvuvEvent } from '../features/analytics/track.ts'
import { CreditPacks, PacksHero } from '../features/headbop/pricing-packs.tsx'
import { MarketingShell } from '../features/marketing/marketing-shell.tsx'
import { StaticPageBreadcrumb, staticTrail } from '../features/marketing/page-links.tsx'
import { getMarketingPricing } from '../features/marketing/pricing.functions.ts'
import {
  groupPricingPlans,
  marketingPlans,
  type PricingCatalog,
} from '../features/marketing/pricing-data.ts'
import { useLivePricing } from '../features/marketing/pricing-live.ts'
import { loadPricing } from '../features/marketing/pricing-loader.isomorphic.ts'
import { PRICING_MODE } from '../features/marketing/pricing-mode.ts'
import {
  PricingBody,
  PricingError,
  PricingSkeleton,
  type PricingState,
} from '../features/marketing/pricing-page.tsx'
import { PricingPreviewPage } from '../features/marketing/pricing-preview-page.tsx'
import {
  originFromMatches,
  pageHead,
  staticPage,
  structuredDataJson,
} from '../features/seo/metadata.ts'
import { mainLabel } from '../features/seo/page-links.ts'
import { breadcrumbListData, pricingData } from '../features/seo/structured-data.ts'
import { getLocale } from '../paraglide/runtime.js'

export const Route = createFileRoute('/pricing')({
  // 骨架默认留在路由树里、随每个页面的脚本下载；与页面组件拆在一起，首页就不带定价页的代码
  codeSplitGroupings: [
    ['component', 'pendingComponent'],
    ['errorComponent'],
    ['notFoundComponent'],
  ],
  beforeLoad: () => {
    if (!PRICING_MODE) throw featureNotFound()
  },
  // 预告价格由页面组件自己带着：loader 不拆包，在这里引用内容会把它带进首页脚本
  loader: ({ abortController }) =>
    PRICING_MODE === 'preview' ? null : loadPricing(abortController.signal),
  component: PricingPage,
  pendingComponent: () => (
    <PricingFrame state="loading">
      <PricingSkeleton />
    </PricingFrame>
  ),
  errorComponent: PricingFailed,
  head: ({ matches }) => {
    const page = staticPage('/pricing', getLocale())
    const appUrl = originFromMatches(matches)
    return pageHead(page, appUrl, [
      breadcrumbListData(staticTrail(page.path, page.locale), mainLabel(page), appUrl, page.locale),
    ])
  },
})

/**
 * 套餐报价的结构化数据：只在页面显示正式目录时输出，金额始终与显示一致（按小时重读后一起更新）。
 * 目录未确认时不输出，不能把示例金额或「缺货」告诉搜索引擎。
 */
function PricingOffers({ catalog }: { catalog: PricingCatalog }) {
  const { appUrl } = getRouteApi('__root__').useLoaderData()
  return pricingData(catalog, appUrl, getLocale()).map((data) => (
    <script
      key={data.productID}
      type="application/ld+json"
      // biome-ignore lint/security/noDangerouslySetInnerHtml: 自有目录数据，已转义 `<`
      dangerouslySetInnerHTML={{ __html: structuredDataJson(data) }}
    />
  ))
}

/** 本站只列积分包，报价也只写它们：不把页面上看不到的套餐告诉搜索引擎 */
const packsOnly = (catalog: PricingCatalog): PricingCatalog => ({
  ...catalog,
  plans: catalog.plans.filter((plan) => plan.type === 'credit_pack'),
})

function PricingFrame({
  state,
  plans,
  bodyRef,
  children,
}: {
  state: PricingState
  plans?: number | undefined
  bodyRef?: Ref<HTMLElement>
  children: ReactNode
}) {
  return (
    <MarketingShell>
      <StaticPageBreadcrumb path="/pricing" className="mx-auto max-w-6xl px-4 pt-6 md:px-8" />
      <PacksHero />
      <PricingBody state={state} plans={plans} {...(bodyRef && { ref: bodyRef })}>
        {children}
      </PricingBody>
    </MarketingShell>
  )
}

function PricingFailed() {
  const router = useRouter()
  return (
    <PricingFrame state="unavailable">
      <PricingError onRetry={() => void router.invalidate()} />
    </PricingFrame>
  )
}

/** 快重读（cachedOnly）只查共享缓存，小时轮询正常读取 */
const readPricing = (cachedOnly: boolean, signal: AbortSignal) =>
  getMarketingPricing({ data: { cachedOnly }, signal })

function PricingPage() {
  const initial = Route.useLoaderData()
  if (PRICING_MODE === 'preview') return <PricingPreviewPage />
  return initial && <LivePricingPage initial={initial} />
}

function LivePricingPage({ initial }: { initial: Awaited<ReturnType<typeof loadPricing>> }) {
  const body = useRef<HTMLElement>(null)
  const { catalog, status, retry } = useLivePricing(initial, readPricing)
  const settled = status === 'ready'
  useEffect(() => {
    trackEvent('paywall_view')
    preparePvuvEvents()
  }, [])
  // 本站只列积分包，带价格的套餐数也只数它们，与页面显示一致（发布后检查据此核对）
  const packs = groupPricingPlans(marketingPlans(catalog)).creditPacks
  const purchaseClosed = 'purchaseClosed' in catalog && catalog.purchaseClosed
  return (
    <PricingFrame
      state={status}
      plans={settled ? packs.filter((plan) => plan.prices.length > 0).length : undefined}
      bodyRef={body}
    >
      {settled ? (
        <>
          <PricingOffers catalog={packsOnly(catalog)} />
          <CreditPacks
            packs={packs}
            paymentsAvailable={
              !purchaseClosed && catalog.providers.some((provider) => provider.available)
            }
            onBuy={(plan) => trackPvuvEvent('buy_click', { from: 'pricing', plan })}
          />
        </>
      ) : status === 'unavailable' ? (
        // 重读用尽仍没有正式目录：不展示任何金额，交给访客重试（重新读取并调度刷新）
        <PricingError
          onRetry={() => {
            body.current?.focus({ preventScroll: true })
            retry()
          }}
        />
      ) : (
        <PricingSkeleton />
      )}
    </PricingFrame>
  )
}
