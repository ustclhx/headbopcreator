import { Button, buttonVariants } from '@headbopcreator/ui'
import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import { sitePage } from '../features/headbop/content.ts'
import {
  EXAMPLE_VIDEO_BEATS,
  EXAMPLES_PUBLISHED,
  type Example,
  exampleTags,
  formatBytes,
  isoDuration,
} from '../features/headbop/examples.ts'
import { EXAMPLES } from '../features/headbop/examples-list.ts'
import { siteHead } from '../features/headbop/head.ts'
import {
  collectionPageData,
  pageBreadcrumbData,
  SitePageView,
} from '../features/headbop/site-page.tsx'
import { absoluteUrl } from '../features/seo/metadata.ts'

const PATH = '/examples'

/** 每个示例文件的结构化数据：动图与贴纸为 ImageObject，视频为 VideoObject */
function exampleMediaData(example: Example, appUrl: string): Record<string, unknown> {
  const { spec } = example
  const common = {
    name: example.name,
    description: example.alt,
    contentUrl: absoluteUrl(appUrl, example.file),
    thumbnailUrl: absoluteUrl(appUrl, example.preview),
    encodingFormat: spec.mime,
    width: spec.width,
    height: spec.height,
    contentSize: formatBytes(spec.bytes),
  }
  if (spec.mime.startsWith('video/'))
    return {
      '@type': 'VideoObject',
      ...common,
      uploadDate: EXAMPLES_PUBLISHED,
      ...(spec.seconds !== null && { duration: isoDuration(spec.seconds) }),
    }
  return { '@type': 'ImageObject', ...common }
}

export const Route = createFileRoute('/examples')({
  head: ({ matches }) =>
    siteHead(PATH, matches, (page, context) => [
      collectionPageData(
        page,
        EXAMPLES.map((example) => ({
          name: example.name,
          href: example.file,
          item: exampleMediaData(example, context.appUrl),
        })),
        context,
      ),
      pageBreadcrumbData(page, context),
    ]),
  component: ExamplesPage,
})

function ExamplesPage() {
  return (
    <SitePageView page={sitePage(PATH)}>
      <section className="grid gap-6">
        <h2 className="font-semibold text-title">All examples</h2>
        <ul className="grid gap-6 sm:grid-cols-2">
          {EXAMPLES.map((example, index) => (
            <li key={example.id}>
              <ExampleCard example={example} eager={index < 2} />
            </li>
          ))}
        </ul>
      </section>
    </SitePageView>
  )
}

function ExampleCard({ example, eager }: { example: Example; eager: boolean }) {
  const { spec } = example
  const [playing, setPlaying] = useState(false)
  const isVideo = spec.mime.startsWith('video/')
  const animated = spec.ext !== 'png'
  return (
    <article className="grid gap-4 rounded-xl border p-4">
      <div className="overflow-hidden rounded-lg bg-muted">
        {playing && isVideo ? (
          // 点播：点了 Play 才创建，不预加载；海报与静态预览同一张图
          // biome-ignore lint/a11y/useMediaCaption: 视频只有节拍，没有对白
          <video
            src={example.file}
            poster={example.preview}
            width={spec.previewWidth}
            height={spec.previewHeight}
            preload="none"
            controls
            autoPlay
            playsInline
            className="block h-auto w-full"
          />
        ) : (
          <img
            src={playing ? example.file : example.preview}
            alt={example.alt}
            width={spec.previewWidth}
            height={spec.previewHeight}
            loading={eager ? 'eager' : 'lazy'}
            decoding="async"
            className="block h-auto w-full"
          />
        )}
      </div>
      <div className="grid gap-1">
        <h3 className="font-medium text-subtitle">{example.name}</h3>
        <p className="text-caption text-muted-foreground">
          {exampleTags(example).map((tag, index) => (
            <span key={tag}>
              {index > 0 && ' · '}
              <span className="whitespace-nowrap">{tag}</span>
            </span>
          ))}
        </p>
        {example.beatName && (
          <p className="text-caption text-muted-foreground">
            Sound: {example.beatName} beat, {EXAMPLE_VIDEO_BEATS} beats
          </p>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        <a
          href={example.file}
          download
          type={spec.mime}
          data-link-zone="action"
          className={buttonVariants({ size: 'sm' })}
        >
          Download {spec.ext === 'png' ? 'PNG' : spec.ext.toUpperCase()}
        </a>
        <a
          href={example.href}
          data-link-zone="action"
          className={buttonVariants({ size: 'sm', variant: 'outline' })}
        >
          Open in Maker
        </a>
        {animated && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            aria-pressed={playing}
            aria-label={`${playing ? 'Stop' : 'Play'} ${example.name}`}
            onClick={() => setPlaying(!playing)}
          >
            {playing ? 'Stop' : 'Play'}
          </Button>
        )}
      </div>
    </article>
  )
}
