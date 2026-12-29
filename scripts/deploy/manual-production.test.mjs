import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  defaultIo,
  PRODUCTION_URL,
  ReleaseError,
  releaseProduction,
  SMOKE_PATHS,
} from './manual-production.mjs'

const SHA = 'a'.repeat(40)
const OLD = 'b'.repeat(40)
const ENV = { CLOUDFLARE_API_TOKEN: 't', CLOUDFLARE_ACCOUNT_ID: 'a', MIGRATION_DATABASE_URL: 'm' }
const ROOT = fileURLToPath(new URL('../../', import.meta.url))

/**
 * 记录每一步；fail 是某一步命令里的文字，执行到它就失败。
 * legacy：目标提交没有前置；region：目标提交设了运行位置；liveFront：线上已经由前置服务；secrets：前置上已有的密钥名称。
 */
function fakeIo({
  fail,
  dirty = '',
  built = true,
  legacy = false,
  region,
  liveFront = false,
  secrets = ['PVUV_INGEST_TOKEN'],
  broken,
} = {}) {
  const calls = []
  const runs = []
  let target = '/repo'
  const io = {
    run(command, args, options) {
      const call = [command, ...args].join(' ')
      calls.push(call)
      runs.push({ call, cwd: options.cwd, env: options.env ?? {} })
      if (fail && call.includes(fail)) throw new ReleaseError(`${fail} failed`)
    },
    git(args, cwd) {
      if (args[0] === 'status') return dirty
      if (args[0] === 'worktree') {
        calls.push(`git worktree ${args[1]}`)
        if (args[1] === 'add') target = args[3]
        return ''
      }
      return args.includes('HEAD') && cwd === '/repo' ? SHA : OLD
    },
    exists: (path) => !(legacy && /wrangler\.front|check-pricing-html/.test(path)),
    read: (path) =>
      JSON.stringify({
        env: {
          production: path.includes('front')
            ? { name: 'web-front', secrets: { required: ['PVUV_INGEST_TOKEN'] } }
            : { placement: region ? { region } : { mode: 'off' } },
        },
      }),
    remove: (path) => calls.push(`rm ${path}`),
    temp: (name) => `/tmp/${name}x`,
    dirContains: (_dir, text) => built && [SHA, OLD].includes(text),
    fetch: async (url) => {
      const path = url.slice(PRODUCTION_URL.length)
      if (path !== '/api/health') calls.push(url)
      return new Response('ok', {
        status: path === broken ? 500 : 200,
        headers: liveFront ? { 'x-front-commit': OLD } : {},
      })
    },
    secretNames: async () => secrets,
    log: () => {},
  }
  return { io, calls, runs, target: () => target }
}
const release = (io, options) => releaseProduction({ root: '/repo', env: ENV, io, ...options })
const indexOf = (calls, part) => {
  const index = calls.findIndex((call) => call.includes(part))
  assert.ok(index >= 0, `没有执行 ${part}`)
  return index
}
/** 改动线上的步骤：迁移与真正的部署 */
const writes = (calls) =>
  calls.filter(
    (call) =>
      call.includes('migrate.mjs') ||
      call.includes('deploy-web.mjs deploy') ||
      (call.includes('wrangler deploy') && !call.includes('--dry-run')),
  )

const ORDER = [
  'check-production-domain.mjs',
  'check-rollback.mjs',
  'resources.mjs',
  'deploy-web.mjs check',
  'rm /repo/apps/web/dist',
  '--dry-run',
  'web build',
  'migrate.mjs',
  'dist/index.js',
  'deploy-web.mjs deploy',
  'verify-activation.mjs',
  'check-site-isolation.mjs',
  `${PRODUCTION_URL}/pricing`,
  'check-pricing-html.mjs',
]

test('按顺序核对、构建、迁移、部署、核对线上，每一步只做一次', async () => {
  const { io, calls, runs } = fakeIo()
  assert.equal(await release(io), SHA)
  const positions = ORDER.map((part) => indexOf(calls, part))
  assert.deepEqual(
    [...positions].sort((a, b) => a - b),
    positions,
  )
  assert.equal(writes(calls).length, 3)
  for (const path of SMOKE_PATHS) assert.ok(calls.includes(`${PRODUCTION_URL}${path}`), path)
  // 每个程序各读自己那次部署的记录，核对完删掉
  const verify = calls[indexOf(calls, 'verify-activation.mjs')]
  for (const part of ['jobs', 'web', 'front', 'limiter'])
    assert.match(verify, new RegExp(`--${part} /tmp/headbopcreator-release-x/wrangler-${part}\\.`))
  assert.ok(calls.includes('rm /tmp/headbopcreator-release-x'))
  // 构建连不到真实数据库
  const build = runs.find(({ call }) => call.endsWith('web build'))
  assert.match(build.env.CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE, /127\.0\.0\.1:1/)
})

test('用的脚本和先后与「Deploy production」工作流一致', () => {
  const workflow = readFileSync(join(ROOT, '.github/workflows/deploy-production.yml'), 'utf8')
  const commands = workflow
    .slice(workflow.indexOf('  deploy:\n'))
    .replaceAll(/^\s*#.*$/gm, '')
    .replaceAll('"', '')
  let last = -1
  // 清旧产物与逐页冒烟是本机自己的写法，其余每一步都要能在工作流里按同样的先后找到
  for (const part of ORDER.filter((item) => !/^(rm|https)/.test(item))) {
    const at = commands.indexOf(part, last + 1)
    assert.ok(at > last, `工作流里没有按这个先后出现 ${part}：两边一起改`)
    last = at
  }
})

test('任一步失败就停：迁移前失败时线上没有改动，之后不再往下写', async () => {
  for (const [index, part] of ORDER.entries()) {
    if (/^(rm|https)/.test(part)) continue
    const { io, calls } = fakeIo({ fail: part })
    await assert.rejects(release(io), ReleaseError, part)
    const later = ORDER.slice(index + 1).filter((item) => !item.startsWith('rm'))
    for (const step of later)
      assert.ok(!calls.some((call) => call.includes(step)), `${part} 失败后仍执行了 ${step}`)
    if (index < ORDER.indexOf('migrate.mjs')) assert.deepEqual(writes(calls), [], part)
  }
})

test('产物不是这次提交、有未提交改动或缺凭据时不改动线上', async () => {
  const stale = fakeIo({ built: false })
  await assert.rejects(release(stale.io), /not version/)
  assert.deepEqual(writes(stale.calls), [])
  const dirty = fakeIo({ dirty: ' M README.md' })
  await assert.rejects(release(dirty.io), /uncommitted/)
  assert.deepEqual(dirty.calls, [])
  const { io, calls } = fakeIo()
  await assert.rejects(
    release(io, { env: { ...ENV, MIGRATION_DATABASE_URL: '' } }),
    /MIGRATION_DATABASE_URL/,
  )
  assert.deepEqual(calls, [])
})

test('前置的密钥没有录入（含前置还不存在）时，构建之前就停下', async () => {
  for (const secrets of [[], null]) {
    const { io, calls } = fakeIo({ secrets })
    await assert.rejects(release(io), /PVUV_INGEST_TOKEN.*wrangler\.front\.jsonc/s)
    assert.ok(!calls.some((call) => call.includes('build')))
    assert.deepEqual(writes(calls), [])
  }
})

test('线上还没切到前置时不能带着运行位置发布，切换之后可以', async () => {
  const region = 'aws:us-east-1'
  const first = fakeIo({ region })
  await assert.rejects(release(first.io), /placement/)
  assert.deepEqual(writes(first.calls), [])
  await release(fakeIo({ region, liveFront: true }).io)
})

test('退回没有前置的旧提交：在临时工作树里用当前的发布工具发布，结束后删除', async () => {
  const { io, calls, runs, target } = fakeIo({ legacy: true, secrets: null })
  assert.equal(await release(io, { commit: 'previous' }), OLD)
  assert.notEqual(target(), '/repo')
  assert.ok(indexOf(calls, 'worktree add') < indexOf(calls, 'pnpm install'))
  assert.ok(runs.every(({ cwd }) => cwd === target()))
  // 发布工具取自当前检出，旧提交里没有它们
  const deploy = calls[indexOf(calls, 'deploy-web.mjs deploy')]
  assert.ok(deploy.startsWith('node /repo/scripts/deploy/deploy-web.mjs'))
  assert.ok(deploy.includes(`--sha ${OLD}`) && deploy.endsWith(`--root ${target()}`))
  assert.ok(!calls.some((call) => call.includes('check-pricing-html')))
  assert.equal(calls.at(-2), 'git worktree remove')
})

test('退回途中失败也删除临时工作树', async () => {
  const { io, calls } = fakeIo({ fail: 'web build' })
  await assert.rejects(release(io, { commit: 'previous' }), ReleaseError)
  assert.deepEqual(writes(calls), [])
  assert.ok(calls.includes('git worktree remove'))
})

test('冒烟的页面打不开时失败', async () => {
  const { io } = fakeIo({ broken: '/examples' })
  await assert.rejects(release(io), /\/examples returned 500/)
})

test('真实的 git 工作树：能取出指定提交，删除后仓库里不留登记', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'manual-production-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' })
  git('init', '-q')
  writeFileSync(join(root, 'a.txt'), 'old')
  git('add', '.')
  git('-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-qm', 'old')
  const target = join(root, 'target')
  defaultIo.git(['worktree', 'add', '--detach', target, 'HEAD'], root)
  assert.equal(
    defaultIo.git(['rev-parse', 'HEAD'], target),
    defaultIo.git(['rev-parse', 'HEAD'], root),
  )
  defaultIo.git(['worktree', 'remove', '--force', target], root)
  assert.ok(!existsSync(target))
  assert.equal(git('worktree', 'list').trim().split('\n').length, 1)
})
