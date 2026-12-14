import { AppError } from '@headbopcreator/shared'
import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@tanstack/react-start', async (original) => {
  const actual = await original<typeof import('@tanstack/react-start')>()
  const createServerFn = () => {
    const builder = {
      middleware: () => builder,
      inputValidator: () => builder,
      handler: (handle: (options: unknown) => unknown) => (options?: unknown) =>
        handle(options ?? {}),
    }
    return builder
  }
  return { ...actual, createServerFn }
})
vi.mock('@headbopcreator/shared/log', () => ({
  log: { warn: vi.fn(), error: vi.fn(), info: vi.fn() },
}))

const state = vi.hoisted(() => ({
  runtime: undefined as unknown,
  /** 公告读取若碰数据库，这里记一次 */
  dbReads: 0,
}))
vi.mock('../../server/runtime.ts', async (original) => ({
  ...(await original<typeof import('../../server/runtime.ts')>()),
  getWebRuntime: () => {
    if (!state.runtime)
      throw new AppError('RUNTIME_UNAVAILABLE', 'Request runtime is unavailable', { status: 503 })
    return state.runtime
  },
}))
vi.mock('@headbopcreator/db', async (original) => ({
  ...(await original<typeof import('@headbopcreator/db')>()),
  dbSettingStore: () => ({
    find: async () => {
      state.dbReads++
      return 'from database'
    },
  }),
}))

import { log } from '@headbopcreator/shared/log'
import { writePublicAnnouncement } from '../admin/public-announcement.ts'
import { getAnnouncement } from '../admin/settings-announcement.functions.ts'

function memoryCache() {
  const values = new Map<string, string>()
  return {
    values,
    get: vi.fn(async (key: string) => values.get(key) ?? null),
    put: vi.fn(async (key: string, value: string) => {
      values.set(key, value)
    }),
    delete: vi.fn(async (key: string) => {
      values.delete(key)
    }),
  }
}

/** runtime.db 被访问即记一次：公告读取不得碰数据库 */
function runtimeWith(cache: unknown) {
  return {
    get db() {
      state.dbReads++
      return {}
    },
    cache,
  }
}

beforeEach(() => {
  vi.mocked(log.warn).mockClear()
  state.dbReads = 0
  state.runtime = runtimeWith(memoryCache())
})

describe('访客读公告只读缓存（production-neon §4）', () => {
  it('冷缓存时返回无公告，零数据库访问', async () => {
    await expect(getAnnouncement()).resolves.toBe('')
    expect(state.dbReads).toBe(0)
  })

  it('后台保存写入的公开副本原样返回，零数据库访问', async () => {
    const cache = memoryCache()
    await writePublicAnnouncement(cache, 'Maintenance tonight')
    state.runtime = runtimeWith(cache)
    await expect(getAnnouncement()).resolves.toBe('Maintenance tonight')
    expect(state.dbReads).toBe(0)
    // 副本不设过期，不会过一分钟就消失
    expect(cache.put).toHaveBeenCalledWith('public:site.announcement', expect.any(String))
  })

  it('副本内容不是字符串时按无公告处理', async () => {
    const cache = memoryCache()
    cache.values.set('public:site.announcement', JSON.stringify({ v: { not: 'a string' } }))
    state.runtime = runtimeWith(cache)
    await expect(getAnnouncement()).resolves.toBe('')
  })

  it.each([
    ['缓存不是 JSON', vi.fn(async () => '{not json')],
    ['缓存读取出错', vi.fn(async () => Promise.reject(new Error('KV GET failed')))],
  ])('%s 时返回 null（保留当前显示）并记警告', async (_name, get) => {
    state.runtime = runtimeWith({ ...memoryCache(), get })
    await expect(getAnnouncement()).resolves.toBeNull()
    expect(log.warn).toHaveBeenCalledWith('site.announcement_read_failed', expect.anything())
    expect(state.dbReads).toBe(0)
  })

  it('没有请求 runtime（构建期预渲染）时按无公告写进静态 HTML', async () => {
    state.runtime = undefined
    await expect(getAnnouncement()).resolves.toBe('')
  })
})
