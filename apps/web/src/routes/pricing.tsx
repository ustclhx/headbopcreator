import { createFileRoute, notFound as featureNotFound, useRouter } from '@tanstack/react-router'
import { type ReactNode, useEffect } from 'react'
import { preparePvuvEvents, trackEvent, trackPvuvEvent } from '../features/analytics/track.ts'
import { CreditPacks, PacksHero } from '../features/headbop/pricing-packs.tsx'
import { MarketingShell } from '../features/marketing/marketing-shell.tsx'
import { StaticPageBreadcrumb, staticTrail } from '../features/marketing/page-links.tsx'
import { getMarketingPricing } from '../features/marketing/pricing.functions.ts'
import { groupPricingPlans, marketingPlans } from '../features/marketing/pricing-data.ts'
import { useLivePricing } from '../features/marketing/pricing-live.ts'
import { PricingBody, PricingError, PricingSkeleton } from '../features/marketing/pricing-page.tsx'
import { originFromMatches, pageHead, staticPage } from '../features/seo/metadata.ts'
import { mainLabel } from '../features/seo/page-links.ts'
import { breadcrumbListData, pricingData } from '../features/seo/structured-data.ts'
import { getLocale } from '../paraglide/runtime.js'
import { templateConfig } from '../server/template-config.ts'

export const Route = createFileRoute('/pricing')({
  beforeLoad: () => {
    if (!templateConfig.billing.enabled) throw featureNotFound()
  },
  loader: () => getMarketingPricing(),
  component: PricingPage,
  pendingComponent: () => (
    <PricingFrame>
      <PricingSkeleton />
    </PricingFrame>
  ),
  errorComponent: PricingFailed,
  head: ({ matches, loaderData }) => {
    const page = staticPage('/pricing', getLocale())
    const appUrl = originFromMatches(matches)
    return pageHead(page, appUrl, [
      breadcrumbListData(staticTrail(page.path, page.locale), mainLabel(page), appUrl, page.locale),
      // 构建快照态的可买状态与金额都未确认，不输出套餐报价（不能宣称缺货），水合后取到实时目录
      ...(loaderData && !loaderData.snapshot ? pricingData(loaderData, appUrl, page.locale) : []),
    ])
  },
})

function PricingFrame({ children }: { children: ReactNode }) {
  return (
    <MarketingShell>
      <StaticPageBreadcrumb path="/pricing" className="mx-auto max-w-6xl px-4 pt-6 md:px-8" />
      <PacksHero />
      <PricingBody>{children}</PricingBody>
    </MarketingShell>
  )
}

function PricingFailed() {
  const router = useRouter()
  return (
    <PricingFrame>
      <PricingError onRetry={() => void router.invalidate()} />
    </PricingFrame>
  )
}

/** 快重读（cachedOnly）只查共享缓存，小时轮询正常读取 */
const readPricing = (cachedOnly: boolean, signal: AbortSignal) =>
  getMarketingPricing({ data: { cachedOnly }, signal })

function PricingPage() {
  const router = useRouter()
  const { catalog, status } = useLivePricing(Route.useLoaderData(), readPricing)
  const settled = status === 'ready'
  useEffect(() => {
    trackEvent('paywall_view')
    preparePvuvEvents()
  }, [])
  const groups = groupPricingPlans(marketingPlans(catalog))
  return (
    <PricingFrame>
      {settled ? (
        <CreditPacks
          packs={groups.creditPacks}
          paymentsAvailable={catalog.providers.some((provider) => provider.available)}
          onBuy={(plan) => trackPvuvEvent('buy_click', { from: 'pricing', plan })}
        />
      ) : status === 'unavailable' ? (
        // 冷缓存重读用尽仍没有正式目录：不展示构建快照里的示例金额，交给访客重试（重新读取并调度刷新）
        <PricingError onRetry={() => void router.invalidate()} />
      ) : (
        <PricingSkeleton />
      )}
    </PricingFrame>
  )
}
