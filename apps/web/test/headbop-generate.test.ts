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

const PNG = Uint8Array.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 1,
])
const NOT_AN_IMAGE = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>')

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

function dependencies() {
  let started = 0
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
  const deps: MediaHttpDeps & { storage: Storage } = {
    db,
    auth,
    storage,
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
  return { deps, objects, started: () => started }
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
  deps: MediaHttpDeps & { storage: Storage },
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
    const { deps, objects, started } = dependencies()
    const fileId = await upload(who, objects)
    const requestId = crypto.randomUUID()
    const first = await generate(who, deps, { fileId, requestId })
    expect(first.status).toBe(202)
    const replay = await generate(who, deps, { fileId, requestId })
    expect(replay.status).toBe(202)
    const { taskId } = (await first.json()) as { taskId: string }
    expect(((await replay.json()) as { taskId: string }).taskId).toBe(taskId)
    expect(started()).toBe(1)
    expect(await scoped(db, who.workspaceId).count(aiTask)).toBe(1)
    expect(await getCreditBalance(db, who.workspaceId)).toMatchObject({ held: 3 })
    const [task] = await sql`select input from ai_task where id=${taskId}`
    expect(task?.input.params).toMatchObject({ image_url: fileId })

    // 同一个键换了照片是另一项操作，不会拿回上一个任务
    const other = await upload(who, objects)
    const changed = await generate(who, deps, { fileId: other, requestId })
    expect(((await changed.json()) as { taskId: string }).taskId).not.toBe(taskId)
    expect(started()).toBe(2)
  })

  it.each([
    ['a type outside PNG, JPEG and WebP', { mime: 'image/gif' }, 'FILE_TYPE_NOT_ALLOWED'],
    ['a file over 10 MiB', { size: 10 * 1024 * 1024 + 1 }, 'FILE_TOO_LARGE'],
    ['content that is not the declared image', { bytes: NOT_AN_IMAGE }, 'FILE_TYPE_NOT_ALLOWED'],
  ] as const)('rejects %s before reserving or starting', async (_, options, code) => {
    const who = await account('invalid')
    const { deps, objects, started } = dependencies()
    const fileId = await upload(who, objects, options)
    const response = await generate(who, deps, { fileId })
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe(code)
    await untouched(who.workspaceId, started())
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
})
