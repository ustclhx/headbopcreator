// 首页 SEO 文案（标题、描述）：staticPage('/') 与分享卡片默认分享图副标题共用。
// 独立成小模块，分享卡片版式只依赖这里，不把 metadata.ts 拉进分享卡片的服务端模块图。
import { sitePage } from '../headbop/content.ts'

export function homePageCopy(_locale: string): [title: string, description: string] {
  // 本站只有英文；首页标题与描述和 llms.txt、结构化数据同源（features/headbop/content.ts）
  const home = sitePage('/')
  return [home.headTitle ?? home.title, home.description]
}
