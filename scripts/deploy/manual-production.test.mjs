import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { dirname } from 'node:path'
import { test } from 'node:test'
import {
  PRODUCTION_URL,
  ReleaseError,
  releaseProduction,
  SMOKE_PATHS,
} from './manual-production.mjs'

const SHA = 'a'.repeat(40)
const ENV = { CLOUDFLARE_API_TOKEN: 't', CLOUDFLARE_ACCOUNT_ID: 'a', MIGRATION_DATABASE_URL: 'm' }

/** 记录每条命令；fail(command, args) 为真时那一步失败 */
function fakeIo({ fail = () => false, dirty = '', builtVersion = SHA, health = SHA } = {}) {
  const calls = []
  const outputs = []
  const io = {
    run(command, args, options) {
      if (args.includes('deploy') && !args.includes('--dry-run'))
        outputs.push(options.env.WRANGLER_OUTPUT_FILE_PATH)
      calls.push([command, ...args].join(' '))
      if (fail(command, args)) throw new ReleaseError(`${command} failed`)
    },
    git: (args) => (args[0] === 'status' ? dirty : SHA),
    exists: () => true,
    remove: (path) => calls.push(`rm ${path}`),
    dirContains: (_dir, text) => text === JSON.stringify(builtVersion),
    fetch: async (url) => {
      calls.push(url)
      return url.endsWith('/api/health')
        ? new Response(JSON.stringify({ status: 'ok', version: health }))
        : new Response('ok')
    },
    sleep: async () => {},
    log: () => {},
  }
  return { io, calls, outputs }
}
// 真正上线的部署：wrangler deploy 且不是 --dry-run
const deploys = (calls) =>
  calls.filter((c) => c.includes('wrangler deploy') && !c.includes('--dry-run'))
const release = (io) => releaseProduction({ root: '/repo', env: ENV, io })

test('构建全部通过时依次迁移、部署 jobs 与 web，并核对线上版本和页面', async () => {
  const { io, calls, outputs } = fakeIo()
  assert.equal(await release(io), SHA)
  const [jobs, web] = outputs
  assert.ok(jobs && web && jobs !== web)
  const verify = `node scripts/deploy/verify-activation.mjs --jobs ${jobs} --web ${web} --health ${PRODUCTION_URL}/api/health`
  const index = calls.indexOf(verify)
  assert.ok(index > 0)
  assert.equal(calls[index - 1], `${PRODUCTION_URL}/api/health`)
  assert.equal(calls[index + 1], `${PRODUCTION_URL}/`)
  assert.ok(!existsSync(dirname(jobs)))
  assert.equal(deploys(calls).length, 2)
  const order = [
    'generate.mjs',
    '--dry-run',
    'web build',
    'migrate.mjs',
    'dist/index.js',
    'dist/server/wrangler.json',
  ]
  const positions = order.map((part) => calls.findIndex((c) => c.includes(part)))
  assert.deepEqual(
    [...positions].sort((a, b) => a - b),
    positions,
  )
  assert.ok(
    calls.indexOf('rm /repo/apps/web/dist') < calls.findIndex((c) => c.includes('web build')),
  )
  assert.ok(SMOKE_PATHS.includes('/pricing'))
})

test('web 构建失败时退出，不迁移、不调用 wrangler deploy', async () => {
  const { io, calls } = fakeIo({ fail: (_c, args) => args.includes('build') })
  await assert.rejects(release(io), ReleaseError)
  assert.deepEqual(deploys(calls), [])
  assert.ok(!calls.some((c) => c.includes('migrate.mjs')))
})

test('jobs 构建失败时也不部署', async () => {
  const { io, calls } = fakeIo({ fail: (_c, args) => args.includes('--dry-run') })
  await assert.rejects(release(io), ReleaseError)
  assert.deepEqual(deploys(calls), [])
})

test('产物版本不是当前提交时不部署', async () => {
  const { io, calls } = fakeIo({ builtVersion: 'b'.repeat(40) })
  await assert.rejects(release(io), /not version/)
  assert.deepEqual(deploys(calls), [])
})

test('有未提交改动或缺凭据时一步都不做', async () => {
  const dirty = fakeIo({ dirty: ' M README.md' })
  await assert.rejects(release(dirty.io), /uncommitted/)
  assert.deepEqual(dirty.calls, [])
  const { io, calls } = fakeIo()
  await assert.rejects(
    releaseProduction({ root: '/repo', env: { ...ENV, MIGRATION_DATABASE_URL: '' }, io }),
    /MIGRATION_DATABASE_URL/,
  )
  assert.deepEqual(calls, [])
})

test('部署后健康检查报的不是这次提交时失败', async () => {
  const { io } = fakeIo({ health: 'c'.repeat(40) })
  await assert.rejects(release(io), /did not report/)
})

test('线上版本核对失败时停止，不做页面冒烟，清除部署记录', async () => {
  const { io, calls, outputs } = fakeIo({
    fail: (_command, args) => args.includes('scripts/deploy/verify-activation.mjs'),
  })
  await assert.rejects(release(io), ReleaseError)
  assert.ok(!calls.includes(`${PRODUCTION_URL}/`))
  assert.ok(!existsSync(dirname(outputs[0])))
})
