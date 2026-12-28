// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// 每个阶段各发一次、属性只有约定的有限取值：真实的 client.ts 与提交闸，只替换网络与统计出口
const trackPvuvEvent = vi.hoisted(() => vi.fn())
vi.mock('../../analytics/track.ts', () => ({ trackPvuvEvent, preparePvuvEvents: () => {} }))
vi.mock('./create.functions.ts', () => ({ getHeadbopCreate: vi.fn(async () => ({})) }))
vi.mock('./photo-prepare.ts', () => ({ preparePhotoForUpload: async (photo: File) => photo }))
vi.mock('../../referral/share-earn.tsx', () => ({ ShareEarn: () => null }))

import { AiNetworkError, AiRequestError } from './client.ts'
import { createFunnel, generateFailReason } from './create-funnel.ts'
import { HeadbopCreatePage } from './create-page.tsx'

const WORKSPACE = '019a8e4b-2148-783b-b862-d90198c277ea'
const SECRET = 'person@example.com-selfie.png'
type Reply = () => Promise<Response>
const ok =
  (body: unknown): Reply =>
  async () =>
    Response.json(body)
const refuse =
  (status: number, code: string): Reply =>
  async () =>
    Response.json({ error: { code, message: SECRET } }, { status })
const offline: Reply = async () => {
  throw new TypeError('Failed to fetch')
}

function network(replies: { submit?: Reply; put?: Reply }) {
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string) => {
      if (url === '/api/files/uploads')
        return ok({ fileId: 'file-1', uploadUrl: '/put', headers: {} })()
      if (url === '/put') return (replies.put ?? ok({}))()
      if (url === '/api/files/file-1/complete') return ok({ id: 'file-1', status: 'ready' })()
      if (url === '/api/headbop/generate') return (replies.submit ?? ok({ taskId: 'task-1' }))()
      return ok({ task: { id: 'task-1', status: 'running', kind: 'image', files: [] } })()
    }),
  )
}

function open(credits = 20, readOnly = false) {
  const view = render(
    <HeadbopCreatePage
      page={{ workspaceId: WORKSPACE, workspaceSlug: 'me', readOnly, credits }}
      initialMode="avatar"
    />,
  )
  const modes = view.container.querySelectorAll<HTMLButtonElement>('fieldset button')
  return { ...view, avatar: modes[0] as HTMLButtonElement, video: modes[1] as HTMLButtonElement }
}

const generateButton = (container: HTMLElement) =>
  container.querySelector<HTMLButtonElement>('button[aria-busy]') as HTMLButtonElement

async function generate(view: ReturnType<typeof open>) {
  fireEvent.change(view.container.querySelector('input[type=file]') as HTMLInputElement, {
    target: { files: [new File(['x'], SECRET, { type: 'image/png' })] },
  })
  fireEvent.click(screen.getByRole('checkbox'))
  await waitFor(() => expect(generateButton(view.container).disabled).toBe(false))
  fireEvent.click(generateButton(view.container))
}

beforeEach(() => {
  URL.createObjectURL = () => 'blob:photo'
  URL.revokeObjectURL = () => {}
})
afterEach(() => {
  cleanup()
  trackPvuvEvent.mockReset()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const START = [
  ['upload', { mode: 'avatar' }],
  ['generate_start', { mode: 'avatar' }],
]

describe('/create 漏斗事件', () => {
  it('建单成功：上传、提交、建单各一次', async () => {
    network({})
    await generate(open())
    await waitFor(() => expect(trackPvuvEvent).toHaveBeenCalledTimes(3))
    expect(trackPvuvEvent.mock.calls).toEqual([...START, ['task_created', { mode: 'avatar' }]])
  })

  it.each([
    ['审核拒绝', refuse(422, 'PHOTO_BLOCKED'), 'moderation_rejected'],
    ['审核不可用', refuse(503, 'PHOTO_BLOCKED'), 'moderation_unavailable'],
    ['断网', offline, 'network'],
    ['网关错误没有错误码', async () => new Response('bad', { status: 502 }), 'server_error'],
  ])('%s：上传与提交之后记一次失败原因，不带错误原文与文件名', async (_l, submit, reason) => {
    network({ submit })
    await generate(open())
    await waitFor(() => expect(trackPvuvEvent).toHaveBeenCalledTimes(3))
    expect(trackPvuvEvent.mock.calls).toEqual([
      ...START,
      ['generate_fail', { mode: 'avatar', stage: 'submit', reason }],
    ])
    expect(JSON.stringify(trackPvuvEvent.mock.calls)).not.toContain(SECRET)
  })

  it('上传途中断网：只记上传阶段的失败，不算提交；重试不重复上传时也不重复记上传', async () => {
    network({ put: offline })
    const view = open()
    await generate(view)
    await waitFor(() => expect(trackPvuvEvent).toHaveBeenCalledTimes(1))
    expect(trackPvuvEvent.mock.calls).toEqual([
      ['generate_fail', { mode: 'avatar', stage: 'upload', reason: 'network' }],
    ])
    trackPvuvEvent.mockReset()
    network({ submit: refuse(503, 'PHOTO_BLOCKED') })
    for (const count of [3, 5]) {
      await waitFor(() => expect(generateButton(view.container).disabled).toBe(false))
      fireEvent.click(generateButton(view.container))
      await waitFor(() => expect(trackPvuvEvent).toHaveBeenCalledTimes(count))
    }
    expect(trackPvuvEvent.mock.calls.filter(([name]) => name === 'upload')).toHaveLength(1)
  })

  it('余额不足只记一次：切换模式不重复；两处购买链接分开记', () => {
    const view = open(2)
    fireEvent.click(view.video)
    fireEvent.click(view.avatar)
    const paywall = ['paywall_view', { mode: 'avatar', reason: 'insufficient_credits' }]
    expect(trackPvuvEvent.mock.calls).toEqual([paywall])
    const links = view.container.querySelectorAll('a[href="/pricing"]')
    expect(links).toHaveLength(2)
    for (const link of links) fireEvent.click(link)
    expect(trackPvuvEvent.mock.calls).toEqual([
      paywall,
      ['buy_click', { from: 'create_balance' }],
      ['buy_click', { from: 'create_paywall' }],
    ])
  })

  it('余额足够或只读账号不记余额不足；生成中先扣掉的积分不算', async () => {
    open(20)
    open(2, true)
    expect(trackPvuvEvent).not.toHaveBeenCalled()
    cleanup()
    network({})
    // 扣 3 后剩 1：任务还在跑，失败会退回
    await generate(open(4))
    await waitFor(() => expect(trackPvuvEvent).toHaveBeenCalledTimes(3))
    expect(trackPvuvEvent.mock.calls.map(([name]) => name)).not.toContain('paywall_view')
  })

  it('服务端答复余额不足：记余额不足而不是失败，同一次打开只记一次', () => {
    const funnel = createFunnel()
    for (const code of ['INSUFFICIENT_CREDITS', 'CREDIT_DEBT'])
      funnel.fail('video', 'submit', new AiRequestError(code, SECRET, 402))
    expect(trackPvuvEvent.mock.calls).toEqual([
      ['paywall_view', { mode: 'video', reason: 'insufficient_credits' }],
    ])
  })

  it('浏览器断网时等恢复联网再发，只发一次', () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    createFunnel().fail('avatar', 'submit', new AiNetworkError())
    expect(trackPvuvEvent).not.toHaveBeenCalled()
    online.mockReturnValue(true)
    window.dispatchEvent(new Event('online'))
    window.dispatchEvent(new Event('online'))
    expect(trackPvuvEvent).toHaveBeenCalledTimes(1)
  })

  it('没登记的错误码与异常归到有限原因码，不透出原文', () => {
    expect(generateFailReason(new AiRequestError(SECRET, SECRET, 409))).toBe('rejected')
    expect(generateFailReason(new AiRequestError(SECRET, SECRET, 500))).toBe('server_error')
    expect(generateFailReason(new AiRequestError(SECRET, SECRET, 401))).toBe('signed_out')
    expect(generateFailReason(new Error(SECRET))).toBe('unknown')
  })
})
