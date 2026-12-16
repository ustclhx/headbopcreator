// 抓取文件（llms-full.txt）用的完整页面清单：目录里正文另放、由路由按需加载的页面换成完整版。
// 只给构建期脚本与测试用，不要从路由或共享组件导入（会把各页正文带进首页包）。
import { BPM_PAGE } from './bpm-page.ts'
import type { SitePage } from './content.ts'
import { GIF_PAGE } from './gif-page.ts'
import { PHOTO_PAGE } from './photo-page.ts'

const FULL = new Map([PHOTO_PAGE, GIF_PAGE, BPM_PAGE].map((page) => [page.path, page]))

export function fullPages(pages: readonly SitePage[]): SitePage[] {
  return pages.map((page) => FULL.get(page.path) ?? page)
}
