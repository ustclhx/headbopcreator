import { Button, useTheme } from '@headbopcreator/ui'
import { m } from '../../paraglide/messages.js'

const NEXT = { light: 'dark', dark: 'system', system: 'light' } as const

/** 手机页头用的紧凑主题按钮：一个图标按钮，依次切换浅色 → 深色 → 跟随系统 */
export function ThemeCycleButton({ className }: { className?: string }) {
  const { theme, setTheme } = useTheme()
  const label = { light: m.theme_light(), dark: m.theme_dark(), system: m.theme_system() }[theme]
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className={className}
      aria-label={`${m.theme_toggle_label()}: ${label}`}
      title={`${m.theme_toggle_label()}: ${label}`}
      onClick={() => setTheme(NEXT[theme])}
    >
      <svg
        viewBox="0 0 24 24"
        className="size-5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        aria-hidden="true"
      >
        {theme === 'light' && (
          <>
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
          </>
        )}
        {theme === 'dark' && <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z" />}
        {theme === 'system' && (
          <>
            <rect x="3" y="4" width="18" height="12" rx="2" />
            <path d="M8 20h8M12 16v4" />
          </>
        )}
      </svg>
    </Button>
  )
}
