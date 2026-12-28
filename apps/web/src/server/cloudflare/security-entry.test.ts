import { AppError } from '@headbopcreator/shared'
import { log } from '@headbopcreator/shared/log'
import { afterEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  checkEnv: vi.fn(),
  start: vi.fn(),
  capture: vi.fn(),
  projectGate: vi.fn(),
  meta: { requestId: 'server-generated-request-id', clientIp: '198.51.100.1' },
}))
vi.mock('@tanstack/react-start/server', () => ({
  createStartHandler: () => mocks.start,
  defaultStreamHandler: vi.fn(),
}))
vi.mock('@headbopcreator/platform/cloudflare', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  createCloudflareRequestMetadata: () => mocks.meta,
}))
vi.mock('../../server/cloudflare/env.ts', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  checkEnv: mocks.checkEnv,
}))
vi.mock('../project-gate.ts', () => ({ staticFirst: true, gateProjectRequest: mocks.projectGate }))
vi.mock('../../server/cloudflare/sentry.ts', () => ({
  instrumentWeb: (handler: unknown) => handler,
  captureServerError: mocks.capture,
  sentryEnabled: () => false,
}))
vi.mock('../../node/request-runtime.ts', () => ({
  requestWebRuntime: () => ({
    config: {},
    requestMeta: mocks.meta,
    observability: { captureError: mocks.capture },
  }),
}))
vi.mock('../../features/admin/gate.ts', () => ({ gateAdminRequest: (request: Request) => request }))
vi.mock('../../features/api-keys/gate.ts', () => ({
  gatePublicApiRequest: () => null,
  isPublicApiPath: () => false,
}))
vi.mock('../../features/i18n/gate.ts', () => ({ gateLocaleRequest: (request: Request) => request }))
vi.mock('../../features/i18n/request.server.ts', () => ({
  localizeRequest: (_request: unknown, _runtime: unknown, next: () => unknown) => next(),
}))

import node from '../../server.node.ts'
import cloudflare from '../../server.ts'

afterEach(() => vi.resetAllMocks())

function assertHeaders(response: Response, https: boolean) {
  expect(response.headers.get('x-request-id')).toBe(mocks.meta.requestId)
  expect(response.headers.get('x-frame-options')).toBe('DENY')
  expect(response.headers.get('x-content-type-options')).toBe('nosniff')
  expect(response.headers.get('referrer-policy')).toBe('strict-origin')
  expect(response.headers.has('strict-transport-security')).toBe(https)
  expect(response.headers.get('content-security-policy-report-only')).toContain(
    "frame-ancestors 'none'",
  )
}

describe.each(['cloudflare', 'node'] as const)('%s 响应入口安全头', (target) => {
  const call = (https = true) => {
    const request = new Request(`${https ? 'https' : 'http'}://example.test/login`, {
      headers: { 'x-request-id': 'forged' },
    })
    return target === 'node'
      ? node.fetch(request)
      : cloudflare.fetch(
          request as Parameters<typeof cloudflare.fetch>[0],
          {} as Cloudflare.Env,
          {} as ExecutionContext,
        )
  }
  it('只读重定向补头并保留 Location', async () => {
    const response = Response.redirect('https://example.test/next')
    mocks.start.mockResolvedValue(response)
    mocks.checkEnv.mockReturnValue(response)
    const result = await call(false)
    expect(result.status).toBe(302)
    expect(result.headers.get('location')).toBe('https://example.test/next')
    assertHeaders(result, false)
    expect(response.headers.has('x-frame-options')).toBe(false)
  })
  it('内部 AppError 顶层响应不暴露 code 或详情', async () => {
    const error = new AppError('PRIVATE_CREDIT_FAILURE', 'private failure', {
      status: 503,
      publicDetails: { secret: 'private' },
      expose: false,
    })
    mocks.start.mockRejectedValue(error)
    mocks.checkEnv.mockImplementation(() => {
      throw error
    })
    const response = await call()
    expect(response.status).toBe(503)
    expect(await response.json()).toEqual({
      error: { code: 'INTERNAL_ERROR', message: 'Internal error' },
    })
    // Cloudflare 的 instrumentWeb 在此测试中为透传；上报由独立 Sentry 测试验证。
    if (target === 'node') expect(mocks.capture).toHaveBeenCalledWith(error)
    assertHeaders(response, true)
  })
  it.each([new Error('private failure'), new AppError('DENIED', 'Denied', { status: 403 })])(
    '异常响应仍带安全头及可信请求 ID',
    async (error) => {
      mocks.start.mockRejectedValue(error)
      mocks.checkEnv.mockImplementation(() => {
        throw error
      })
      const response = await call()
      expect(response.status).toBe(error instanceof AppError ? 403 : 500)
      assertHeaders(response, true)
      expect(await response.text()).not.toContain('private failure')
    },
  )
})

describe.each(['cloudflare', 'node'] as const)('%s 入口的请求日志与 X-Robots-Tag', (target) => {
  // 只为通过运行时的环境解析，值都是占位
  const env = {
    APP_URL: 'https://example.test',
    BETTER_AUTH_SECRET: 'x'.repeat(40),
    GOOGLE_CLIENT_ID: 'id',
    GOOGLE_CLIENT_SECRET: 'secret',
    TURNSTILE_SECRET_KEY: 'secret',
    CACHE: { get: vi.fn(), put: vi.fn(), delete: vi.fn() },
    EMAIL_QUEUE: { send: vi.fn() },
    HYPERDRIVE: { connectionString: 'postgres://u:p@localhost:5432/db' },
    RL_AI: { limit: vi.fn() },
    RL_AUTH: { limit: vi.fn() },
  } as unknown as Cloudflare.Env
  const call = (path: string) => {
    const request = new Request(`https://example.test${path}`)
    return target === 'node'
      ? node.fetch(request)
      : cloudflare.fetch(
          request as Parameters<typeof cloudflare.fetch>[0],
          env,
          {} as ExecutionContext,
        )
  }
  it('请求日志只记录 IndexNow 密钥文件模板', async () => {
    // 当前文件由静态层直接返回，用其他同形文件覆盖进入应用的请求。
    const info = vi.spyOn(log, 'info')
    try {
      mocks.start.mockResolvedValue(new Response(null, { status: 404 }))
      mocks.checkEnv.mockReturnValue(null)
      await call('/other-key-001.txt')
      expect(info).toHaveBeenCalledWith(
        'http.request',
        expect.objectContaining({ path: '/{key}.txt' }),
      )
      expect(JSON.stringify(info.mock.calls)).not.toContain('other-key-001')
    } finally {
      info.mockRestore()
    }
  })
  it.each(['/create', '/login', '/Login', '/%6Cogin', '/Create', '/%63reate', '/app/x'])(
    '%s 带 noindex 响应头',
    async (path) => {
      mocks.start.mockResolvedValue(new Response('<html></html>'))
      mocks.checkEnv.mockReturnValue(null)
      const response = await call(path)
      expect(response.headers.get('x-robots-tag')).toBe('noindex, nofollow')
    },
  )
  it.each(['/', '/pricing', '/presets'])('%s 不带 noindex 响应头', async (path) => {
    mocks.start.mockResolvedValue(new Response('<html></html>'))
    mocks.checkEnv.mockReturnValue(null)
    expect((await call(path)).headers.has('x-robots-tag')).toBe(false)
  })
})

describe('Cloudflare 入口的项目闸门', () => {
  it('环境校验失败时钩子仍先执行，其响应按静态响应补安全头', async () => {
    mocks.checkEnv.mockReturnValue(new Response('Internal Server Error', { status: 500 }))
    mocks.projectGate.mockReturnValue(Response.redirect('https://example.test/about', 301))
    const response = await cloudflare.fetch(
      new Request('https://example.test/zh/about') as Parameters<typeof cloudflare.fetch>[0],
      {} as Cloudflare.Env,
      {} as ExecutionContext,
    )
    expect(response.status).toBe(301)
    expect(response.headers.get('location')).toBe('https://example.test/about')
    expect(mocks.projectGate).toHaveBeenCalledWith(
      expect.any(Request),
      expect.objectContaining({ envValid: false }),
    )
    assertHeaders(response, true)
    expect(mocks.start).not.toHaveBeenCalled()
  })
})

describe('Cloudflare 入口的爬虫上报', () => {
  const crawlerRequest = () =>
    new Request('https://example.test/', {
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; GPTBot/1.3)' },
    }) as Parameters<typeof cloudflare.fetch>[0]
  const env = { PVUV_SITE: 'wtm9aiLj', PVUV_INGEST_TOKEN: 'ingest-token' } as Cloudflare.Env

  it.each([
    ['500', () => Promise.resolve(new Response('boom', { status: 500 }))],
    ['超时', () => Promise.reject(new DOMException('timed out', 'TimeoutError'))],
  ])('上报 %s 时页面照常 200，上报只在 waitUntil 里', async (_label, reply) => {
    const send = vi.spyOn(globalThis, 'fetch').mockImplementation(reply)
    mocks.checkEnv.mockReturnValue(new Response('Internal Server Error', { status: 500 }))
    mocks.projectGate.mockReturnValue(new Response('<html></html>', { status: 200 }))
    const pending: Promise<unknown>[] = []
    const response = await cloudflare.fetch(crawlerRequest(), env, {
      waitUntil: (promise: Promise<unknown>) => {
        pending.push(promise)
      },
    } as unknown as ExecutionContext)
    expect(response.status).toBe(200)
    expect(pending).toHaveLength(1)
    await expect(Promise.all(pending)).resolves.toBeDefined()
    expect(send).toHaveBeenCalledWith(
      'https://api.pvuv.ai/v1/sites/wtm9aiLj/crawler_hits',
      expect.objectContaining({ method: 'POST' }),
    )
    send.mockRestore()
  })

  it('未配置令牌时不上报', async () => {
    const send = vi.spyOn(globalThis, 'fetch')
    mocks.projectGate.mockReturnValue(new Response('<html></html>', { status: 200 }))
    const pending: Promise<unknown>[] = []
    const response = await cloudflare.fetch(
      crawlerRequest(),
      { PVUV_SITE: 'wtm9aiLj' } as Cloudflare.Env,
      {
        waitUntil: (promise: Promise<unknown>) => {
          pending.push(promise)
        },
      } as unknown as ExecutionContext,
    )
    expect(response.status).toBe(200)
    expect(pending).toHaveLength(0)
    expect(send).not.toHaveBeenCalled()
    send.mockRestore()
  })
})
