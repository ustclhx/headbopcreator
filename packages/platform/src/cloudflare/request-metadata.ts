// 单独成子入口（@headbopcreator/platform/cloudflare/request-metadata）：只需要请求信息的入口不必带入数据库与队列适配。
import { newRequestId } from '@headbopcreator/shared/log'
import type { RequestMetadata } from '../capabilities.ts'

/** 仅可信 CF composition entry 调用；Node 不得把 cf-connecting-ip 作为客户端 IP。 */
export function createCloudflareRequestMetadata(request: Request): RequestMetadata {
  const cfRay = request.headers.get('cf-ray')
  const cf = (request as Request & { cf?: { country?: unknown; isEUCountry?: unknown } }).cf
  const country = cf?.country ?? request.headers.get('cf-ipcountry')
  // https://developers.cloudflare.com/workers/runtime-apis/request/#incomingrequestcfproperties （2026-12-18 核对）
  const eu = cf?.isEUCountry
  return {
    requestId: newRequestId(),
    clientIp: request.headers.get('cf-connecting-ip'),
    ...(cfRay === null ? {} : { cfRay }),
    ...(typeof country === 'string' && { country: country.toUpperCase() }),
    ...((eu === '1' || eu === true) && { isEUCountry: true }),
  }
}
