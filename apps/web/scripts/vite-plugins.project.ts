import type { PluginTarget } from '@headbopcreator/config'
import type { Plugin, PluginOption } from 'vite'
import { crawlerFiles } from './generate-crawler-files.ts'

/**
 * 项目自己的 Vite 插件，本地开发、端到端测试、Cloudflare 构建与自托管构建都会加载。
 *
 * 构建前要先生成文件的（如往 public/ 写数据或图片），挂在这里的 `config` 钩子上，不要写成 package.json 的
 * `predev`、`prebuild` 或 `dev`、`build` 前面的命令：测试和自托管会直接启动 Vite，那些命令不会运行。例如：
 *
 *   return [{ name: 'project:data', config: { order: 'pre', handler: () => generateData() } }]
 *
 * 一次构建会执行多次（预渲染会再读一遍配置），生成步骤要能重复运行，内容没变就不要重写文件。
 * 新的公开路径要登记进 apps/web/src/server/static-files.ts 的 STATIC_FILES，没登记时 `pnpm build` 会停下。
 * 生成脚本放在 apps/web/scripts/ 里：仓库根目录的 scripts/ 大多不进自托管镜像，改动也不会让构建缓存失效。
 *
 * 本文件归项目所有，template-sync 不覆盖。
 */
export function projectVitePlugins(_target: PluginTarget): PluginOption[] {
  return [
    // public/ 下的站点地图、robots、llms.txt、llms-full.txt 与 IndexNow 密钥文件
    crawlerFiles(),
    mediabunnyNoNode(),
  ]
}

/**
 * Mediabunny 的 `./node.js` 只为 Node 读写文件（`node:fs/promises`），浏览器里用不到。按包的 browser 字段，
 * Vite 会把它换成 CommonJS 空模块，从而在客户端多出一个没有 sourcemap 的打包器运行时分块
 * （客户端包检查会拒绝）。这里换成同样导出 `fs`（为空）的 ESM 空模块，Mediabunny 见到 fs 为空就不走文件路径。
 */
function mediabunnyNoNode(): Plugin {
  const id = '\0mediabunny-no-node'
  return {
    name: 'mediabunny-no-node',
    enforce: 'pre',
    resolveId(source, importer) {
      if (source === './node.js' && importer && /[\\/]mediabunny[\\/]dist[\\/]/.test(importer))
        return id
      return null
    },
    load(source) {
      return source === id ? 'export const fs = undefined\n' : null
    },
  }
}
