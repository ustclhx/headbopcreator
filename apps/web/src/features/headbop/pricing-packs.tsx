import { buttonVariants, cn } from '@headbopcreator/ui'
import { templateConfig } from '../../server/template-config.ts'
import type { PricingPlan } from '../marketing/pricing-data.ts'
import { formatPrice } from '../marketing/sections/pricing.tsx'
import { buyPath } from './buy-path.ts'
import { AI_CREDITS } from './content.ts'

/** 定价页首屏：标题与一行用量说明（只讲赠送额度、每次用量和有效期） */
export function PacksHero() {
  return (
    <section className="px-4 pt-6 pb-6 md:px-8 md:pt-8">
      <div className="mx-auto grid max-w-6xl gap-2">
        <h1 className="font-semibold text-heading-lg">Credit packs</h1>
        <p className="text-muted-foreground">
          New accounts get {templateConfig.billing.signupBonusCredits} free credits. AI 2D Avatar
          costs {AI_CREDITS.avatar} credits; AI Headbop Video costs {AI_CREDITS.video}. Pack credits
          last 365 days. The 2D maker is always free.
        </p>
      </div>
    </section>
  )
}

/** 三档一次性积分包：桌面三列，手机紧凑纵排 */
export function CreditPacks({
  packs,
  paymentsAvailable,
  onBuy,
}: {
  packs: readonly PricingPlan[]
  paymentsAvailable: boolean
  /** 点某档 Buy 时记统计；由定价页传入：本文件随路由的等待画面进首页包，不引入统计代码 */
  onBuy: (plan: string) => void
}) {
  return (
    <div className="grid gap-3">
      <ul className="grid gap-3 sm:grid-cols-3">
        {packs.map((pack) => {
          const price = pack.prices[0]
          return (
            <li
              key={pack.key}
              className="flex items-center gap-3 rounded-xl bg-card p-4 shadow-surface-2 sm:grid sm:gap-4 sm:p-6"
            >
              <div className="grid min-w-0 flex-1 gap-0.5">
                <h2 className="font-semibold text-title">{pack.credits} credits</h2>
                <p className="text-caption text-muted-foreground">
                  Up to {Math.floor(pack.credits / AI_CREDITS.avatar)} avatars or{' '}
                  {Math.floor(pack.credits / AI_CREDITS.video)} videos
                </p>
              </div>
              <span className="font-semibold text-title sm:text-heading">
                {price ? formatPrice(price.amount, price.currency, 'en') : '—'}
              </span>
              {paymentsAvailable && price ? (
                <a
                  href={buyPath(pack.key)}
                  rel="nofollow"
                  className={cn(buttonVariants({ size: 'sm' }), 'sm:w-full')}
                  aria-label={`Buy ${pack.credits} credits`}
                  onClick={() => onBuy(pack.key)}
                >
                  Buy
                </a>
              ) : (
                <span className="text-caption text-muted-foreground">Temporarily unavailable</span>
              )}
            </li>
          )
        })}
      </ul>
      <p className="text-caption text-muted-foreground">
        One-time payment, no subscription. If an AI run fails, its credits are returned.
      </p>
    </div>
  )
}
