// AI 生成的站内提交规则：只经 /api/headbop/generate 受理（媒体插件的通用 /api/ai/tasks 拒收这两款模型）。
// 照片在预扣积分、调用 fal 之前于服务端校验；同一次用户操作的重试按幂等键只建一个任务。

import { aiTask, type Database, type File, file, notFound, scoped } from '@headbopcreator/db'
import { AppError } from '@headbopcreator/shared'
import type { Storage } from '@headbopcreator/storage'
import { z } from 'zod'
import {
  AI_MODES,
  AI_OPEN,
  type AiMode,
  HEADBOP_PHOTO_MAX_SIDE,
  HEADBOP_TERMS_VERSION,
} from './models.ts'
import { decodePhoto } from './photo-decode.ts'
import { type PhotoReview, type RunVisionModel, reviewPhoto } from './photo-review.ts'

export const HEADBOP_MODEL_KEYS: ReadonlySet<string> = new Set(
  Object.values(AI_MODES).map((mode) => mode.modelKey),
)
export const HEADBOP_PHOTO_MAX_BYTES = 10 * 1024 * 1024
// 服务端能整张解码的格式；WebP 等其他格式由浏览器上传前转成 JPEG（create-page.tsx）
const PHOTO_TYPES: readonly string[] = ['image/png', 'image/jpeg']

export const headbopSubmitInput = z.strictObject({
  workspaceId: z.uuid(),
  mode: z.enum(['avatar', 'video']),
  fileId: z.uuid(),
  /** 浏览器为一次「生成」操作生成的键；网络重试沿用同一个 */
  requestId: z.uuid(),
  termsVersion: z.string().min(1).max(64),
  consent: z.literal(true),
})
export type HeadbopSubmitInput = z.infer<typeof headbopSubmitInput>

/** AI 关闭时最先拒收：不读文件、不预扣、不建任务 */
export function assertHeadbopOpen() {
  if (!AI_OPEN) throw new AppError('AI_UNAVAILABLE', 'AI modes are coming soon.', { status: 503 })
}

export function assertHeadbopTerms(version: string) {
  if (version !== HEADBOP_TERMS_VERSION)
    throw new AppError('TERMS_NOT_ACCEPTED', 'Please accept the current terms.', { status: 409 })
}

/**
 * 幂等键绑定用户、空间、模型与输入文件：同一键换了输入就是另一项操作，不会拿回别人的任务。
 * 前缀与 agent 工具的键分开，空间锁内查重（submitWorkspaceMedia）保证并发重放只建一个任务。
 */
export function headbopIdempotencyKey(
  input: Pick<HeadbopSubmitInput, 'workspaceId' | 'mode' | 'fileId' | 'requestId'>,
  userId: string,
) {
  return `headbop:${userId}:${input.workspaceId}:${AI_MODES[input.mode].modelKey}:${input.fileId}:${input.requestId}`
}

/**
 * 送给 fal 的参数全部由服务端决定，浏览器只选模式和照片。fal 的安全检查写死开启：
 * 视频模型 enable_safety_checker: true；头像模型（FLUX Kontext）没有这个参数，用 safety_tolerance 固定为默认档 "2"。
 */
export function prepareHeadbopParams(mode: AiMode, fileId: string): Record<string, unknown> {
  const config = AI_MODES[mode]
  return mode === 'video'
    ? { prompt: config.prompt, image_url: fileId, duration: '6', enable_safety_checker: true }
    : { prompt: config.prompt, image_url: fileId, safety_tolerance: '2' }
}

const tooLarge = () => new AppError('FILE_TOO_LARGE', 'Image must be under 10 MB.', { status: 413 })
const wrongType = () =>
  new AppError('FILE_TYPE_NOT_ALLOWED', 'Use a PNG or JPG image.', { status: 422 })
const tooManyPixels = () =>
  new AppError(
    'IMAGE_DIMENSIONS_TOO_LARGE',
    `Image must be ${HEADBOP_PHOTO_MAX_SIDE} x ${HEADBOP_PHOTO_MAX_SIDE} pixels or smaller.`,
    { status: 422 },
  )

/**
 * 文件行的同步检查，提交事务内对锁定后读到的行再查一遍：本人文件、已就绪、类型白名单、大小上限。
 * 视频可以用本人 AI 头像的结果（ai_output），来源任务在提交前已核对。
 */
export function assertHeadbopFile(
  row: Pick<File, 'userId' | 'status' | 'deletedAt' | 'purpose' | 'mime' | 'size' | 'sourceTaskId'>,
  userId: string,
  mode: AiMode,
) {
  if (row.userId !== userId) throw notFound()
  if (row.status !== 'ready' || row.deletedAt)
    throw new AppError('FILE_NOT_READY', 'Input file is not confirmed')
  const generated = mode === 'video' && row.purpose === 'ai_output' && row.sourceTaskId !== null
  if (row.purpose !== 'upload' && !generated) throw wrongType()
  if (!PHOTO_TYPES.includes(row.mime)) throw wrongType()
  if (row.size > HEADBOP_PHOTO_MAX_BYTES) throw tooLarge()
}

async function readBytes(storage: Storage, key: string): Promise<Uint8Array> {
  if (!storage.read)
    throw new AppError('STORAGE_UNAVAILABLE', 'File storage is unavailable', { status: 503 })
  const object = await storage.read(key)
  if (!object) throw new AppError('FILE_NOT_READY', 'Input file is not confirmed')
  return new Uint8Array(await new Response(object.body).arrayBuffer())
}

/**
 * 预扣前的照片检查：文件行规则、存储里的实际大小，再把整张对象读出来实际解码，
 * 格式须与声明一致、每边不超过上限。返回文件行和读出的字节：审核用的就是这份通过解码的内容，
 * 生成时 fal 读的是同一个存储对象（上传地址签了 If-None-Match: *，确认后不能被覆盖）。
 * 不合格时抛错，调用方不会预扣积分，也不会把文件交给 fal。
 */
export async function checkHeadbopPhoto(
  db: Database,
  storage: Storage,
  input: Pick<HeadbopSubmitInput, 'workspaceId' | 'mode' | 'fileId'>,
  userId: string,
) {
  const tenant = scoped(db, input.workspaceId)
  const row = await tenant.findById(file, input.fileId)
  assertHeadbopFile(row, userId, input.mode)
  if (row.purpose === 'ai_output') {
    const source = await tenant.findById(aiTask, row.sourceTaskId as string)
    // 来源须是本人经站内入口（记有条款确认）生成的 AI 头像
    const consent = (source.input as { consent?: { termsVersion?: unknown } } | null)?.consent
    if (
      source.userId !== userId ||
      source.modelKey !== AI_MODES.avatar.modelKey ||
      typeof consent?.termsVersion !== 'string'
    )
      throw wrongType()
  }
  const stored = await storage.head(row.r2Key)
  if (!stored) throw new AppError('FILE_NOT_READY', 'Input file is not confirmed')
  if (stored.size !== row.size) throw new AppError('FILE_NOT_READY', 'Input file is not confirmed')
  if (stored.size > HEADBOP_PHOTO_MAX_BYTES) throw tooLarge()
  const bytes = await readBytes(storage, row.r2Key)
  if (bytes.length !== row.size) throw new AppError('FILE_NOT_READY', 'Input file is not confirmed')
  const decoded = decodePhoto(bytes)
  if (!decoded.ok) throw decoded.reason === 'dimensions' ? tooManyPixels() : wrongType()
  if (decoded.mime !== row.mime) throw wrongType()
  return { row, bytes }
}

export interface PhotoReviewDeps {
  readonly prompt: string | undefined
  readonly config: string | undefined
  readonly run: RunVisionModel | undefined
}

const BLOCKED: Record<Exclude<PhotoReview, 'approved'>, string> = {
  public_figure:
    'This photo may show a celebrity or public figure. Try another photo you have permission to use.',
  sexual: 'This photo may contain nudity or sexual content.',
  violent: 'This photo may contain violent or graphic content.',
  unsure:
    "We couldn't confirm this photo is allowed. Try another photo where the face is clearly visible.",
  unavailable: "We couldn't check this photo right now. Try again in a few minutes.",
}

/**
 * 照片审核（预扣前）：拦名人 / 公众人物、明显色情与暴力，判不准或审核不可用都拒绝。
 * 本人 AI 头像的结果做视频时不再审核：它来自已审核的照片。
 */
export async function reviewHeadbopPhoto(
  photo: { row: Pick<File, 'purpose' | 'mime'>; bytes: Uint8Array },
  deps: PhotoReviewDeps,
) {
  const { row, bytes } = photo
  if (row.purpose === 'ai_output') return
  const review = await reviewPhoto({ bytes, mime: row.mime, ...deps })
  if (review === 'approved') return
  throw new AppError('PHOTO_BLOCKED', `${BLOCKED[review]} No credits were used.`, {
    status: review === 'unavailable' ? 503 : 422,
    details: { reason: review },
    publicDetails: { reason: review },
  })
}
