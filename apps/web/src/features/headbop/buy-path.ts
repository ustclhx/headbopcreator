// 路由校验地址栏时就要用，会随入口进首页包：这里只放这两个小函数，结账逻辑在 buy.ts 按需加载

/** 积分包键的形状；是否在售另查目录。形状不符的值当作没带，避免把任意文本带进登录回跳 */
const PLAN_KEY = /^[a-z0-9][a-z0-9_-]{0,63}$/

export function buyPlanKey(value: unknown): string | undefined {
  return typeof value === 'string' && PLAN_KEY.test(value) ? value : undefined
}

export function buyPath(plan?: string) {
  return plan ? `/buy?plan=${plan}` : '/buy'
}
