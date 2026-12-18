import { readCookie } from '@headbopcreator/shared/analytics'
import { setCookie } from '@tanstack/react-start/server'
import { z } from 'zod'
import { signToken, verifyToken } from '../../server/signed-token.ts'

const MAX_AGE = 86400
const pending = z.object({ userId: z.uuid(), key: z.uuidv4(), expires: z.int() })

function writeCookies(value: string, maxAge: number) {
  const options = { secure: true, sameSite: 'lax', path: '/', maxAge } as const
  setCookie('pv_su', value, { ...options, httpOnly: true })
  setCookie('pv_su_hint', value ? '1' : '', options)
}

export async function deferSignUp(secret: string, userId: string) {
  const token = await signToken(`pv_su:${secret}`, {
    userId,
    key: crypto.randomUUID(),
    expires: Date.now() + MAX_AGE * 1000,
  })
  writeCookies(token, MAX_AGE)
}

export async function readPendingSignUp(secret: string, headers: Headers) {
  const token = readCookie(headers.get('cookie'), 'pv_su')
  if (!token) return null
  const result = pending.safeParse(await verifyToken(`pv_su:${secret}`, token))
  return result.success && result.data.expires > Date.now() ? result.data : null
}

export function clearPendingSignUp() {
  writeCookies('', 0)
}
