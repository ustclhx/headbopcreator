import { definePlugin } from '@headbopcreator/config'
import { adminMcpConfigSchema } from './src/config.ts'

export default definePlugin({
  id: 'admin-mcp',
  targets: ['cloudflare', 'node'],
  routes: { dir: 'routes', mount: '' },
  entries: { web: 'src/web/web.ts' },
  adminMessages: 'messages-admin',
  config: adminMcpConfigSchema,
})
