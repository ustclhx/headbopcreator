import catalogSetup from './catalog-setup.ts'
import { fixtureDb } from './fixtures.ts'

/** 示例目录默认没同步支付方、不在售；漏斗用例要在定价页点 Buy，把隔离库里的 Stripe 价格标成在售 */
export default async function pvuvCatalogSetup() {
  await catalogSetup()
  const sql = fixtureDb()
  try {
    await sql`update plan_price set active=true, provider_price_id='price_e2e_' || id where provider='stripe'`
  } finally {
    await sql.end()
  }
}
