// headbopcreator 是纯静态站：生产不建数据库、KV、R2 与队列。构建期预渲染需要这些绑定的本地模拟，
// 所以 wrangler.jsonc 保留占位配置，部署前从构建产物 dist/server/wrangler.json 中去掉，
// 线上环境校验因此不通过，静态页照常返回，其余地址由 server/project-gate.ts 返回静态 404。
import { readFileSync, writeFileSync } from 'node:fs'

const file = new URL('../dist/server/wrangler.json', import.meta.url)
const config = JSON.parse(readFileSync(file, 'utf8'))
for (const key of ['r2_buckets', 'kv_namespaces', 'hyperdrive', 'queues', 'workflows', 'services'])
  delete config[key]
writeFileSync(file, JSON.stringify(config))
console.log(`stripped bindings from ${config.name}`)
