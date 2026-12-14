import { Link } from '@tanstack/react-router'
import { m } from '../../paraglide/messages.js'
import { CharacterFace } from '../headbop/PresetThumb.tsx'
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
      </div>
    </header>
  )
}
