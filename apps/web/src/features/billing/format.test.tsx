// @vitest-environment happy-dom
import { cleanup, render } from '@testing-library/react'
import { renderToString } from 'react-dom/server'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { baseLocale, overwriteGetLocale } from '../../paraglide/runtime.js'
import { billingFormat, useBillingFormat } from './format.ts'

// 用量、账单与任务页用同一种时区：访客自己的。跨日的时刻最容易看出差别
const AT = '2026-01-01T02:30:00Z'
const ZONE = 'America/Los_Angeles'

beforeEach(() => {
  overwriteGetLocale(() => baseLocale)
  vi.stubEnv('TZ', ZONE)
})
afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
})

function Times() {
  const format = useBillingFormat()
  return (
    <p>
      {format.dateTime(AT)} / {format.date(AT)}
    </p>
  )
}
const expected = (zone: string) => {
  const format = billingFormat(zone)
  return `${format.dateTime(AT)} / ${format.date(AT)}`
}

it('首屏按 UTC 输出，水合后换成访客时区，没有水合差异', () => {
  expect(expected(ZONE)).not.toBe(expected('UTC'))
  const container = document.createElement('div')
  container.innerHTML = renderToString(<Times />)
  expect(container.textContent).toBe(expected('UTC'))
  const onRecoverableError = vi.fn()
  render(<Times />, { container, hydrate: true, onRecoverableError })
  expect(container.textContent).toBe(expected(ZONE))
  expect(onRecoverableError).not.toHaveBeenCalled()
})
