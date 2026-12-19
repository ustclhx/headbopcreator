import { isMain } from '../lib/is-main.mjs'
import { checkCi, ciRunsViaGh, isOnMainViaGit, policyEnv } from './release-policy.mjs'
import { stagingPresence } from './staging-presence.mjs'

/**
 * 生产发布前置校验：被发布的提交必须在 main 历史上，且该完整 SHA 有成功的 main push CI 运行；
 * 之后由 production environment 审批。本站预发仅保留手动入口，不要求预发发布记录。
 * CI 仅允许共享策略声明的绕过。只输出结论，不输出 API 响应正文。
 */
export async function checkRelease(sha, { isOnMain, write = console.error, ...policy }) {
  if (!/^[0-9a-f]{40}$/.test(sha ?? '')) {
    write('release check: expected a full 40-character commit SHA')
    return 1
  }
  if (!(await isOnMain(sha))) {
    write(`release check: ${sha} is not on main`)
    return 1
  }
  write(`release check: ${sha} is on main`)
  return checkCi(sha, { ...policy, write })
}

if (isMain(import.meta.url)) {
  // 门禁从 main 的检出运行，以 main 上的预发配置为准；配置不完整时抛错，发布停下
  stagingPresence()
  process.exitCode = await checkRelease(process.argv[2], {
    isOnMain: isOnMainViaGit,
    ciRuns: ciRunsViaGh,
    ...policyEnv(),
  })
}
