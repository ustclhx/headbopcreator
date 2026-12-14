import { isMain } from '../lib/is-main.mjs'
import { checkCi, ciRunsViaGh, isOnMainViaGit, policyEnv } from './release-policy.mjs'

/**
 * 生产发布前置校验：被发布的提交必须在 main 历史上，且该完整 SHA 有成功的 main push CI 运行；
 * 之后由 production environment 审批。headbopcreator 是纯静态站，没有 staging，不查 staging 发布记录。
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
  process.exitCode = await checkRelease(process.argv[2], {
    isOnMain: isOnMainViaGit,
    ciRuns: ciRunsViaGh,
    ...policyEnv(),
  })
}
