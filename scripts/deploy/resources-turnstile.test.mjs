import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { DEPLOY_CONFIG, run, turnstileSiteKeyProblem } from './resources.mjs'
import { wranglerText } from './test-fixtures.mjs'

/** 临时仓库根：本仓库的 wrangler 配置，web production 的站点 key 换成给定值，模板配置只写人机验证开关。 */
function fixtureRoot({ turnstile, productionKey }) {
  const root = mkdtempSync(join(tmpdir(), 'resources-turnstile-'))
  const web = wranglerText('web').replace(
    /("production"\s*:\s*\{[\s\S]*?"TURNSTILE_SITE_KEY"\s*:\s*")[^"]*"/,
    (_match, before) => `${before}${productionKey}"`,
  )
  for (const [app, text] of [
    ['web', web],
    ['jobs', wranglerText('jobs')],
  ]) {
    mkdirSync(join(root, 'apps', app), { recursive: true })
    writeFileSync(join(root, 'apps', app, 'wrangler.jsonc'), text)
  }
  writeFileSync(
    join(root, 'template.config.ts'),
    `export default { auth: { turnstile: ${turnstile} } }\n`,
  )
  return root
}

async function release(root) {
  const errors = []
  const code = await run({
    root,
    argv: ['--env', 'production'],
    env: {},
    fetch: () => assert.fail('人机验证缺 key 时不应调用 Cloudflare API'),
    log: () => {},
    error: (line) => errors.push(line),
  })
  return { code, errors }
}

const siteKeyError = (errors) => errors.some((line) => line.includes('TURNSTILE_SITE_KEY'))

test('开着人机验证、生产站点 key 为空：退出非零，不写出部署配置', async () => {
  const root = fixtureRoot({ turnstile: true, productionKey: '' })
  try {
    const { code, errors } = await release(root)
    assert.equal(code, 1)
    assert.ok(siteKeyError(errors), errors.join('\n'))
    for (const app of ['web', 'jobs'])
      assert.equal(existsSync(join(root, 'apps', app, DEPLOY_CONFIG)), false)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('开着人机验证、生产站点 key 有值：通过这项检查，继续解析资源', async () => {
  const root = fixtureRoot({ turnstile: true, productionKey: '0x4AAAAAAAfixturesitekey' })
  try {
    const { errors } = await release(root)
    assert.equal(siteKeyError(errors), false, errors.join('\n'))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('关着人机验证：生产站点 key 可以为空或缺少', () => {
  const configs = { web: { env: { production: { vars: { TURNSTILE_SITE_KEY: '' } } } } }
  assert.equal(turnstileSiteKeyProblem({ auth: { turnstile: false } }, configs, 'production'), null)
  assert.equal(
    turnstileSiteKeyProblem({ auth: { turnstile: false } }, { web: {} }, 'production'),
    null,
  )
})

test('开着人机验证：缺少或只有空白也算缺项', () => {
  const on = { auth: { turnstile: true } }
  assert.match(turnstileSiteKeyProblem(on, { web: {} }, 'production'), /缺少/)
  const blank = { web: { env: { production: { vars: { TURNSTILE_SITE_KEY: '  ' } } } } }
  assert.match(turnstileSiteKeyProblem(on, blank, 'production'), /为空/)
})
