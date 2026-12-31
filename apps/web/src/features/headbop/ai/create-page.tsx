import {
  Alert,
  AlertDescription,
  Button,
  buttonVariants,
  Checkbox,
  cn,
  Label,
} from '@headbopcreator/ui'
import { type ChangeEvent, useEffect, useId, useRef, useState } from 'react'
import { AiQuestion } from '../../ai-question/lazy.tsx'
import { preparePvuvEvents, trackPvuvEvent } from '../../analytics/track.ts'
import { useSettledRead } from '../../billing/use-settled-read.ts'
import { ShareEarn } from '../../referral/share-earn.tsx'
import { SELECTED_TILE, STUDIO } from '../art-colors.ts'
import {
  AiRequestError,
  type AiTask,
  getTask,
  pollTask,
  submitTask,
  uploadImage,
} from './client.ts'
import { getHeadbopCreate } from './create.functions.ts'
import { createFunnel, isPaywallError } from './create-funnel.ts'
import {
  AI_CONSENT,
  AI_MODES,
  AI_OPEN,
  AI_PHOTO_KEY,
  type AiMode,
  creditsText,
  HEADBOP_TERMS_VERSION,
} from './models.ts'
import { preparePhotoForUpload } from './photo-prepare.ts'
import { createSubmitGate } from './submit-gate.ts'
import { VerifyEmailBonus } from './verify-email-bonus.tsx'

type Page = Awaited<ReturnType<typeof getHeadbopCreate>>

const MODES: readonly AiMode[] = ['avatar', 'video']
// 选图时的大小上限：上传前会缩小重画（photo-prepare.ts），实际上传的照片远小于服务端的 10 MB
const MAX_BYTES = 25 * 1024 * 1024

/** 服务端明确拒收或任务明确失败时的说明：这两种情况都没有扣积分（失败任务的预扣已退回） */
function errorText(code: string) {
  if (code === 'INSUFFICIENT_CREDITS' || code === 'CREDIT_DEBT') return 'Not enough credits.'
  if (code === 'FILE_TOO_LARGE') return 'Photo must be 25 MB or smaller.'
  if (code === 'FILE_TYPE_NOT_ALLOWED' || code === 'IMAGE_DIMENSIONS_TOO_LARGE')
    return "We couldn't open this file. Try another PNG, JPG, or WebP photo."
  if (code === 'RATE_LIMITED') return 'Too many requests. Wait a moment and try again.'
  if (code === 'STORAGE_QUOTA_EXCEEDED') return 'Storage limit reached.'
  if (code === 'WORKSPACE_READ_ONLY') return 'This account is read-only.'
  if (code === 'TERMS_NOT_ACCEPTED')
    return 'Our photo rules have been updated. Refresh the page to continue.'
  if (code === 'AI_UNAVAILABLE') return 'AI modes are unavailable right now. No credits were used.'
  return 'Something went wrong. No credits were used. Try again.'
}

/** 没收到服务端答复：不知道是否已提交，重试沿用同一个请求键，不会重复扣积分 */
const UNCONFIRMED =
  "We couldn't tell if this went through. Try again. You won't spend credits twice."

const POLL_LOST = 'Lost connection while checking status. Refresh the page before trying again.'

/** 文件下载地址：带 download=1 才返回附件下载头 */
function downloadHref(url: string) {
  return `${url}${url.includes('?') ? '&' : '?'}download=1`
}

type Props = {
  page: Page
  initialMode: AiMode
  /** 验证邮件里的链接无效或过期时，回到本页带的错误 */
  verifyError?: string | undefined
}

export function HeadbopCreatePage(props: Props) {
  const { page } = props
  if (!AI_OPEN)
    return (
      <div className="mx-auto grid w-full max-w-3xl gap-3 px-4 py-8 sm:py-12">
        <h1 className="font-semibold text-heading-lg">AI Studio</h1>
        <p className="text-muted-foreground" role="status">
          AI modes are coming soon. You have {creditsText(page.credits)} ready to use when they
          open.
        </p>
        <a href="/" className="justify-self-start font-semibold underline underline-offset-2">
          Make a free 2D headbop
        </a>
      </div>
    )
  return <CreatePageOpen {...props} />
}

function CreatePageOpen({ page, initialMode, verifyError }: Props) {
  const [mode, setMode] = useState<AiMode>(initialMode)
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  // 头像结果直接作为视频输入时，用已存好的文件 id，不再上传
  const [sourceFileId, setSourceFileId] = useState<string | null>(null)
  const [agreed, setAgreed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [task, setTask] = useState<AiTask | null>(null)
  const [credits, setCredits] = useState(page.credits)
  const [bonusPending, setBonusPending] = useState(page.bonusPending)
  const poller = useRef<{ stop: () => void } | null>(null)
  // 服务端以余额不足拒收时的模式：重读到余额后才知道该提示购买还是验证邮箱，届时再记事件
  const refused = useRef<AiMode | null>(null)
  function applyBalance(balance: Page) {
    setCredits(balance.credits)
    setBonusPending(balance.bonusPending)
    const mode = refused.current
    if (!mode) return
    refused.current = null
    funnel.paywall(mode, balance.bonusPending)
    // 按钮位置已换成购买或验证的提示，不再重复报「积分不足」
    if (balance.credits < AI_MODES[mode].credits) setError(null)
  }
  // 后一轮已预扣时，不用上一轮迟到的余额覆盖它。读取失败时保留本地估算。
  const refreshCredits = useSettledRead(
    async () => {
      const source = poller.current
      const balance = await getHeadbopCreate({ data: {} })
      return { source, balance }
    },
    ({ source, balance }) => {
      if (source === poller.current && balance.workspaceId === page.workspaceId)
        applyBalance(balance)
    },
  )
  /** 发验证邮件前重读：可能已在别的设备上验证过，或积分已经够用 */
  async function stillNeedsVerification() {
    const balance = await getHeadbopCreate({ data: {} })
    // 别的标签页换了账号：不动本页状态，照常发送，由服务端拒绝并说明
    if (balance.workspaceId !== page.workspaceId) return true
    applyBalance(balance)
    return balance.bonusPending && balance.credits < config.credits
  }
  // 已上传的照片不重复上传；提交闸防连点，结果不确定时保留请求键，重试时服务端返回同一个任务
  const uploaded = useRef<{ file: File; id: string } | null>(null)
  const [gate] = useState(createSubmitGate)
  const [funnel] = useState(createFunnel)
  const termsId = useId()
  const config = AI_MODES[mode]

  useEffect(preparePvuvEvents, [])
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
    let stage: 'upload' | 'submit' = 'upload'
    try {
      const taskId = await gate.run(
        async () => {
          setBusy(true)
          setError(null)
          setTask(null)
          let fileId = sourceFileId
          if (!fileId) {
            const photo = file as File
            if (uploaded.current?.file !== photo) {
              const prepared = await preparePhotoForUpload(photo)
              uploaded.current = { file: photo, id: await uploadImage(page.workspaceId, prepared) }
              trackPvuvEvent('upload', { mode })
            }
            fileId = uploaded.current.id
          }
          return { workspaceId: page.workspaceId, mode, fileId }
        },
        (attempt) => {
          stage = 'submit'
          trackPvuvEvent('generate_start', { mode })
          return submitTask({
            workspaceId: page.workspaceId,
            ...attempt,
            termsVersion: HEADBOP_TERMS_VERSION,
            consent: true,
          })
        },
      )
      // 上一次「生成」还没答复：这次点击不发请求
      if (taskId === undefined) return
      trackPvuvEvent('task_created', { mode })
      setCredits((c) => Math.max(0, c - config.credits))
      poller.current?.stop()
      poller.current = pollTask({
        load: (signal) => getTask(page.workspaceId, taskId, signal),
        onTask: (next) => {
          setTask(next)
          if (!['queued', 'running'].includes(next.status)) {
            setBusy(false)
            // 失败或取消时预扣积分已全额退回
            if (next.status !== 'succeeded') {
              setCredits((c) => c + config.credits)
              setError(errorText(next.errorCode ?? ''))
            }
            refreshCredits()
          }
        },
        onError: () => {
          setBusy(false)
          setError(POLL_LOST)
        },
      })
    } catch (err) {
      setBusy(false)
      if (isPaywallError(err)) {
        refused.current = mode
        refreshCredits()
      } else funnel.fail(mode, stage, err)
      if (err instanceof AiRequestError)
        // 照片审核的拦截原因由服务端写好（含未扣积分）
        setError(err.code === 'PHOTO_BLOCKED' && err.message ? err.message : errorText(err.code))
      else setError(UNCONFIRMED)
    }
  }

  const output = task?.status === 'succeeded' ? task.files[0] : undefined
  const running = busy || task?.status === 'queued' || task?.status === 'running'
  const lowCredits = credits < config.credits
  // 生成中先扣掉的积分失败会退回，等结束后仍不够才算余额不足
  const paywalled = lowCredits && !running && !page.readOnly
  useEffect(() => {
    if (paywalled) funnel.paywall(mode, bonusPending)
  }, [paywalled, mode, bonusPending, funnel])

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
        <h1 className="font-semibold text-heading-lg">AI Studio</h1>
        <p className="text-muted-foreground">
          {creditsText(credits)} left ·{' '}
          <a
            href="/pricing"
            className="underline underline-offset-2"
            onClick={() => trackPvuvEvent('buy_click', { from: 'create_balance' })}
          >
            Get more credits
          </a>
        </p>
      </div>

      <fieldset className="grid min-w-0 grid-cols-2 gap-2">
        <legend className="sr-only">AI mode</legend>
        {MODES.map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={mode === key}
            disabled={running}
            onClick={() => {
              setMode(key)
              setTask(null)
              setError(null)
            }}
            className={cn(
              'grid gap-0.5 rounded-xl p-3 text-left hover:bg-hover focus-visible:outline-2 focus-visible:outline-(--focus-ring) disabled:opacity-60',
              mode !== key && 'bg-muted',
            )}
            style={mode === key ? { ...SELECTED_TILE, color: STUDIO.ink } : undefined}
          >
            <span className="font-semibold">{AI_MODES[key].short}</span>
            <span className={cn('text-caption', mode !== key && 'text-muted-foreground')}>
              {AI_MODES[key].credits} credits
            </span>
          </button>
        ))}
      </fieldset>
      <p className="text-muted-foreground">{config.line}</p>

      <div className="grid gap-4 sm:grid-cols-2 sm:items-start">
        <div className="grid gap-4">
          <label
            className={cn(
              'grid cursor-pointer place-items-center overflow-hidden rounded-xl border-2 border-dashed text-center hover:bg-hover',
              preview ? 'aspect-square' : 'min-h-32 sm:aspect-square',
              running && 'pointer-events-none opacity-60',
            )}
          >
            {preview ? (
              <img src={preview} alt="Your upload" className="size-full object-contain" />
            ) : (
              <span className="grid gap-1 p-4">
                <span className="font-semibold">Choose a photo</span>
                <span className="text-caption text-muted-foreground">
                  One person or pet facing the camera. PNG, JPG, or WebP, up to 25 MB.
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

          <div className="grid gap-2">
            <div className="flex items-start gap-3">
              <Checkbox id={termsId} checked={agreed} onCheckedChange={setAgreed} />
              <Label htmlFor={termsId} className="font-normal leading-snug">
                {AI_CONSENT}
              </Label>
            </div>
            <p className="text-caption text-muted-foreground">
              No celebrities or public figures, and no nudity, sexual, or violent content. We check
              every photo before generating. If generation fails, credits are refunded
              automatically. See{' '}
              <a href="/terms" className="underline underline-offset-2">
                Terms
              </a>
              .
            </p>
          </div>

          {page.readOnly ? (
            <p role="status">This account is read-only.</p>
          ) : lowCredits && bonusPending ? (
            <VerifyEmailBonus
              userId={page.userId}
              email={page.email}
              mode={mode}
              linkFailed={verifyError !== undefined}
              stillNeeded={stillNeedsVerification}
            />
          ) : lowCredits ? (
            <p>
              Not enough credits.{' '}
              <a
                href="/pricing"
                className="font-semibold underline underline-offset-2"
                onClick={() => trackPvuvEvent('buy_click', { from: 'create_paywall' })}
              >
                Buy credits
              </a>
            </p>
          ) : (
            <Button
              className="w-full sm:w-auto sm:justify-self-start"
              disabled={!agreed || (!file && !sourceFileId) || running}
              aria-busy={running}
              onClick={() => void generate()}
            >
              {running ? 'Generating…' : `Generate · ${config.credits} credits`}
            </Button>
          )}

          {error && (
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
        </div>

        <div className={cn('grid gap-3', !running && !task && 'hidden sm:grid')}>
          <div className="grid aspect-square place-items-center overflow-hidden rounded-xl border bg-muted text-center">
            {output ? (
              task?.kind === 'video' ? (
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
                <img
                  src={output.downloadUrl}
                  alt="AI result"
                  className="size-full object-contain"
                />
              )
            ) : (
              <span className="p-4 text-muted-foreground" role="status">
                {running
                  ? mode === 'video'
                    ? 'Making your video. This takes about a minute.'
                    : 'Drawing your avatar. This takes a few seconds.'
                  : 'Your result will appear here.'}
              </span>
            )}
          </div>
          {output && (
            <div className="flex flex-wrap gap-2">
              <a
                href={downloadHref(output.downloadUrl)}
                className={buttonVariants({ variant: 'outline' })}
              >
                Download
              </a>
              {task?.kind === 'image' && (
                <>
                  <Button variant="outline" onClick={loadIntoStudio}>
                    Animate in 2D studio
                  </Button>
                  <Button onClick={useAvatarForVideo}>
                    Turn into AI video ({AI_MODES.video.credits} credits)
                  </Button>
                </>
              )}
            </div>
          )}
          {output && (
            <ShareEarn
              text={
                task?.kind === 'video'
                  ? 'I turned my photo into an AI headbop video with Headbop Creator'
                  : 'I turned my photo into an AI avatar with Headbop Creator'
              }
              link={() => `${window.location.origin}/`}
              copyLabel="Copy invite link"
              copiedMessage={() =>
                'Invite link copied (your AI result isn’t included—download it to share)'
              }
              onEarned={(added) => setCredits((c) => c + added)}
            />
          )}
          {output && <AiQuestion />}
        </div>
      </div>
    </div>
  )
}
