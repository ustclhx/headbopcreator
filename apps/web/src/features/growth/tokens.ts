import { z } from 'zod'
import { signToken, verifyToken } from '../../server/signed-token.ts'

const payloadSchema = z.object({
  purpose: z.enum(['waitlist', 'confirm', 'unsubscribe']),
  id: z.uuid(),
  nonce: z.uuid(),
  expires: z.number().int().positive().nullable(),
})
type Payload = z.infer<typeof payloadSchema>

export async function signGrowthToken(secret: string, payload: Payload): Promise<string> {
  return signToken(`growth:${secret}`, payload)
}

export async function verifyGrowthToken(
  secret: string,
  token: string,
  purpose: Payload['purpose'],
): Promise<Payload | null> {
  const result = payloadSchema.safeParse(await verifyToken(`growth:${secret}`, token))
  if (!result.success) return null
  const payload = result.data
  if (payload.purpose !== purpose || (payload.expires !== null && payload.expires <= Date.now()))
    return null
  return payload
}
