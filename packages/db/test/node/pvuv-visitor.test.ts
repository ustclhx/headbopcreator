import { newId } from '@headbopcreator/shared'
import { eq, inArray } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  createDb,
  organization,
  payment,
  plan,
  planPrice,
  purchase,
  pvuvCountedUser,
  pvuvPaymentOf,
  pvuvVisitor,
  pvuvVisitorOf,
  rememberPvuvVisitor,
  user,
} from '../../src/index.ts'
import { env } from './env.ts'

// pvuv 服务端事件的访客关联与付款查询（packages/db/src/pvuv-visitor.ts）
const db = createDb(env.HYPERDRIVE)
const buyer = newId()
const tester = newId()
const users = [buyer, tester]
const planId = newId()
const priceId = newId()
const purchaseId = newId()
const paidId = `pi_${newId()}`
const refundedId = `pi_${newId()}`
const paymentId = newId()

beforeAll(async () => {
  await db.insert(user).values([
    { id: buyer, name: 'B', email: `${buyer}@pvuv.invalid` },
    { id: tester, name: 'T', email: `${tester}@pvuv.invalid`, testAccount: true },
  ])
  await db
    .insert(organization)
    .values({ id: buyer, name: 'B', slug: `pvuv-${buyer.slice(-8)}`, isPersonal: true })
  await db.insert(plan).values({
    id: planId,
    key: `pvuv-${planId.slice(-8)}`,
    name: 'Pack',
    type: 'credit_pack',
    credits: 100,
    features: {
      models: [],
      maxConcurrentTasks: 1,
      maxSeats: 1,
      storageGb: 1,
      publicApi: false,
      priorityQueue: false,
      watermark: false,
    },
  })
  await db.insert(planPrice).values({
    id: priceId,
    planId,
    provider: 'stripe',
    providerPriceId: priceId,
    amount: 900,
    currency: 'usd',
  })
  await db.insert(purchase).values({
    id: purchaseId,
    workspaceId: buyer,
    userId: buyer,
    planId,
    planPriceId: priceId,
    provider: 'stripe',
    providerOrderId: purchaseId,
    status: 'paid',
    amount: 900,
    currency: 'usd',
  })
  const sql = db.$client
  await sql`insert into payment (id, workspace_id, provider, provider_payment_id, purchase_id, plan_price_id, kind, amount, currency, status, paid_at) values
    (${paymentId}, ${buyer}, 'stripe', ${paidId}, ${purchaseId}, ${priceId}, 'one_time', 900, 'usd', 'succeeded', now()),
    (${newId()}, ${buyer}, 'stripe', ${refundedId}, ${purchaseId}, ${priceId}, 'one_time', 900, 'usd', 'refunded', now())`
})

afterAll(async () => {
  const migrator = createDb(env.HYPERDRIVE_MIGRATOR)
  await migrator.delete(payment).where(eq(payment.workspaceId, buyer))
  await migrator.delete(purchase).where(eq(purchase.id, purchaseId))
  await migrator.delete(planPrice).where(eq(planPrice.id, priceId))
  await migrator.delete(plan).where(eq(plan.id, planId))
  await migrator.delete(organization).where(eq(organization.id, buyer))
  await migrator.delete(user).where(inArray(user.id, users))
})

const V1 = '2a9d93d6-29ac-4987-867d-876a44fe433f'
const V2 = '6f1c2b3a-4d5e-4f60-8a7b-9c0d1e2f3a4b'

describe('rememberPvuvVisitor / pvuvVisitorOf', () => {
  it('记下结账的 site 与访客，再次结账覆盖；付款回调读到最近一次', async () => {
    expect(await pvuvVisitorOf(db, buyer)).toBeNull()
    await rememberPvuvVisitor(db, buyer, 'site_a', V1)
    expect(await pvuvVisitorOf(db, buyer)).toEqual({ site: 'site_a', visitorId: V1 })
    await rememberPvuvVisitor(db, buyer, 'site_b', V2)
    expect(await pvuvVisitorOf(db, buyer)).toEqual({ site: 'site_b', visitorId: V2 })
    expect(await db.select().from(pvuvVisitor).where(eq(pvuvVisitor.userId, buyer))).toHaveLength(1)
  })

  it('测试账号不计入；封禁（含已注销）账号不写入；不存在的用户不写入', async () => {
    await rememberPvuvVisitor(db, tester, 'site_a', V1)
    expect(await pvuvVisitorOf(db, tester)).toBeNull()
    expect(await pvuvCountedUser(db, tester)).toBe(false)
    const banned = newId()
    users.push(banned)
    await db
      .insert(user)
      .values({ id: banned, name: 'X', email: `${banned}@pvuv.invalid`, banned: true })
    await rememberPvuvVisitor(db, banned, 'site_a', V1)
    expect(await db.select().from(pvuvVisitor).where(eq(pvuvVisitor.userId, banned))).toEqual([])
    expect(await pvuvCountedUser(db, banned)).toBe(false)
    await rememberPvuvVisitor(db, newId(), 'site_a', V1)
    expect(await pvuvCountedUser(db, buyer)).toBe(true)
  })
})

describe('pvuvPaymentOf', () => {
  it('成功付款返回最小单位金额、币种、套餐与下单人', async () => {
    expect(await pvuvPaymentOf(db, 'stripe', paidId)).toEqual({
      id: paymentId,
      amount: 900,
      currency: 'usd',
      plan: `pvuv-${planId.slice(-8)}`,
      userId: buyer,
    })
  })

  it('退款或查不到返回 null', async () => {
    expect(await pvuvPaymentOf(db, 'stripe', refundedId)).toBeNull()
    expect(await pvuvPaymentOf(db, 'stripe', 'pi_missing')).toBeNull()
  })
})
