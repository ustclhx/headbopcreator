// AI 生成的站内提交规则：只经 /api/headbop/generate 受理（媒体插件的通用 /api/ai/tasks 拒收这两款模型）。
// 照片在预扣积分、调用 fal 之前于服务端校验；同一次用户操作的重试按幂等键只建一个任务。

import { aiTask, type Database, type File, file, notFound, scoped } from '@headbopcreator/db'
import { AppError } from '@headbopcreator/shared'
import type { Storage } from '@headbopcreator/storage'
import { z } from 'zod'
import { AI_MODES, AI_OPEN, type AiMode, HEADBOP_TERMS_VERSION } from './models.ts'

export const HEADBOP_MODEL_KEYS: ReadonlySet<string> = new Set(
  Object.values(AI_MODES).map((mode) => mode.modelKey),
)
export const HEADBOP_PHOTO_MAX_BYTES = 10 * 1024 * 1024
const PHOTO_TYPES: readonly string[] = ['image/png', 'image/jpeg', 'image/webp']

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

export function prepareHeadbopParams(mode: AiMode, fileId: string): Record<string, unknown> {
  const config = AI_MODES[mode]
  return mode === 'video'
    ? { prompt: config.prompt, image_url: fileId, duration: '6' }
    : { prompt: config.prompt, image_url: fileId }
}

const tooLarge = () => new AppError('FILE_TOO_LARGE', 'Image must be under 10 MB.', { status: 413 })
const wrongType = () =>
  new AppError('FILE_TYPE_NOT_ALLOWED', 'Use a PNG, JPG, or WebP image.', { status: 422 })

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

/** 按文件头判断实际格式；与声明的类型不符或不是这三种图片时返回 null */
export function sniffImageType(bytes: Uint8Array): string | null {
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to))
  if (
    bytes.length >= 16 &&
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every(
      (value, index) => bytes[index] === value,
    ) &&
    ascii(12, 16) === 'IHDR'
  )
    return 'image/png'
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)
    return 'image/jpeg'
  if (
    bytes.length >= 16 &&
    ascii(0, 4) === 'RIFF' &&
    ascii(8, 12) === 'WEBP' &&
    ['VP8 ', 'VP8L', 'VP8X'].includes(ascii(12, 16))
  )
    return 'image/webp'
  return null
}

async function readHead(storage: Storage, key: string): Promise<Uint8Array> {
  if (!storage.read)
    throw new AppError('STORAGE_UNAVAILABLE', 'File storage is unavailable', { status: 503 })
  const object = await storage.read(key, { offset: 0, length: 32 })
  if (!object) throw new AppError('FILE_NOT_READY', 'Input file is not confirmed')
  const reader = object.body.getReader()
  const chunks: number[] = []
  while (chunks.length < 32) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(...value)
  }
  await reader.cancel().catch(() => undefined)
  return Uint8Array.from(chunks.slice(0, 32))
}

/**
 * 预扣前的照片检查：文件行规则、存储里的实际大小，以及文件头确实是声明的图片格式。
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
    if (source.userId !== userId || source.modelKey !== AI_MODES.avatar.modelKey) throw wrongType()
  }
  const stored = await storage.head(row.r2Key)
  if (!stored) throw new AppError('FILE_NOT_READY', 'Input file is not confirmed')
  if (stored.size !== row.size) throw new AppError('FILE_NOT_READY', 'Input file is not confirmed')
  if (stored.size > HEADBOP_PHOTO_MAX_BYTES) throw tooLarge()
  if (sniffImageType(await readHead(storage, row.r2Key)) !== row.mime) throw wrongType()
}
