/** 不给搜索与 AI 抓取器收录的路径：登录后页面、后台、接口与购买跳转。robots 的两处生成都读这一份。 */
export const PRIVATE_PATHS = ['/app', '/account', '/admin', '/api', '/buy'] as const
