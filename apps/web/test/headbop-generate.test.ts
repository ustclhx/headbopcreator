import { env } from 'cloudflare:workers'
import type { MediaProvider } from '@headbopcreator/ai'
import { createAuth } from '@headbopcreator/auth'
import { defineTemplateConfig } from '@headbopcreator/config'
import { getCreditBalance, grant } from '@headbopcreator/credits'
import { aiModel, aiTask, createDb, file, scoped } from '@headbopcreator/db'
import { DEFAULT_FREE_FEATURES } from '@headbopcreator/entitlements'
import {
  createCloudflareRateLimiter,
  createCloudflareWorkflow,
} from '@headbopcreator/platform/cloudflare'
import { newId } from '@headbopcreator/shared'
import type { Storage } from '@headbopcreator/storage'
import { encode as encodePng } from 'fast-png'
import { encode as encodeJpeg } from 'jpeg-js'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import {
  handleHeadbopSubmit,
  handleMediaSubmit,
  type MediaHttpDeps,
} from '../../../plugins/media/src/web/media-tasks.ts'
import { HEADBOP_MODEL_ROWS } from '../src/features/headbop/ai/model-rows.ts'
import { HEADBOP_TERMS_VERSION } from '../src/features/headbop/ai/models.ts'
import { templateConfig } from '../src/server/template-config.ts'

// 生产里 AI 暂未开放；这里打开以验证开放后的提交规则
vi.mock('../src/features/headbop/ai/models.ts', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../src/features/headbop/ai/models.ts')>()),
  AI_OPEN: true,
}))

const APP_URL = 'http://localhost:3000'
const EMAIL_DOMAIN = `${newId()}.headbop-generate-test.example`
const db = createDb(env.HYPERDRIVE)
const sql = db.$client
const auth = createAuth(
  { BETTER_AUTH_SECRET: 'fixture-secret-0123456789-abcdefghijklmnopqrstuvwxyz', APP_URL },
  db,
  {
    config: defineTemplateConfig({
      app: { name: 'TestApp', url: APP_URL, supportEmail: 'support@example.test' },
      auth: { oauth: [], turnstile: false },
    }),
    sendEmail: async () => {},
  },
)
const authPost = (path: string, body: unknown) =>
  auth.handler(
    new Request(`${APP_URL}/api/auth${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: APP_URL },
      body: JSON.stringify(body),
    }),
  )

async function account(name: string) {
  const email = `${name}-${newId()}@${EMAIL_DOMAIN}`
  const password = 'correct-horse-battery-staple'
  const registered = await authPost('/sign-up/email', { email, password, name })
  expect(registered.status).toBe(200)
  const { user } = (await registered.json()) as { user: { id: string } }
  const login = await authPost('/sign-in/email', { email, password })
  const cookie = login.headers
    .getSetCookie()
    .map((value) => value.split(';')[0])
    .join('; ')
  await grant(db, { workspaceId: user.id, source: 'admin', sourceRef: newId(), amount: 100 })
  return { userId: user.id, workspaceId: user.id, cookie }
}

/** 可解码的小照片：实际编码出来的 PNG 与 JPEG */
const pixels = (width: number, height: number, channels: 3 | 4) =>
  new Uint8Array(width * height * channels).fill(200)
const pngOf = (width: number, height: number) =>
  encodePng({ width, height, data: pixels(width, height, 4), channels: 4, depth: 8 })
const jpegOf = (width: number, height: number) =>
  Uint8Array.from(encodeJpeg({ width, height, data: pixels(width, height, 4) }, 90).data)
const PNG = pngOf(16, 16)
const JPEG = jpegOf(16, 16)
const NOT_AN_IMAGE = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>')
/** 文件头正确、内容坏掉：截掉图像数据 */
const BROKEN_PNG = PNG.subarray(0, 40)
const BROKEN_JPEG = Uint8Array.from([...JPEG.subarray(0, 200), ...new Uint8Array(200).fill(0x41)])
/** 只有几十字节，IHDR 却声明 100000 × 100000 */
const HUGE_HEADER_PNG = (() => {
  const bytes = Uint8Array.from(PNG)
  const view = new DataView(bytes.buffer)
  view.setUint32(16, 100_000)
  view.setUint32(20, 100_000)
  return bytes
})()
const WEBP = Uint8Array.from([
  ...new TextEncoder().encode('RIFF'),
  0x1a,
  0,
  0,
  0,
  ...new TextEncoder().encode('WEBPVP8L'),
  ...new Uint8Array(14),
])

/** 对象存储替身：按键保存实际字节，head 返回实际大小 */
function memoryStorage() {
  const objects = new Map<string, { bytes: Uint8Array; mime: string }>()
  const storage = {
    head: async (key: string) => {
      const object = objects.get(key)
      return object ? { size: object.bytes.length, mime: object.mime } : null
    },
    read: async (key: string, range?: { offset: number; length: number }) => {
      const object = objects.get(key)
      if (!object) return null
      const bytes = range
        ? object.bytes.subarray(range.offset, range.offset + range.length)
        : object.bytes
      return {
        body: new Blob([Uint8Array.from(bytes)]).stream(),
        etag: 'fixture',
        size: bytes.length,
      }
    },
    delete: async () => {},
    presignUpload: async () => {
      throw new Error('unused')
    },
    presignDownload: async () => 'https://files.example.test/unused',
  } satisfies Storage
  return { storage, objects }
}

const REVIEW_CONFIG = JSON.stringify({ model: '@cf/fixture/vision-model', minConfidence: 0.7 })
const verdict = (flags: Record<string, boolean> = {}, confidence = 0.9) => ({
  choices: [
    {
      message: {
        content: JSON.stringify({
          public_figure: false,
          sexual_content: false,
          graphic_violence: false,
          identity_unclear: false,
          ...flags,
          confidence,
        }),
      },
    },
  ],
})

function dependencies(answer: unknown = verdict(), prompt: string | undefined = 'fixture prompt') {
  let started = 0
  let reviewed = 0
  let reviewedImage = ''
  const provider: MediaProvider = {
    id: 'fal',
    capabilities: { idempotentSubmit: false },
    submit: async () => {
      throw new Error('web never calls the provider')
    },
    getStatus: async () => ({ status: 'queued' }),
    parseWebhook: async () => {
      throw new Error('unused')
    },
    cancel: async () => {},
  }
  const { storage, objects } = memoryStorage()
  const deps: Parameters<typeof handleHeadbopSubmit>[1] = {
    db,
    auth,
    storage,
    review: {
      prompt,
      config: REVIEW_CONFIG,
      run: async (_model, input) => {
        reviewed++
        reviewedImage = JSON.stringify(input)
        return answer
      },
    },
    env: { MEDIA_WEBHOOK_SECRET: 'fixture-media-webhook-secret' },
    rateLimiter: createCloudflareRateLimiter({ RL_AI: { limit: async () => ({ success: true }) } }),
    providerFactory: () => provider,
    entitlements: async () => ({
      key: 'fixture',
      sort: 0,
      features: { ...DEFAULT_FREE_FEATURES, models: ['*'], maxConcurrentTasks: 10 },
    }),
    workflow: {
      available: true,
      value: createCloudflareWorkflow({
        // 工作流是调用 fal 的唯一途径：started 为 0 即照片没有交给服务商
        create: async () => {
          started++
          return {
            id: 'fixture-created',
            status: async () => ({ status: 'running' }),
            terminate: async () => {},
            sendEvent: async () => {},
          }
        },
        get: async () => {
          throw new Error('unused')
        },
      } as unknown as Parameters<typeof createCloudflareWorkflow>[0]),
    },
  }
  return {
    deps,
    objects,
    started: () => started,
    reviewed: () => reviewed,
    reviewedImage: () => reviewedImage,
  }
}

async function upload(
  who: { userId: string; workspaceId: string },
  objects: Map<string, { bytes: Uint8Array; mime: string }>,
  options: { mime?: string; bytes?: Uint8Array; size?: number; userId?: string } = {},
) {
  const id = newId()
  const bytes = options.bytes ?? PNG
  const mime = options.mime ?? 'image/png'
  const r2Key = `ws/${who.workspaceId}/${id}`
  await scoped(db, who.workspaceId).insert(file, {
    id,
    userId: options.userId ?? who.userId,
    purpose: 'upload',
    status: 'ready',
    r2Key,
    mime,
    size: options.size ?? bytes.length,
  })
  objects.set(r2Key, { bytes, mime })
  return id
}

function generate(
  who: { workspaceId: string; cookie: string },
  deps: Parameters<typeof handleHeadbopSubmit>[1],
  body: Record<string, unknown>,
) {
  return handleHeadbopSubmit(
    new Request(`${APP_URL}/api/headbop/generate`, {
      method: 'POST',
      headers: { cookie: who.cookie, 'content-type': 'application/json' },
      body: JSON.stringify({
        workspaceId: who.workspaceId,
        mode: 'avatar',
        requestId: crypto.randomUUID(),
        termsVersion: HEADBOP_TERMS_VERSION,
        consent: true,
        ...body,
      }),
    }),
    deps,
  )
}

async function untouched(workspaceId: string, started: number) {
  expect(started).toBe(0)
  expect(await scoped(db, workspaceId).count(aiTask)).toBe(0)
  expect(await getCreditBalance(db, workspaceId)).toMatchObject({ available: 100, held: 0 })
}

beforeAll(async () => {
  for (const row of HEADBOP_MODEL_ROWS)
    await db
      .insert(aiModel)
      .values({ ...row, enabled: true })
      .onConflictDoUpdate({ target: aiModel.key, set: { ...row, enabled: true } })
})

afterAll(async () => {
  const ids = sql`select id from "user" where email like ${`%@${EMAIL_DOMAIN}`}`
  await sql`delete from file where workspace_id in (${ids})`
  await sql`delete from ai_task where workspace_id in (${ids})`
  await sql`delete from credit_hold_allocation where hold_id in (select id from credit_hold where workspace_id in (${ids}))`
  await sql`delete from credit_ledger where workspace_id in (${ids})`
  await sql`delete from credit_hold where workspace_id in (${ids})`
  await sql`delete from credit_grant where workspace_id in (${ids})`
  await sql`delete from session where user_id in (${ids})`
  await sql`delete from account where user_id in (${ids})`
  await sql`delete from member where organization_id in (${ids}) or user_id in (${ids})`
  await sql`delete from organization where id in (${ids})`
  await sql`delete from "user" where id in (${ids})`
})

describe.skipIf(!templateConfig.plugins.media)('headbop AI generation', () => {
  it('creates one task per user action, even when the request is retried', async () => {
    const who = await account('retry')
    const { deps, objects, started, reviewed } = dependencies()
    const fileId = await upload(who, objects)
    const requestId = crypto.randomUUID()
    const first = await generate(who, deps, { fileId, requestId })
    expect(first.status).toBe(202)
    const replay = await generate(who, deps, { fileId, requestId })
    expect(replay.status).toBe(202)
    const { taskId } = (await first.json()) as { taskId: string }
    expect(((await replay.json()) as { taskId: string }).taskId).toBe(taskId)
    expect(started()).toBe(1)
    // 重试直接拿回原任务，不再审核
    expect(reviewed()).toBe(1)
    expect(await scoped(db, who.workspaceId).count(aiTask)).toBe(1)
    expect(await getCreditBalance(db, who.workspaceId)).toMatchObject({ held: 3 })
    const [task] = await sql`select input from ai_task where id=${taskId}`
    // 送给 fal 的参数由服务端决定：固定提示词与安全检查；条款版本随任务保存
    expect(task?.input.params).toEqual({
      prompt: HEADBOP_MODEL_ROWS[0]?.paramsSchema.properties.prompt.default,
      image_url: fileId,
      output_format: 'jpeg',
      safety_tolerance: '2',
    })
    expect(task?.input.consent).toMatchObject({ termsVersion: HEADBOP_TERMS_VERSION })

    // 同一个键换了照片是另一项操作，不会拿回上一个任务
    const other = await upload(who, objects)
    const changed = await generate(who, deps, { fileId: other, requestId })
    expect(((await changed.json()) as { taskId: string }).taskId).not.toBe(taskId)
    expect(started()).toBe(2)
  })

  it('两个同键的并发提交只建一个任务、只预扣一次', async () => {
    const who = await account('concurrent')
    const { deps, objects, started } = dependencies()
    const fileId = await upload(who, objects)
    const requestId = crypto.randomUUID()
    const responses = await Promise.all([
      generate(who, deps, { fileId, requestId }),
      generate(who, deps, { fileId, requestId }),
    ])
    expect(responses.map((r) => r.status)).toEqual([202, 202])
    const ids = await Promise.all(
      responses.map(async (r) => ((await r.json()) as { taskId: string }).taskId),
    )
    expect(ids[0]).toBe(ids[1])
    expect(started()).toBe(1)
    expect(await scoped(db, who.workspaceId).count(aiTask)).toBe(1)
    expect(await getCreditBalance(db, who.workspaceId)).toMatchObject({ held: 3 })
  })

  it('accepts a decodable JPEG and reviews exactly the stored bytes', async () => {
    const who = await account('jpeg')
    const { deps, objects, started, reviewedImage } = dependencies()
    const fileId = await upload(who, objects, { bytes: JPEG, mime: 'image/jpeg' })
    const response = await generate(who, deps, { fileId })
    expect(response.status).toBe(202)
    expect(started()).toBe(1)
    expect(reviewedImage()).toContain(Buffer.from(JPEG).toString('base64'))
  })

  it.each([
    ['a type outside PNG and JPEG', { mime: 'image/gif' }, 'FILE_TYPE_NOT_ALLOWED'],
    [
      'a WebP file (the browser converts it before upload)',
      { bytes: WEBP, mime: 'image/webp' },
      'FILE_TYPE_NOT_ALLOWED',
    ],
    ['a file over 10 MiB', { size: 10 * 1024 * 1024 + 1 }, 'FILE_TOO_LARGE'],
    ['content that is not the declared image', { bytes: NOT_AN_IMAGE }, 'FILE_TYPE_NOT_ALLOWED'],
    ['a JPEG declared as PNG', { bytes: JPEG }, 'FILE_TYPE_NOT_ALLOWED'],
    ['a PNG header with truncated image data', { bytes: BROKEN_PNG }, 'FILE_TYPE_NOT_ALLOWED'],
    [
      'a JPEG header with garbage after it',
      { bytes: BROKEN_JPEG, mime: 'image/jpeg' },
      'FILE_TYPE_NOT_ALLOWED',
    ],
    ['a PNG wider than 2048 px', { bytes: pngOf(2049, 1) }, 'IMAGE_DIMENSIONS_TOO_LARGE'],
    [
      'a JPEG taller than 2048 px',
      { bytes: jpegOf(1, 2049), mime: 'image/jpeg' },
      'IMAGE_DIMENSIONS_TOO_LARGE',
    ],
    [
      'a tiny PNG that declares 100000 × 100000',
      { bytes: HUGE_HEADER_PNG },
      'IMAGE_DIMENSIONS_TOO_LARGE',
    ],
  ] as const)('rejects %s before reviewing, reserving or starting', async (_, options, code) => {
    const who = await account('invalid')
    const { deps, objects, started, reviewed } = dependencies()
    const fileId = await upload(who, objects, options)
    const response = await generate(who, deps, { fileId })
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe(code)
    expect(reviewed()).toBe(0)
    await untouched(who.workspaceId, started())
  })

  it('视频可用本人站内生成的头像结果，不再审核；来源任务没有条款确认的不收', async () => {
    const who = await account('avatar-source')
    const { deps, objects, started, reviewed } = dependencies()
    const output = async (input: Record<string, unknown>) => {
      const sourceTaskId = newId()
      await scoped(db, who.workspaceId).insert(aiTask, {
        id: sourceTaskId,
        userId: who.userId,
        kind: 'image',
        modelKey: HEADBOP_MODEL_ROWS[0]?.key as string,
        pricing: HEADBOP_MODEL_ROWS[0]?.pricing as never,
        status: 'succeeded',
        input,
        provider: 'fal',
        providerRequestKey: newId(),
        deadlineAt: new Date(),
      })
      const id = newId()
      const r2Key = `ws/${who.workspaceId}/${id}`
      await scoped(db, who.workspaceId).insert(file, {
        id,
        userId: who.userId,
        purpose: 'ai_output',
        sourceTaskId,
        status: 'ready',
        r2Key,
        mime: 'image/png',
        size: PNG.length,
      })
      objects.set(r2Key, { bytes: PNG, mime: 'image/png' })
      return id
    }
    const bare = await output({})
    const refused = await generate(who, deps, { fileId: bare, mode: 'video' })
    expect(((await refused.json()) as { error: { code: string } }).error.code).toBe(
      'FILE_TYPE_NOT_ALLOWED',
    )
    expect(started()).toBe(0)
    const consented = await output({ consent: { termsVersion: HEADBOP_TERMS_VERSION } })
    const ok = await generate(who, deps, { fileId: consented, mode: 'video' })
    expect(ok.status).toBe(202)
    expect(started()).toBe(1)
    expect(reviewed()).toBe(0)
  })

  it('rejects a stored object whose size differs from the record', async () => {
    const who = await account('size')
    const { deps, objects, started } = dependencies()
    const fileId = await upload(who, objects, { size: PNG.length + 1 })
    const response = await generate(who, deps, { fileId })
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe(
      'FILE_NOT_READY',
    )
    await untouched(who.workspaceId, started())
  })

  it('requires the current terms and explicit consent', async () => {
    const who = await account('terms')
    const { deps, objects, started } = dependencies()
    const fileId = await upload(who, objects)
    const stale = await generate(who, deps, { fileId, termsVersion: 'old' })
    expect(stale.status).toBe(409)
    const unchecked = await generate(who, deps, { fileId, consent: false })
    expect(unchecked.status).toBe(400)
    await untouched(who.workspaceId, started())
  })

  it('refuses headbop models on the generic task endpoint', async () => {
    const who = await account('generic')
    const { deps, objects, started } = dependencies()
    const fileId = await upload(who, objects)
    for (const row of HEADBOP_MODEL_ROWS) {
      const response = await handleMediaSubmit(
        new Request(`${APP_URL}/api/ai/tasks`, {
          method: 'POST',
          headers: { cookie: who.cookie, 'content-type': 'application/json' },
          body: JSON.stringify({
            workspaceId: who.workspaceId,
            modelKey: row.key,
            params: { prompt: row.paramsSchema.properties.prompt.default, image_url: fileId },
          }),
        }),
        deps,
      )
      expect(response.status).toBe(404)
    }
    await untouched(who.workspaceId, started())
  })

  it('视频任务固定开启 fal 安全检查，浏览器传来的参数一概不用', async () => {
    const who = await account('video')
    const { deps, objects } = dependencies()
    const fileId = await upload(who, objects)
    const response = await generate(who, deps, {
      fileId,
      mode: 'video',
      params: { enable_safety_checker: false },
    })
    // 多余字段让请求整体无效
    expect(response.status).toBe(400)
    const ok = await generate(who, deps, { fileId, mode: 'video' })
    expect(ok.status).toBe(202)
    const { taskId } = (await ok.json()) as { taskId: string }
    const [task] = await sql`select input from ai_task where id=${taskId}`
    expect(task?.input.params).toMatchObject({
      image_url: fileId,
      duration: '6',
      prompt_optimizer: false,
      enable_safety_checker: true,
    })
  })

  it.each([
    ['a celebrity or public figure', verdict({ public_figure: true }), 'public_figure'],
    ['sexual content', verdict({ sexual_content: true }), 'sexual'],
    ['violent content', verdict({ graphic_violence: true }), 'violent'],
    ['an answer the review is not sure about', verdict({}, 0.3), 'unsure'],
    ['a person whose face cannot be seen', verdict({ identity_unclear: true }), 'unsure'],
  ] as const)('blocks %s before reserving or starting', async (_, answer, reason) => {
    const who = await account('blocked')
    const { deps, objects, started } = dependencies(answer)
    const fileId = await upload(who, objects)
    const response = await generate(who, deps, { fileId })
    expect(response.status).toBe(422)
    expect(await response.json()).toMatchObject({
      error: { code: 'PHOTO_BLOCKED', details: { reason } },
    })
    await untouched(who.workspaceId, started())
  })

  it('审核不可用（未配置提示词）时拒绝，不预扣', async () => {
    const who = await account('unavailable')
    const { deps, objects, started, reviewed } = dependencies(verdict(), '')
    const fileId = await upload(who, objects)
    const response = await generate(who, deps, { fileId })
    expect(response.status).toBe(503)
    expect(reviewed()).toBe(0)
    await untouched(who.workspaceId, started())
  })
})
