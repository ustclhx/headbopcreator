import type { KeyValueStore } from '@headbopcreator/platform'

/**
 * 公告的公开副本：后台保存设置时写入共享缓存（不设过期），访客读公告只读这一份，不回落数据库。
 * 副本缺失（从未保存过公告、缓存被清）按没有公告处理，横幅隐藏；后台再保存一次即恢复。
 */
const KEY = 'public:site.announcement'

export async function readPublicAnnouncement(cache: Pick<KeyValueStore, 'get'>): Promise<string> {
  const raw = await cache.get(KEY)
  if (raw == null) return ''
  const value = (JSON.parse(raw) as { v?: unknown }).v
  return typeof value === 'string' ? value : ''
}

export async function writePublicAnnouncement(
  cache: Pick<KeyValueStore, 'put'>,
  announcement: string,
): Promise<void> {
  await cache.put(KEY, JSON.stringify({ v: announcement }))
}
