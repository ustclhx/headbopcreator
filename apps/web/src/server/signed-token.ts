// 各用途使用不同前缀派生签名密钥，避免跨用途重放。签名只防篡改，不加密。
const encoder = new TextEncoder()
const encode = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '')
const decode = (value: string) =>
  Uint8Array.from(atob(value.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0))
const key = (secret: string) =>
  crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
    'verify',
  ])

export async function signToken(secret: string, payload: object): Promise<string> {
  const body = encode(encoder.encode(JSON.stringify(payload)))
  const signature = await crypto.subtle.sign('HMAC', await key(secret), encoder.encode(body))
  return `${body}.${encode(new Uint8Array(signature))}`
}

export async function verifyToken(secret: string, token: string): Promise<unknown> {
  if (token.length > 1024) return null
  const [body, signature, extra] = token.split('.')
  if (!body || !signature || extra !== undefined) return null
  let bytes: Uint8Array<ArrayBuffer>
  try {
    bytes = decode(signature)
  } catch {
    return null
  }
  if (
    encode(bytes) !== signature ||
    !(await crypto.subtle.verify('HMAC', await key(secret), bytes, encoder.encode(body)))
  )
    return null
  try {
    return JSON.parse(new TextDecoder().decode(decode(body)))
  } catch {
    return null
  }
}
