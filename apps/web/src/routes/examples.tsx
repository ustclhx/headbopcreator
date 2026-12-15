import { Button, buttonVariants } from '@headbopcreator/ui'
import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import { sitePage } from '../features/headbop/content.ts'
import {
  EXAMPLES_PUBLISHED,
  type Example,
  exampleSound,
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

/** schema.org 的 width/height 取 Distance 或 QuantitativeValue：用带单位的像素值 */
function pixels(value: number) {
  return { '@type': 'QuantitativeValue', value, unitText: 'px' }
}

/** 每个示例文件的结构化数据：动图与贴纸为 ImageObject，视频为 VideoObject */
function exampleMediaData(example: Example, appUrl: string): Record<string, unknown> {
  const { spec } = example
  const common = {
    name: example.name,
    description: example.alt,
    contentUrl: absoluteUrl(appUrl, example.file),
    thumbnailUrl: absoluteUrl(appUrl, example.preview),
    encodingFormat: spec.mime,
    width: pixels(spec.width),
    height: pixels(spec.height),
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
        <h2 className="font-semibold text-title">Downloadable examples</h2>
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
  const sound = exampleSound(example)
  return (
    <article className="flex h-full flex-col gap-4 rounded-xl border p-4">
      <div className="relative overflow-hidden rounded-lg bg-muted">
        {/* 预览图一直在：GIF 播放时换成原文件，视频播放时视频层叠在图片上 */}
        <img
          src={playing && !isVideo ? example.file : example.preview}
          alt={example.alt}
          width={spec.previewWidth}
          height={spec.previewHeight}
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          className="block h-auto w-full"
        />
        {playing && isVideo && (
          // 点播：点了 Play 才创建，不预加载
          // biome-ignore lint/a11y/useMediaCaption: 视频只有节拍，没有对白
          <video
            src={example.file}
            poster={example.preview}
            aria-label={example.name}
            preload="none"
            controls
            autoPlay
            playsInline
            className="absolute inset-0 size-full"
          />
        )}
        {animated && (
          <Button
            type="button"
            aria-pressed={playing}
            aria-label={`${playing ? 'Stop' : 'Play'} ${example.name} preview`}
            onClick={() => setPlaying(!playing)}
            className="absolute top-2 left-2"
          >
            {playing ? 'Stop' : 'Play'}
          </Button>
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
        {sound && (
          <>
            <p className="text-caption text-muted-foreground">Sound: {sound}</p>
            <p className="text-caption text-muted-foreground">
              To recreate it in the maker, choose {example.beatName} under Sound and set Video
              length to {example.beats} beats.
            </p>
          </>
        )}
      </div>
      <div className="mt-auto flex flex-wrap gap-2">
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
      </div>
    </article>
  )
}
