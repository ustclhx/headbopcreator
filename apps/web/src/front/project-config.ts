import type { CrawlerReportConfig } from '../features/analytics/crawler-hits.ts'

/** 项目钩子（project.ts）用到的公开配置，由 scripts/front-project.ts 在构建时算好 */
export interface FrontProjectConfig {
  readonly crawler: CrawlerReportConfig
}
