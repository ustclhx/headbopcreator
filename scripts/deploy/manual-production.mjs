#!/usr/bin/env node
// 本机手动发布生产，与「Deploy production」工作流用同一套脚本、同一个顺序（manual-production.test.mjs 核对两边一致）：
// 核对域名、已应用的迁移、资源、域名归属与运行位置 → 构建并核对产物版本 → 迁移 → jobs → 计数程序、主程序、前置
// → 核对线上版本 → 站点隔离 → 冒烟 → 定价页价格。任一步失败立即退出，不再往下写。
// 用法（仓库根）：CLOUDFLARE_API_TOKEN、CLOUDFLARE_ACCOUNT_ID、MIGRATION_DATABASE_URL 由调用方从钥匙串导出，脚本不打印。
//   node scripts/deploy/manual-production.mjs                  发布当前提交
//   node scripts/deploy/manual-production.mjs --commit <提交>   发布或退回到指定提交（在临时工作树里构建，结束后删除）
// 退回到还没有前置的旧提交也用第二种：发布工具取自当前检出，由旧程序带着域名发布（docs/runbooks/production-neon.md）。
import { execFileSync, spawnSync } from 'node:child_process'
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { isMain } from '../lib/is-main.mjs'
import { parseJsonc } from '../production/check-wrangler-envs.mjs'
import { createCloudflareApi } from './cloudflare-api.mjs'
import { configuredRegion } from './placement.mjs'
import { FRONT_COMMIT_HEADER } from './release-target.mjs'

export const PRODUCTION_URL = 'https://headbopcreator.com'
export const SMOKE_PATHS = [
  '/',
  '/presets',
  '/examples',
  '/ai-headbop-video',
  '/photo-headbop-maker',
  '/headbop-gif-maker',
  '/bpm-to-loop-calculator',
  '/how-to-make-headbop-animation',
  '/vector-headbop-guide',
  '/gif-export-tips',
  '/about',
  '/privacy',
  '/terms',
  '/contact',
  '/pricing',
  '/robots.txt',
  '/llms.txt',
  '/llms-full.txt',
  '/sitemap.xml',
]
// 预渲染只用不可达的本地占位连接，绝不指向真实数据库（两个名字都要设）
const PLACEHOLDER_DB = 'postgres://app:app@127.0.0.1:1/unused'
const FRONT_CONFIG = 'apps/web/wrangler.front.jsonc'

export class ReleaseError extends Error {}

/** 目录里任一文件含该文本 */
function dirContains(dir, text) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) {
      if (dirContains(path, text)) return true
    } else if (/\.(m?js|json)$/.test(name) && readFileSync(path, 'utf8').includes(text)) return true
  }
  return false
}

export const defaultIo = {
  /** 子进程继承输出；非零退出码即抛错 */
  run(command, args, options = {}) {
    const result = spawnSync(command, args, {
      stdio: 'inherit',
      cwd: options.cwd,
      env: { ...process.env, ...options.env },
    })
    if (result.status !== 0)
      throw new ReleaseError(`${command} ${args.slice(0, 3).join(' ')} … exited ${result.status}`)
  },
  git: (args, cwd) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim(),
  exists: existsSync,
  read: (path) => readFileSync(path, 'utf8'),
  remove: (path) => rmSync(path, { recursive: true, force: true }),
  temp: (name) => realpathSync(mkdtempSync(join(tmpdir(), name))),
  dirContains,
  fetch: (url, options) =>
    fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(20_000), ...options }),
  /** 某个 Worker 上的密钥名称；Worker 不存在时为 null */
  secretNames: (env, name) =>
    createCloudflareApi({
      token: env.CLOUDFLARE_API_TOKEN,
      accountId: env.CLOUDFLARE_ACCOUNT_ID,
      fetch,
    }).workerSecretNames(name),
  log: (line) => console.log(line),
}

/**
 * deploy-web.mjs check 没有覆盖的两件事，都要在改动线上之前停下：
 * 前置登记的密钥没有录入时，前置部署会失败，而那时 jobs 与计数程序已经发布；
 * 首次切换要先不设运行位置，核对正常后再单独发布一次打开，出问题时才分得清是哪一步引起的。
 */
async function checkFront({ target, env, io }) {
  const front = parseJsonc(io.read(join(target, FRONT_CONFIG))).env.production
  const required = front.secrets?.required ?? []
  const existing = required.length ? await io.secretNames(env, front.name) : []
  const missing = required.filter((name) => !existing?.includes(name))
  if (missing.length)
    throw new ReleaseError(
      `前置 ${front.name} 上缺少密钥 ${missing.join('、')}，线上没有改动。在 apps/web 目录运行 ` +
        'pnpm exec wrangler secret put <名称> --config wrangler.front.jsonc --env production 录入后重跑',
    )
  const { placement } = parseJsonc(io.read(join(target, 'apps/web/wrangler.jsonc'))).env.production
  if (configuredRegion(placement) === 'off') return
  const live = await io
    .fetch(`${PRODUCTION_URL}/api/health`, { redirect: 'manual' })
    .catch(() => null)
  if (!live?.headers.get(FRONT_COMMIT_HEADER))
    throw new ReleaseError(
      '线上还没有切到前置（或读不到健康接口），而这个提交已经设了运行位置，线上没有改动。' +
        '先把生产的 placement 写成 { "mode": "off" } 发布一次，核对正常后再单独发布打开它的提交',
    )
}

/** `root` 是发布工具所在的检出，`commit` 不填时发布它的当前提交。 */
export async function releaseProduction({ root, env, commit, io = defaultIo }) {
  for (const name of ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID', 'MIGRATION_DATABASE_URL'])
    if (!env[name]) throw new ReleaseError(`${name} is not set`)
  if (io.git(['status', '--porcelain'], root) !== '')
    throw new ReleaseError('Working tree has uncommitted changes; commit before releasing')
  if (!commit) return publish({ root, target: root, env, io })

  const sha = io.git(['rev-parse', '--verify', '--end-of-options', `${commit}^{commit}`], root)
  const parent = io.temp('headbopcreator-target-')
  const target = join(parent, 'checkout')
  io.git(['worktree', 'add', '--detach', target, sha], root)
  try {
    io.run('pnpm', ['install', '--frozen-lockfile'], { cwd: target })
    return await publish({ root, target, env, io })
  } finally {
    io.git(['worktree', 'remove', '--force', target], root)
    io.remove(parent)
  }
}

async function publish({ root, target, env, io }) {
  const sha = io.git(['rev-parse', 'HEAD'], target)
  const web = join(target, 'apps/web')
  const jobs = join(target, 'apps/jobs')
  /** 发布工具取自当前检出，工作目录是要发布的检出 */
  const tool = (path, args = [], extra = {}) =>
    io.run('node', [join(root, 'scripts', path), ...args], { cwd: target, env: extra })
  const deployWeb = (command, args = []) =>
    tool('deploy/deploy-web.mjs', [
      command,
      '--env',
      'production',
      '--url',
      PRODUCTION_URL,
      ...args,
      '--root',
      target,
    ])

  io.log(`Releasing ${sha}`)
  tool('production/check-production-domain.mjs', ['--root', target], { PRODUCTION_URL })
  tool('production/check-rollback.mjs')
  tool('deploy/resources.mjs', ['--env', 'production', '--root', target])
  deployWeb('check')
  const front = io.exists(join(target, FRONT_CONFIG))
  if (front) await checkFront({ target, env, io })

  // 旧产物先删掉：构建失败时不会留下可被部署的上一版
  io.remove(join(jobs, 'dist'))
  io.remove(join(web, 'dist'))
  io.run('node', ['scripts/plugins/generate.mjs'], { cwd: target })
  io.run(
    'pnpm',
    [
      '--filter',
      '@headbopcreator/jobs',
      'exec',
      'wrangler',
      'deploy',
      '--config',
      'wrangler.deploy.json',
      '--env',
      'production',
      '--dry-run',
      '--no-x-provision',
      '--outdir',
      'dist',
      '--var',
      `APP_VERSION:${sha}`,
    ],
    { cwd: target, env: { APP_VERSION: sha } },
  )
  io.run('pnpm', ['--filter', '@headbopcreator/web', 'build'], {
    cwd: target,
    env: {
      CLOUDFLARE_ENV: 'production',
      WRANGLER_DEPLOY_CONFIG: 'wrangler.deploy.json',
      APP_VERSION: sha,
      CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE: PLACEHOLDER_DB,
      CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE_CACHED: PLACEHOLDER_DB,
    },
  })

  // 产物核对：各程序的包都在，主程序与前置里写的就是这次提交；名称、路由与绑定由 deploy-web.mjs 再核对
  if (!io.exists(join(jobs, 'dist/index.js'))) throw new ReleaseError('jobs build output missing')
  for (const [part, versioned] of [
    ['server', true],
    ...(front
      ? [
          ['front', true],
          ['limiter', false],
        ]
      : []),
  ]) {
    const dist = join(web, 'dist', part)
    if (!io.exists(join(dist, 'wrangler.json')))
      throw new ReleaseError(`web build output missing: dist/${part}`)
    if (versioned && !io.dirContains(dist, sha))
      throw new ReleaseError(`dist/${part} is not version ${sha}`)
  }

  tool('production/migrate.mjs')
  // Wrangler 会追加输出，每次发布单独建目录，避免读到上次部署的记录。
  const output = io.temp('headbopcreator-release-')
  const record = (part) => join(output, `wrangler-${part}.ndjson`)
  try {
    io.run(
      'pnpm',
      [
        '--filter',
        '@headbopcreator/jobs',
        'exec',
        'wrangler',
        'deploy',
        'dist/index.js',
        '--config',
        'wrangler.deploy.json',
        '--env',
        'production',
        '--no-bundle',
        '--no-x-provision',
        '--var',
        `APP_VERSION:${sha}`,
        '--message',
        sha,
      ],
      { cwd: target, env: { WRANGLER_OUTPUT_FILE_PATH: record('jobs') } },
    )
    // 计数程序最先；主程序与前置的先后按域名现在归谁决定，每步确认健康后才走下一步
    deployWeb('deploy', ['--sha', sha, '--output-dir', output])
    tool('deploy/verify-activation.mjs', [
      ...['jobs', 'web', 'front', 'limiter'].flatMap((part) => [`--${part}`, record(part)]),
      '--health',
      `${PRODUCTION_URL}/api/health`,
      '--sha',
      sha,
      '--web-config',
      join(web, 'dist/server/wrangler.json'),
      '--root',
      target,
    ])
  } finally {
    io.remove(output)
  }
  // 站点隔离与定价页核对的是目标提交自己的配置与页面，脚本也取自目标提交；没有定价页检查的旧提交跳过
  io.run('node', ['scripts/deploy/check-site-isolation.mjs', 'production', PRODUCTION_URL], {
    cwd: target,
  })
  for (const path of SMOKE_PATHS) {
    const response = await io.fetch(`${PRODUCTION_URL}${path}`)
    if (response.status !== 200) throw new ReleaseError(`${path} returned ${response.status}`)
  }
  if (io.exists(join(target, 'scripts/deploy/check-pricing-html.mjs')))
    io.run('node', ['scripts/deploy/check-pricing-html.mjs', PRODUCTION_URL, sha], { cwd: target })
  io.log(`Released ${sha}`)
  return sha
}

if (isMain(import.meta.url)) {
  const root = fileURLToPath(new URL('../../', import.meta.url))
  let options
  try {
    options = parseArgs({ options: { commit: { type: 'string' } } }).values
  } catch {
    console.error('用法：node scripts/deploy/manual-production.mjs [--commit <提交>]')
    process.exit(2)
  }
  releaseProduction({ root, env: process.env, commit: options.commit }).catch((error) => {
    console.error(error instanceof ReleaseError ? error.message : error)
    process.exit(1)
  })
}
