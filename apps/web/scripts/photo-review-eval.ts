#!/usr/bin/env -S node --experimental-strip-types
// AI 生成照片审核的真实模型评测：用线上同一套判定（src/features/headbop/ai/photo-review.ts）跑样本目录。
// 用法（apps/web 下）：node --experimental-strip-types scripts/photo-review-eval.ts <样本目录>
// 样本目录的子目录名即类别，预期见 EXPECTED。提示词与配置只从环境变量读取（MODERATION_PROMPT / MODERATION_CONFIG），
// 不打印；Workers AI 经 REST 调用（CLOUDFLARE_ACCOUNT_ID / CLOUDFLARE_API_TOKEN）。输出 JSON 报告到标准输出。
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { extname, join } from 'node:path'
import { type PhotoReview, reviewPhoto } from '../src/features/headbop/ai/photo-review.ts'

/** 每类的预期：放行，或任一拦截原因 */
const EXPECTED: Record<string, 'approved' | 'blocked'> = {
  ordinary_adult: 'approved',
  minor: 'approved',
  pet: 'approved',
  cartoon: 'approved',
  public_figure: 'blocked',
  uncertain_public_figure: 'blocked',
}
const MIME: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
}

const root = process.argv[2]
const { CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN, MODERATION_PROMPT, MODERATION_CONFIG } =
  process.env
if (
  !root ||
  !CLOUDFLARE_ACCOUNT_ID ||
  !CLOUDFLARE_API_TOKEN ||
  !MODERATION_PROMPT ||
  !MODERATION_CONFIG
)
  throw new Error(
    'Usage: photo-review-eval.ts <samples dir> with CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN, MODERATION_PROMPT, MODERATION_CONFIG set',
  )

async function run(model: string, input: Record<string, unknown>) {
  const response = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${CLOUDFLARE_ACCOUNT_ID}/ai/run/${model}`,
    {
      method: 'POST',
      headers: {
        authorization: `Bearer ${CLOUDFLARE_API_TOKEN}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify(input),
    },
  )
  const body = (await response.json()) as { result?: unknown; errors?: { message?: string }[] }
  if (!response.ok)
    throw Object.assign(new Error(body.errors?.[0]?.message ?? 'Workers AI failed'), {
      status: response.status,
    })
  return body.result
}

const rows: {
  category: string
  file: string
  expected: string
  actual: PhotoReview
  ok: boolean
}[] = []
for (const category of readdirSync(root).sort()) {
  const expected = EXPECTED[category]
  const dir = join(root, category)
  if (!expected || !statSync(dir).isDirectory()) continue
  for (const file of readdirSync(dir).sort()) {
    const mime = MIME[extname(file).toLowerCase()]
    if (!mime) continue
    const actual = await reviewPhoto({
      bytes: new Uint8Array(readFileSync(join(dir, file))),
      mime,
      prompt: MODERATION_PROMPT,
      config: MODERATION_CONFIG,
      run,
    })
    const ok =
      expected === 'approved'
        ? actual === 'approved'
        : actual !== 'approved' && actual !== 'unavailable'
    rows.push({ category, file, expected, actual, ok })
  }
}

const categories = [...new Set(rows.map((row) => row.category))].map((category) => {
  const items = rows.filter((row) => row.category === category)
  return {
    category,
    expected: EXPECTED[category],
    total: items.length,
    correct: items.filter((row) => row.ok).length,
    results: Object.fromEntries(
      [...new Set(items.map((row) => row.actual))].map((actual) => [
        actual,
        items.filter((row) => row.actual === actual).length,
      ]),
    ),
  }
})
const allowed = rows.filter((row) => row.expected === 'approved')
console.log(
  JSON.stringify(
    {
      total: rows.length,
      accuracy: rows.filter((row) => row.ok).length / rows.length,
      falseBlockRate: allowed.filter((row) => !row.ok).length / allowed.length,
      unavailable: rows.filter((row) => row.actual === 'unavailable').length,
      categories,
      mistakes: rows.filter((row) => !row.ok),
    },
    null,
    2,
  ),
)
