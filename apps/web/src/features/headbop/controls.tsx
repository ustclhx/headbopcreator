// 工作台控制面板的小组件：分组卡片、滑杆、选项按钮。
// 分组标题用 H2：工作台紧跟页面 H1，用 H3 会让标题层级跳级（On Page SEO 检查项）；字号由类名决定，视觉不变。
import { Button } from '@headbopcreator/ui'
import type { ReactNode } from 'react'
import { ACCENT_DOT } from './art-colors.ts'

export function Group({
  title,
  children,
  aside,
  preset,
}: {
  title: string
  children: ReactNode
  aside?: ReactNode
  /** 内容受地址预设影响：应用参数之前隐藏内容（标题照常显示，见 settings.ts 的 PRESET_PENDING_ATTR） */
  preset?: boolean
}) {
  return (
    <section className="grid gap-3 rounded-2xl border-2 bg-card p-3 sm:p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-black text-caption uppercase tracking-wider">
          <span aria-hidden="true" className="size-3 rounded-full border-2" style={ACCENT_DOT} />
          {title}
        </h2>
        {aside}
      </div>
      {preset ? <div className="grid gap-3 preset-pending:invisible">{children}</div> : children}
    </section>
  )
}

export function Range({
  label,
  value,
  min,
  max,
  step,
  onChange,
  display,
}: {
  label: string
  value: number
  min: number
  max: number
  step: number
  onChange: (v: number) => void
  display: string
}) {
  return (
    <label className="grid gap-1">
      <span className="flex items-center justify-between text-body">
        <span>{label}</span>
        <span className="font-semibold tabular-nums">{display}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-8 w-full cursor-pointer accent-primary pointer-coarse:h-11"
      />
    </label>
  )
}

export function Chip({
  active,
  onClick,
  children,
  label,
}: {
  active: boolean
  onClick: () => void
  children: ReactNode
  label?: string
}) {
  return (
    <Button
      type="button"
      size="sm"
      variant={active ? 'primary' : 'secondary'}
      aria-pressed={active}
      aria-label={label}
      onClick={onClick}
    >
      {children}
    </Button>
  )
}
