import { pvuvSite } from '@headbopcreator/config/analytics'
import type templateConfig from '../../../template.config.ts'
import type { FrontProjectConfig } from '../src/front/project-config.ts'

/** 项目钩子（src/front/project.ts）用到的公开配置：前置不写 vars，构建时按主 Worker 的配置算好注入 */
export function frontProjectConfig(
  vars: Record<string, string | undefined>,
  config: Pick<typeof templateConfig, 'features' | 'i18n'>,
): FrontProjectConfig {
  return {
    crawler: {
      pvuv: pvuvSite(config.features.analytics, vars),
      locales: config.i18n.locales,
    },
  }
}
