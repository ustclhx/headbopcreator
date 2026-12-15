import { newId } from '@headbopcreator/shared'
import { inArray } from 'drizzle-orm'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { createDb, pvuvCountedUser, user } from '../../src/index.ts'
import { env } from './env.ts'

// pvuv 统计资格（packages/db/src/metrics.ts）：服务端事件与公开页排除标记共用
const db = createDb(env.HYPERDRIVE)
const member = newId()
const tester = newId()
const admin = newId()
const banned = newId()
const users = [member, tester, admin, banned]

beforeAll(async () => {
  await db.insert(user).values([
    { id: member, name: 'M', email: `${member}@pvuv.invalid` },
    { id: tester, name: 'T', email: `${tester}@pvuv.invalid`, testAccount: true },
    { id: admin, name: 'A', email: `${admin}@pvuv.invalid`, role: 'user, admin' },
    { id: banned, name: 'B', email: `${banned}@pvuv.invalid`, banned: true },
  ])
})

afterAll(async () => {
  await createDb(env.HYPERDRIVE_MIGRATOR).delete(user).where(inArray(user.id, users))
})

it('普通账号计入；测试账号、管理员、封禁（含已注销）与不存在的账号都不计', async () => {
  expect(await pvuvCountedUser(db, member)).toBe(true)
  for (const id of [tester, admin, banned, newId()])
    expect(await pvuvCountedUser(db, id)).toBe(false)
})
