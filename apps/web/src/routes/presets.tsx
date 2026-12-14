import { Tabs, TabsItem } from '@headbopcreator/ui'
import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import { CATEGORIES, type CategoryId } from '../features/headbop/characters/index.ts'
import { sitePage } from '../features/headbop/content.ts'
import { STYLES } from '../features/headbop/engine.ts'
import { siteHead } from '../features/headbop/head.ts'
import { PresetThumb } from '../features/headbop/PresetThumb.tsx'
import { PRESETS } from '../features/headbop/presets.ts'
import { SitePageView } from '../features/headbop/site-page.tsx'

const PATH = '/presets'

export const Route = createFileRoute('/presets')({
  head: ({ matches }) => siteHead(PATH, matches),
  component: PresetsPage,
})

// 第一个标签是全部；预渲染输出全部卡片，爬虫与无脚本访客都能看到
const FILTERS: readonly { id: CategoryId | 'all'; name: string }[] = [
  { id: 'all', name: 'All' },
  ...CATEGORIES,
]

function PresetsPage() {
  const [filter, setFilter] = useState(0)
  const active = FILTERS[filter]!.id
  const shown = active === 'all' ? PRESETS : PRESETS.filter((p) => p.category === active)
  return (
    <SitePageView page={sitePage(PATH)}>
      <div className="grid gap-4">
        <Tabs
          aria-label="Character style"
          idPrefix="presets-category"
          selectedIndex={filter}
          onSelect={setFilter}
        >
          {FILTERS.map((f, i) => (
            <TabsItem key={f.id} index={i} label={f.name} />
          ))}
        </Tabs>
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          {shown.map((preset) => (
            <li key={preset.id}>
              <a
                href={preset.href}
                className="grid gap-2 rounded-xl border p-3 transition-colors hover:bg-muted"
              >
                <PresetThumb preset={preset} />
                <span className="font-medium">{preset.name}</span>
                <span className="text-caption text-muted-foreground">
                  {preset.bpm} BPM ·{' '}
                  {STYLES.find((style) => style.id === preset.style)?.name ?? preset.style}
                </span>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </SitePageView>
  )
}
