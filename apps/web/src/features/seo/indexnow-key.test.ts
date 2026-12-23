import { expect, it } from 'vitest'
import { requestLogPath } from './indexnow-key.ts'

const KEY = 'fake0key0for0tests0Abcd'

it('日志路径：密钥文件地址及其变体只记模板，固定地址与其他路径原样', () => {
  for (const path of [
    `/${KEY}.txt`,
    `/${KEY}.txt/`,
    `/zh/${KEY}.TXT`,
    `/${KEY}%2etxt`,
    `/%66${KEY.slice(1)}.txt`,
    '/0123456789.txt',
  ])
    expect(requestLogPath(path), path).toBe('/{key}.txt')
  for (const path of [
    '/',
    '/robots.txt',
    '/llms.txt',
    '/indexnow.txt',
    '/sitemap.xml',
    '/blog/a',
    '/%zz',
  ])
    expect(requestLogPath(path)).toBe(path)
})
