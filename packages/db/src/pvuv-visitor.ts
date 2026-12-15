import { eq } from 'drizzle-orm'
import type { Database } from './client.ts'
import { isCountedUser, workspaceOwner } from './metrics.ts'
import { pvuvVisitor } from './schema/analytics.ts'
import { user } from './schema/auth.ts'

/** 是否计入 pvuv 统计：测试账号、管理员、已注销或封禁的账号都不计（isCountedUser 加封禁） */
export async function pvuvCountedUser(db: Database, userId: string): Promise<boolean> {
  const [row] = await db
    .select({ role: user.role, testAccount: user.testAccount, banned: user.banned })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1)
  return Boolean(row && !row.banned && isCountedUser(row))
}

/**
 * 记下结账请求的 site 与访客（schema/analytics.ts 的 pvuv_visitor），供之后的付款回调关联。
 * 写入与用户行加共享锁同一条语句：注销事务先改了用户行（封禁）就等它提交后不再写；
 * 本语句先拿到锁，注销事务等它提交后再删关联（deletion.ts 在改用户行之后删），注销后不会留下关联。
 */
export async function rememberPvuvVisitor(
  db: Database,
  userId: string,
  site: string,
  visitorId: string,
): Promise<void> {
  await db.$client`
    insert into pvuv_visitor (user_id, site, visitor_id, updated_at)
    select u.id, ${site}, ${visitorId}, now() from "user" u
    where u.id = ${userId} and not coalesce(u.banned, false)
    for share of u
    on conflict (user_id) do update
      set site = excluded.site, visitor_id = excluded.visitor_id, updated_at = excluded.updated_at`
}

/** 付款回调用：结账时记下的 site 与访客；账号不计入统计或没有记录时返回 null */
export async function pvuvVisitorOf(
  db: Database,
  userId: string,
): Promise<{ site: string; visitorId: string } | null> {
  const [row] = await db
    .select({
      role: user.role,
      testAccount: user.testAccount,
      banned: user.banned,
      site: pvuvVisitor.site,
      visitorId: pvuvVisitor.visitorId,
    })
    .from(pvuvVisitor)
    .innerJoin(user, eq(user.id, pvuvVisitor.userId))
    .where(eq(pvuvVisitor.userId, userId))
    .limit(1)
  if (!row || row.banned || !isCountedUser(row)) return null
  return { site: row.site, visitorId: row.visitorId }
}

/**
 * pvuv 的 purchase 需要的支付单信息：只认成功（未退款）的付款；一次性购买归下单人，订阅续费归空间的代表所有者。
 * 金额为最小单位整数；id 是本库付款行 id（只用来派生事件 id）。查不到时返回 null。
 */
export async function pvuvPaymentOf(
  db: Database,
  provider: string,
  providerPaymentId: string,
): Promise<{
  id: string
  amount: number
  currency: string
  plan: string | null
  userId: string
} | null> {
  const client = db.$client
  const [row] = await client<
    { id: string; amount: number; currency: string; plan: string | null; user_id: string | null }[]
  >`
    select p.id, p.amount, p.currency, pl.key as plan,
      coalesce(pu.user_id, ${workspaceOwner(client, 'p.workspace_id')}) as user_id
    from payment p
    left join purchase pu on pu.id = p.purchase_id
    left join plan_price pp on pp.id = p.plan_price_id
    left join plan pl on pl.id = pp.plan_id
    where p.provider = ${provider} and p.provider_payment_id = ${providerPaymentId}
      and p.status = 'succeeded'
    limit 1`
  if (!row?.user_id) return null
  return {
    id: row.id,
    amount: row.amount,
    currency: row.currency,
    plan: row.plan,
    userId: row.user_id,
  }
}
