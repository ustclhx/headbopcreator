import { eq, sql } from 'drizzle-orm'
import type { Database } from './client.ts'
import { isCountedUser, workspaceOwner } from './metrics.ts'
import { pvuvVisitor } from './schema/analytics.ts'
import { user } from './schema/auth.ts'

/**
 * 服务端 pvuv 事件要关联的访客 id（schema/analytics.ts 的 pvuv_visitor）。
 * 测试账号与管理员不计入统计（isCountedUser），返回 null，调用方不发；
 * 带了本次请求的访客 id 时记下来（与已存的不同才写），供之后没有浏览器的回调与结算使用。
 */
export async function pvuvVisitorFor(
  db: Database,
  userId: string,
  fromRequest?: string,
): Promise<string | null> {
  const [row] = await db
    .select({ role: user.role, testAccount: user.testAccount, visitorId: pvuvVisitor.visitorId })
    .from(user)
    .leftJoin(pvuvVisitor, eq(pvuvVisitor.userId, user.id))
    .where(eq(user.id, userId))
    .limit(1)
  if (!row || !isCountedUser(row)) return null
  if (!fromRequest) return row.visitorId ?? null
  if (row.visitorId !== fromRequest)
    await db
      .insert(pvuvVisitor)
      .values({ userId, visitorId: fromRequest })
      .onConflictDoUpdate({
        target: pvuvVisitor.userId,
        set: { visitorId: fromRequest, updatedAt: sql`now()` },
      })
  return fromRequest
}

/**
 * pvuv 的 purchase 需要的支付单信息：只认成功（未退款）的付款；一次性购买归下单人，订阅续费归空间的代表所有者。
 * 金额为最小单位整数。查不到时返回 null。
 */
export async function pvuvPaymentOf(
  db: Database,
  provider: string,
  providerPaymentId: string,
): Promise<{ amount: number; currency: string; plan: string | null; userId: string } | null> {
  const client = db.$client
  const [row] = await client<
    { amount: number; currency: string; plan: string | null; user_id: string | null }[]
  >`
    select p.amount, p.currency, pl.key as plan,
      coalesce(pu.user_id, ${workspaceOwner(client, 'p.workspace_id')}) as user_id
    from payment p
    left join purchase pu on pu.id = p.purchase_id
    left join plan_price pp on pp.id = p.plan_price_id
    left join plan pl on pl.id = pp.plan_id
    where p.provider = ${provider} and p.provider_payment_id = ${providerPaymentId}
      and p.status = 'succeeded'
    limit 1`
  if (!row?.user_id) return null
  return { amount: row.amount, currency: row.currency, plan: row.plan, userId: row.user_id }
}
