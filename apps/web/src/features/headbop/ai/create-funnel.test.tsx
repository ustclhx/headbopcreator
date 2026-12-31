// @vitest-environment happy-dom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// 每个阶段各发一次、属性只有约定的有限取值：真实的 client.ts 与提交闸，只替换网络与统计出口
const trackPvuvEvent = vi.hoisted(() => vi.fn())
const sendVerificationEmail = vi.hoisted(() => vi.fn())
const accountAuthClient = vi.hoisted(() => vi.fn(() => ({ sendVerificationEmail })))
vi.mock('../../analytics/track.ts', () => ({ trackPvuvEvent, preparePvuvEvents: () => {} }))
vi.mock('./create.functions.ts', () => ({ getHeadbopCreate: vi.fn() }))
vi.mock('../../auth/auth-client.ts', () => ({ accountAuthClient }))
vi.mock('./photo-prepare.ts', () => ({ preparePhotoForUpload: async (photo: File) => photo }))
vi.mock('../../referral/share-earn.tsx', () => ({ ShareEarn: () => null }))

import { m } from '../../../paraglide/messages.js'
import { AiNetworkError, AiRequestError } from './client.ts'
import { getHeadbopCreate } from './create.functions.ts'
import { createFunnel, generateFailReason } from './create-funnel.ts'
import { HeadbopCreatePage } from './create-page.tsx'

const WORKSPACE = '019a8e4b-2148-783b-b862-d90198c277ea'
const SECRET = 'person@example.com-selfie.png'
const PAGE = {
  userId: WORKSPACE,
  email: 'person@example.com',
  workspaceId: WORKSPACE,
  workspaceSlug: 'me',
  readOnly: false,
  credits: 20,
  bonusPending: false,
}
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

function open(credits = 20, readOnly = false, bonusPending = false, verifyError?: string) {
  const view = render(
    <HeadbopCreatePage
      page={{ ...PAGE, readOnly, credits, bonusPending }}
      initialMode="avatar"
      verifyError={verifyError}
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
  vi.mocked(getHeadbopCreate).mockResolvedValue({ ...PAGE, credits: 0, bonusPending: true })
  URL.createObjectURL = () => 'blob:photo'
  URL.revokeObjectURL = () => {}
})
afterEach(() => {
  cleanup()
  trackPvuvEvent.mockReset()
  sendVerificationEmail.mockReset()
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

  it.each([
    ['INSUFFICIENT_CREDITS', false, 'insufficient_credits', 2],
    ['CREDIT_DEBT', true, 'unverified', 1],
  ])(
    '服务端答复 %s：重读余额后换掉生成按钮，按读到的状态只记一次',
    async (code, bonusPending, reason, links) => {
      network({ submit: refuse(402, code) })
      // 本页打开后，另一标签页把积分花掉了
      vi.mocked(getHeadbopCreate).mockResolvedValue({ ...PAGE, credits: 1, bonusPending })
      const view = open(20, false, !bonusPending)
      await generate(view)
      await waitFor(() => expect(trackPvuvEvent).toHaveBeenCalledTimes(3))
      expect(view.container.querySelectorAll('a[href="/pricing"]')).toHaveLength(links)
      expect(view.container.querySelectorAll('button[aria-busy]')).toHaveLength(
        bonusPending ? 1 : 0,
      )
      expect(screen.queryByRole('alert')).toBeNull()
      fireEvent.click(view.video)
      expect(trackPvuvEvent.mock.calls).toEqual([
        ...START,
        ['paywall_view', { mode: 'avatar', reason }],
      ])
    },
  )

  it('验证邮箱就能领赠送积分时：余额不足记 unverified，不显示第二个购买链接', () => {
    const view = open(0, false, true)
    fireEvent.click(view.video)
    expect(view.container.querySelectorAll('a[href="/pricing"]')).toHaveLength(1)
    expect(trackPvuvEvent.mock.calls).toEqual([
      ['paywall_view', { mode: 'avatar', reason: 'unverified' }],
    ])
  })

  it('余额够用时不打断生成：照常显示生成按钮，不记余额不足', () => {
    const view = open(20, false, true)
    expect(view.container.querySelector('input[type=file]')).not.toBeNull()
    expect(generateButton(view.container).disabled).toBe(true)
    expect(trackPvuvEvent).not.toHaveBeenCalled()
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

describe('/create 验证邮箱领积分', () => {
  const status = () => document.querySelector('button[aria-busy] + [role=status]')?.textContent
  const send = (view: ReturnType<typeof open>) => fireEvent.click(generateButton(view.container))

  it('用页面加载时的账号发验证邮件，验证后回到所选模式；成功后写明发到哪个邮箱', async () => {
    sendVerificationEmail.mockResolvedValue({ error: null })
    const view = open(0, false, true)
    fireEvent.click(view.video)
    send(view)
    await waitFor(() => expect(status()).toContain(PAGE.email))
    expect(accountAuthClient).toHaveBeenCalledWith(PAGE.userId)
    expect(sendVerificationEmail.mock.calls).toEqual([
      [{ email: PAGE.email, callbackURL: '/create?mode=video' }],
    ])
  })

  it('发送失败可以重试：限流显示对应提示，断网显示自己的提示', async () => {
    const view = open(0, false, true)
    sendVerificationEmail.mockResolvedValueOnce({ error: { code: 'RATE_LIMITED' } })
    send(view)
    await waitFor(() => expect(status()).toBe(m.account_errors_rate_limited()))
    sendVerificationEmail.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    await waitFor(() => expect(generateButton(view.container).disabled).toBe(false))
    send(view)
    await waitFor(() => expect(generateButton(view.container).disabled).toBe(false))
    expect(status()).toBeTruthy()
    expect(status()).not.toContain('Failed to fetch')
  })

  it('已在别处验证过：点按钮只刷新页面，不发信', async () => {
    vi.mocked(getHeadbopCreate).mockResolvedValue({ ...PAGE, credits: 10 })
    const view = open(0, false, true)
    send(view)
    await waitFor(() => expect(view.container.querySelector('p')?.textContent).toContain('10'))
    expect(status()).toBeUndefined()
    expect(sendVerificationEmail).not.toHaveBeenCalled()
  })

  it('验证链接失效后回到本页：说明原因，仍可重新发送', () => {
    const view = open(0, false, true, 'TOKEN_EXPIRED')
    expect(status()).toBeTruthy()
    expect(generateButton(view.container).disabled).toBe(false)
  })
})
