import {
  fileUploadActions,
  submitMediaTask,
  uploadMediaFile,
} from '@headbopcreator/plugin-media/client'
import { pollMediaTask } from '@headbopcreator/plugin-media/polling'
import { getMediaTask, type MediaTask } from '@headbopcreator/plugin-media/tasks-client'
import {
  Alert,
  AlertDescription,
  Button,
  Checkbox,
  cn,
  Label,
  Tabs,
  TabsItem,
} from '@headbopcreator/ui'
import { type ChangeEvent, useEffect, useId, useRef, useState } from 'react'
import type { getHeadbopCreate } from './create.functions.ts'
import { AI_MODES, AI_PHOTO_KEY, type AiMode } from './models.ts'

type Page = Awaited<ReturnType<typeof getHeadbopCreate>>

const MODES: readonly AiMode[] = ['avatar', 'video']
const MAX_BYTES = 10 * 1024 * 1024

/** 失败原因写给用户看；积分不足给定价链接，其余失败说明未扣积分 */
function errorText(code: string) {
  if (code.includes('INSUFFICIENT') || code.includes('CREDITS'))
    return 'Not enough credits for this run.'
  if (code === 'FILE_TOO_LARGE') return 'Use an image under 10 MB.'
  return 'Something went wrong. No credits were used. Please try again.'
}

export function HeadbopCreatePage({ page, initialMode }: { page: Page; initialMode: AiMode }) {
  const [mode, setMode] = useState<AiMode>(initialMode)
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  // 头像结果直接作为视频输入时，用已存好的文件 id，不再上传
  const [sourceFileId, setSourceFileId] = useState<string | null>(null)
  const [agreed, setAgreed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [task, setTask] = useState<MediaTask | null>(null)
  const [credits, setCredits] = useState(page.credits)
  const poller = useRef<{ stop: () => void } | null>(null)
  const termsId = useId()
  const config = AI_MODES[mode]

  useEffect(() => () => poller.current?.stop(), [])
  useEffect(
    () => () => {
      if (preview?.startsWith('blob:')) URL.revokeObjectURL(preview)
    },
    [preview],
  )

  function onFile(e: ChangeEvent<HTMLInputElement>) {
    const next = e.target.files?.[0]
    e.target.value = ''
    if (!next) return
    if (next.size > MAX_BYTES) {
      setError(errorText('FILE_TOO_LARGE'))
      return
    }
    setError(null)
    setFile(next)
    setSourceFileId(null)
    setPreview(URL.createObjectURL(next))
  }

  async function generate() {
    if (!file && !sourceFileId) return
    setBusy(true)
    setError(null)
    setTask(null)
    try {
      const fileId =
        sourceFileId ??
        (await uploadMediaFile(page.workspaceId, file as File, fileUploadActions)).id
      const params: Record<string, unknown> = { prompt: config.prompt, image_url: fileId }
      const { taskId } = await submitMediaTask({
        workspaceId: page.workspaceId,
        modelKey: config.modelKey,
        params,
      })
      setCredits((c) => Math.max(0, c - config.credits))
      poller.current?.stop()
      poller.current = pollMediaTask({
        load: (signal) => getMediaTask(page.workspaceId, taskId, signal),
        onTask: (next) => {
          setTask(next)
          if (!['queued', 'running'].includes(next.status)) {
            setBusy(false)
            // 失败或取消时预扣积分已全额退回
            if (next.status !== 'succeeded') {
              setCredits((c) => c + config.credits)
              setError(errorText(next.errorCode ?? ''))
            }
          }
        },
        onError: () => {
          setBusy(false)
          setError(errorText(''))
        },
      })
    } catch (err) {
      setBusy(false)
      setError(errorText(err instanceof Error ? err.message : ''))
    }
  }

  const output = task?.status === 'succeeded' ? task.files[0] : undefined
  const running = busy || task?.status === 'queued' || task?.status === 'running'
  const lowCredits = credits < config.credits

  function useAvatarForVideo() {
    if (!output) return
    setSourceFileId(output.id)
    setPreview(output.downloadUrl)
    setFile(null)
    setTask(null)
    setMode('video')
  }

  function loadIntoStudio() {
    if (!output) return
    sessionStorage.setItem(AI_PHOTO_KEY, output.downloadUrl)
    window.location.assign('/')
  }

  return (
    <div className="mx-auto grid w-full max-w-3xl gap-6 px-4 py-8 sm:py-12">
      <div className="grid gap-2">
        <h1 className="font-semibold text-heading-lg">AI Headbop Creator</h1>
        <p className="text-muted-foreground">
          {credits} credits left ·{' '}
          <a href="/pricing" className="underline underline-offset-2">
            Get more credits
          </a>
        </p>
      </div>

      <Tabs
        aria-label="AI mode"
        idPrefix="hb-ai"
        selectedIndex={MODES.indexOf(mode)}
        onSelect={(i) => {
          if (running) return
          setMode(MODES[i] ?? 'avatar')
          setTask(null)
          setError(null)
        }}
      >
        {MODES.map((key, index) => (
          <TabsItem
            key={key}
            index={index}
            label={`${AI_MODES[key].name} · ${AI_MODES[key].credits} credits`}
          />
        ))}
      </Tabs>
      <p className="text-muted-foreground">{config.line}</p>

      <div className="grid gap-4 sm:grid-cols-2">
        <label
          className={cn(
            'grid aspect-square cursor-pointer place-items-center overflow-hidden rounded-xl border-2 border-dashed text-center hover:bg-hover',
            running && 'pointer-events-none opacity-60',
          )}
        >
          {preview ? (
            <img src={preview} alt="Your upload" className="size-full object-contain" />
          ) : (
            <span className="grid gap-1 p-4">
              <span className="font-semibold">Choose a photo</span>
              <span className="text-caption text-muted-foreground">
                One person or pet, facing the camera. PNG, JPG or WebP, up to 10 MB.
              </span>
            </span>
          )}
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="sr-only"
            disabled={running}
            onChange={onFile}
          />
        </label>

        <div className="grid aspect-square place-items-center overflow-hidden rounded-xl border bg-muted text-center">
          {output ? (
            mode === 'video' || task?.kind === 'video' ? (
              // biome-ignore lint/a11y/useMediaCaption: 无声视频，没有可配字幕的内容
              <video
                src={output.downloadUrl}
                className="size-full object-contain"
                autoPlay
                loop
                muted
                playsInline
                controls
              />
            ) : (
              <img src={output.downloadUrl} alt="AI result" className="size-full object-contain" />
            )
          ) : (
            <span className="p-4 text-muted-foreground" role="status">
              {running
                ? mode === 'video'
                  ? 'Making your video. This takes about a minute.'
                  : 'Drawing your avatar. This takes a few seconds.'
                : 'Your result appears here.'}
            </span>
          )}
        </div>
      </div>

      {output && (
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => window.open(output.downloadUrl, '_blank')}>
            Download
          </Button>
          {task?.kind === 'image' && (
            <>
              <Button variant="outline" onClick={loadIntoStudio}>
                Load into 2D studio
              </Button>
              <Button onClick={useAvatarForVideo}>Make an AI video from it</Button>
            </>
          )}
        </div>
      )}

      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <div className="grid gap-3 rounded-xl border p-4">
        <div className="flex items-start gap-3">
          <Checkbox id={termsId} checked={agreed} onCheckedChange={setAgreed} />
          <Label htmlFor={termsId} className="font-normal leading-snug">
            This is a photo of me, my pet, or a drawing I have the right to use.
          </Label>
        </div>
        <p className="text-caption text-muted-foreground">
          Don’t upload photos of other people without their consent. Photos of celebrities or public
          figures, and of anyone under 18, are not allowed. No nudity or sexual content. See the{' '}
          <a href="/terms" className="underline underline-offset-2">
            Terms
          </a>
          . If a run fails, your credits are returned in full.
        </p>
      </div>

      {page.readOnly ? (
        <p role="status">This team account is read-only.</p>
      ) : lowCredits ? (
        <a
          href="/pricing"
          className="justify-self-start font-semibold underline underline-offset-2"
        >
          Not enough credits. Get more credits
        </a>
      ) : (
        <Button
          className="justify-self-start"
          disabled={!agreed || (!file && !sourceFileId) || running}
          aria-busy={running}
          onClick={() => void generate()}
        >
          {running ? 'Working…' : `Generate · ${config.credits} credits`}
        </Button>
      )}
    </div>
  )
}
