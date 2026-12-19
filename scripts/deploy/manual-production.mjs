#!/usr/bin/env node
// 本机手动发布生产（与「Deploy production」工作流同序）：检查 → 构建 → 核对产物版本 → 迁移 → 部署 jobs、web → 核对线上。
// 任一步失败立即退出，构建或产物核对失败时绝不部署（2026-12-14 构建失败仍部署旧产物，动态页 500 约 20 分钟）。
// 用法（仓库根）：CLOUDFLARE_API_TOKEN、CLOUDFLARE_ACCOUNT_ID、MIGRATION_DATABASE_URL 由调用方从钥匙串导出，脚本不打印。
//   node scripts/deploy/manual-production.mjs
import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isMain } from '../lib/is-main.mjs'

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
  git: (args) => execFileSync('git', args, { encoding: 'utf8' }).trim(),
  exists: existsSync,
  remove: (path) => rmSync(path, { recursive: true, force: true }),
  dirContains,
  fetch: (url) => fetch(url, { cache: 'no-store' }),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  log: (line) => console.log(line),
}

export async function releaseProduction({ root, env, io = defaultIo }) {
  for (const name of ['CLOUDFLARE_API_TOKEN', 'CLOUDFLARE_ACCOUNT_ID', 'MIGRATION_DATABASE_URL'])
    if (!env[name]) throw new ReleaseError(`${name} is not set`)
  if (io.git(['status', '--porcelain']) !== '')
    throw new ReleaseError('Working tree has uncommitted changes; commit before releasing')
  const sha = io.git(['rev-parse', 'HEAD'])
  const web = join(root, 'apps/web')
  const jobs = join(root, 'apps/jobs')
  const buildEnv = {
    CLOUDFLARE_ENV: 'production',
    WRANGLER_DEPLOY_CONFIG: 'wrangler.deploy.json',
    APP_VERSION: sha,
    CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE: PLACEHOLDER_DB,
    CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE_CACHED: PLACEHOLDER_DB,
  }

  io.log(`Releasing ${sha}`)
  io.run('node', ['scripts/deploy/resources.mjs', '--env', 'production', '--root', root], {
    cwd: root,
  })
  // 旧产物先删掉：构建失败时不会留下可被部署的上一版
  io.remove(join(jobs, 'dist'))
  io.remove(join(web, 'dist'))
  io.run('node', ['scripts/plugins/generate.mjs'], { cwd: root })
  io.run(
    'pnpm',
    [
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
    { cwd: jobs, env: { APP_VERSION: sha } },
  )
  io.run('pnpm', ['--filter', '@headbopcreator/web', 'build'], { cwd: root, env: buildEnv })

  // 产物核对：jobs 包存在；web 部署配置存在且服务端代码里写的就是这次提交
  if (!io.exists(join(jobs, 'dist/index.js'))) throw new ReleaseError('jobs build output missing')
  if (!io.exists(join(web, 'dist/server/wrangler.json')))
    throw new ReleaseError('web build output missing')
  if (!io.dirContains(join(web, 'dist/server'), JSON.stringify(sha)))
    throw new ReleaseError(`web build output is not version ${sha}`)

  io.run('node', ['scripts/production/migrate.mjs'], {
    cwd: root,
    env: { MIGRATION_DATABASE_URL: env.MIGRATION_DATABASE_URL },
  })
  // Wrangler 会追加输出，每次发布单独建目录，避免读到上次部署的记录。
  const output = mkdtempSync(join(tmpdir(), 'headbopcreator-release-'))
  const jobsOutput = join(output, 'wrangler-jobs.ndjson')
  const webOutput = join(output, 'wrangler-web.ndjson')
  try {
    io.run(
      'pnpm',
      [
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
      { cwd: jobs, env: { WRANGLER_OUTPUT_FILE_PATH: jobsOutput } },
    )
    io.run(
      'pnpm',
      [
        'exec',
        'wrangler',
        'deploy',
        '--config',
        'dist/server/wrangler.json',
        '--no-bundle',
        '--no-x-provision',
        '--message',
        sha,
      ],
      { cwd: web, env: { WRANGLER_OUTPUT_FILE_PATH: webOutput } },
    )

    // 先确认提交，再比对两次上传的版本与实际部署。
    let healthy = false
    for (let attempt = 0; attempt < 12 && !healthy; attempt++) {
      if (attempt) await io.sleep(5000)
      const response = await io.fetch(`${PRODUCTION_URL}/api/health`).catch(() => null)
      const body = response?.ok ? await response.json().catch(() => null) : null
      healthy = body?.status === 'ok' && body.version === sha
    }
    if (!healthy) throw new ReleaseError(`/api/health did not report ${sha} as ok`)
    io.run(
      'node',
      [
        'scripts/deploy/verify-activation.mjs',
        '--jobs',
        jobsOutput,
        '--web',
        webOutput,
        '--health',
        `${PRODUCTION_URL}/api/health`,
      ],
      { cwd: root },
    )
  } finally {
    rmSync(output, { recursive: true, force: true })
  }
  for (const path of SMOKE_PATHS) {
    const response = await io.fetch(`${PRODUCTION_URL}${path}`)
    if (response.status !== 200) throw new ReleaseError(`${path} returned ${response.status}`)
  }
  io.log(`Released ${sha}`)
  return sha
}

if (isMain(import.meta.url)) {
  const root = fileURLToPath(new URL('../../', import.meta.url))
  releaseProduction({ root, env: process.env }).catch((error) => {
    console.error(error instanceof ReleaseError ? error.message : error)
    process.exit(1)
  })
}
