// @vitest-environment happy-dom

import { cleanup, fireEvent, render } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { PricingPlan } from '../marketing/pricing-data.ts'
import { CreditPacks } from './pricing-packs.tsx'

afterEach(cleanup)

it('点某档 Buy 只交出套餐键，链接照常去 /buy', () => {
  const pack = {
    key: 'credits_100',
    credits: 100,
    prices: [{ amount: 900, currency: 'USD' }],
  } as unknown as PricingPlan
  const onBuy = vi.fn()
  const { container } = render(<CreditPacks packs={[pack]} paymentsAvailable onBuy={onBuy} />)
  const link = container.querySelector('a') as HTMLAnchorElement
  expect(link.getAttribute('href')).toBe('/buy?plan=credits_100')
  fireEvent.click(link)
  expect(onBuy.mock.calls).toEqual([['credits_100']])
})
