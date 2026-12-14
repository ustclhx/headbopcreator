import { describe, expect, it } from 'vitest'
import { PRIVATE_PATHS } from '../src/features/seo/private-paths.ts'
import { robotsTxt } from './generate-crawler-files.ts'

describe('robots.txt（public/ 静态文件）', () => {
  it('每个抓取器分组都禁止收录登录后页面、接口与购买跳转', () => {
    const groups = robotsTxt()
      .split('\n\n')
      .filter((group) => group.startsWith('User-agent:'))
    expect(groups.length).toBeGreaterThan(1)
    for (const group of groups)
      for (const path of PRIVATE_PATHS) expect(group).toContain(`Disallow: ${path}\n`)
  })
})
