import { useHydrated } from '@tanstack/react-router'
import { m } from '../../paraglide/messages.js'
import { getLocale } from '../../paraglide/runtime.js'

// 账单与用量页共用的日期格式：按当前语言和访客自己的时区，与任务、作品、对话等页面一致。
// 单独成文件，用量页引用时不把账单区块组件带进它的分包。

export interface BillingFormat {
  readonly date: (value: Date | string | null) => string
  readonly dateTime: (value: Date | string) => string
}

export function billingFormat(timeZone?: string): BillingFormat {
  const format = (value: Date | string, options: Intl.DateTimeFormatOptions) =>
    new Date(value).toLocaleString(getLocale(), { ...options, timeZone })
  return {
    date: (value) => (value ? format(value, { dateStyle: 'medium' }) : m.billing_page_pending()),
    dateTime: (value) => format(value, { dateStyle: 'medium', timeStyle: 'short' }),
  }
}

/** 服务端不知道访客的时区：首屏与水合先按 UTC 输出（两端一致），水合后换成访客时区 */
export function useBillingFormat(): BillingFormat {
  return billingFormat(useHydrated() ? undefined : 'UTC')
}
