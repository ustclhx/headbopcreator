import { createFileRoute } from '@tanstack/react-router'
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

function PresetsPage() {
  return (
    <SitePageView page={sitePage(PATH)}>
      <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        {PRESETS.map((preset) => (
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
    </SitePageView>
  )
}
