import { Button } from '@headbopcreator/ui'
import { Link, useRouterState } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { m } from '../../paraglide/messages.js'
import { signInDestination } from '../auth/sign-in-destination.ts'
import { CharacterFace } from '../headbop/PresetThumb.tsx'
import { signedInHint, signInPending } from '../i18n/home-locale.ts'
import { ThemeCycleButton } from '../theme/theme-cycle-button.tsx'
import { ThemeToggle } from '../theme/theme-toggle.tsx'
import { site } from './site.ts'

const NAV = [
  { href: '/presets', label: 'Presets' },
  { href: '/how-to-make-headbop-animation', label: 'How to' },
  { href: '/gif-export-tips', label: 'GIF tips' },
  { href: '/create', label: 'AI' },
  { href: '/pricing', label: 'Pricing' },
]

// 触屏上链接自身上下内边距撑到 44（20 + 12 × 2），文字与左右间距不变；鼠标设备不变（add-ui-touch-targets 5.8）
const navLink =
  'text-accent-foreground text-body font-medium underline-offset-4 hover:underline pointer-coarse:py-3'

// data-link-zone="nav"：链接图检查（scripts/check-links.mjs）据此把页头当作导航层，登录等入口不算正文链接
export function SiteHeader() {
  return (
    <header
      data-link-zone="nav"
      className="border-primary border-b-2 bg-accent text-accent-foreground"
    >
      {/* 窄屏允许换行：导航独占第二行（过长时行内横向滚动），站名与主题切换留在第一行，避免 390px 下整页横向溢出 */}
      <div className="mx-auto flex min-h-14 max-w-6xl flex-wrap items-center gap-x-6 gap-y-1 px-4 py-2 md:px-8 sm:flex-nowrap sm:py-0">
        <Link to="/" className="flex items-center gap-2 font-semibold">
          <span className="grid size-8 place-items-center overflow-hidden rounded-full border-2 border-primary bg-background">
            <CharacterFace id="shiba" className="size-7" />
          </span>
          {site.name}
        </Link>
        <nav
          aria-label={m.marketing_nav_label()}
          className="order-last flex w-full items-center gap-4 overflow-x-auto pb-1 sm:order-none sm:w-auto sm:flex-1 sm:overflow-visible sm:pb-0"
        >
          {NAV.map((item) => (
            <a key={item.href} href={item.href} className={navLink}>
              {item.label}
            </a>
          ))}
        </nav>
        {/* 主题切换放在页头，不再悬浮在右下角遮挡工作台按钮 */}
        <ThemeCycleButton className="ml-auto sm:hidden" />
        <ThemeToggle className="max-sm:hidden" />
        <AccountEntry />
      </div>
    </header>
  )
}

/** 登录链接：本页是登录后可回到的公开页（定价、AI 生成页等）时带上 redirect，否则登录后去默认的工作台 */
function signInHref(path: string): string {
  return signInDestination(`?redirect=${encodeURIComponent(path)}`) === path
    ? `/login?redirect=${encodeURIComponent(path)}`
    : '/login'
}

/**
 * 页头右侧的账户入口。公开页是预渲染静态页：服务端与首屏一律渲染 Sign in 链接（爬虫与不执行脚本的检查也能看到），
 * 挂载后才读浏览器里的登录标记（home-locale.ts，不请求会话、不查库），已登录时换成 Account，避免水合不一致。
 * 标记之后变化（/create 挂载时写入、另一标签页登录或退出）时跟着更新；刚从第三方登录回来时先确认一次。
 */
function AccountEntry() {
  const path = useRouterState({
    select: (state) => `${state.location.pathname}${state.location.searchStr}`,
  })
  const [signedIn, setSignedIn] = useState(false)
  useEffect(() => {
    const update = () => setSignedIn(signedInHint())
    update()
    window.addEventListener('storage', update)
    if (signInPending())
      void import('../auth/confirm-sign-in.ts').then((it) => it.confirmSignIn()).catch(() => {})
    return () => window.removeEventListener('storage', update)
  }, [])
  return (
    <Button asChild size="sm" variant={signedIn ? 'outline' : 'default'} className="shrink-0">
      {signedIn ? (
        <a href="/account">{m.marketing_nav_account()}</a>
      ) : (
        <a href={signInHref(path)}>{m.marketing_nav_sign_in()}</a>
      )}
    </Button>
  )
}
