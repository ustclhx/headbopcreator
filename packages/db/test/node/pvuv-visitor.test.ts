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
  pvuvPaymentOf,
  pvuvVisitor,
  pvuvVisitorFor,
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
    (${newId()}, ${buyer}, 'stripe', ${paidId}, ${purchaseId}, ${priceId}, 'one_time', 900, 'usd', 'succeeded', now()),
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

describe('pvuvVisitorFor', () => {
  it('记下请求带来的访客，换设备后更新；没有请求时读已记下的', async () => {
    expect(await pvuvVisitorFor(db, buyer)).toBeNull()
    expect(await pvuvVisitorFor(db, buyer, 'v_first0001')).toBe('v_first0001')
    expect(await pvuvVisitorFor(db, buyer)).toBe('v_first0001')
    expect(await pvuvVisitorFor(db, buyer, 'v_second002')).toBe('v_second002')
    expect(await pvuvVisitorFor(db, buyer)).toBe('v_second002')
    const rows = await db.select().from(pvuvVisitor).where(eq(pvuvVisitor.userId, buyer))
    expect(rows).toHaveLength(1)
  })

  it('测试账号与不存在的用户不关联也不写入', async () => {
    expect(await pvuvVisitorFor(db, tester, 'v_tester001')).toBeNull()
    expect(await pvuvVisitorFor(db, newId(), 'v_nobody001')).toBeNull()
    expect(await db.select().from(pvuvVisitor).where(eq(pvuvVisitor.userId, tester))).toEqual([])
  })

  it('用户删除时级联删除', async () => {
    const gone = newId()
    await db.insert(user).values({ id: gone, name: 'G', email: `${gone}@pvuv.invalid` })
    await pvuvVisitorFor(db, gone, 'v_gone00001')
    await createDb(env.HYPERDRIVE_MIGRATOR).delete(user).where(eq(user.id, gone))
    expect(await db.select().from(pvuvVisitor).where(eq(pvuvVisitor.userId, gone))).toEqual([])
  })
})

describe('pvuvPaymentOf', () => {
  it('成功付款返回最小单位金额、币种、套餐与下单人', async () => {
    expect(await pvuvPaymentOf(db, 'stripe', paidId)).toEqual({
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
