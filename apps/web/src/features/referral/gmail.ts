/**
 * Google 自己托管的邮箱域名，与 packages/auth/src/oauth-email.ts 的 GOOGLE_MAIL_DOMAINS 一致：
 * 只有这些地址（或 Workspace 托管域，页面无从判断）用同邮箱登 Google 时会并入已有账号。
 */
const GOOGLE_MAIL_DOMAINS = new Set(['gmail.com', 'googlemail.com'])

export function isGmailAddress(email: string) {
  const at = email.lastIndexOf('@')
  return at > 0 && GOOGLE_MAIL_DOMAINS.has(email.slice(at + 1).toLowerCase())
}
