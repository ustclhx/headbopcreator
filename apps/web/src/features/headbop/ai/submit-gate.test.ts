import { describe, expect, it, vi } from 'vitest'
import { AiRequestError } from './client.ts'
import { createSubmitGate, type SubmitAttempt } from './submit-gate.ts'

const ids = () => {
  let n = 0
  return () => `key-${++n}`
}
const prepare = async () => ({ mode: 'avatar' as const, fileId: 'file-1' })

describe('生成提交闸', () => {
  it('同一时间只放行一次：连点时第二次不发请求', async () => {
    const gate = createSubmitGate(ids())
    let release: (id: string) => void = () => {}
    const send = vi.fn(
      () =>
        new Promise<string>((resolve) => {
          release = resolve
        }),
    )
    const first = gate.run(prepare, send)
    const second = gate.run(prepare, send)
    await expect(second).resolves.toBeUndefined()
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1))
    release('task-1')
    await expect(first).resolves.toBe('task-1')
    // 答复后可以再提交
    send.mockResolvedValueOnce('task-2')
    await expect(gate.run(prepare, send)).resolves.toBe('task-2')
  })

  it.each([
    ['断网', new TypeError('Failed to fetch')],
    ['网关 502 带错误码', new AiRequestError('BAD_GATEWAY', '', 502)],
    ['审核暂不可用 503', new AiRequestError('PHOTO_BLOCKED', 'Try later', 503)],
  ])('%s：结果不确定，重试沿用同一个请求键', async (_name, failure) => {
    const gate = createSubmitGate(ids())
    const keys: string[] = []
    const send = vi.fn(async (attempt: SubmitAttempt) => {
      keys.push(attempt.requestId)
      if (keys.length === 1) throw failure
      return 'task-1'
    })
    await expect(gate.run(prepare, send)).rejects.toBe(failure)
    await expect(gate.run(prepare, send)).resolves.toBe('task-1')
    expect(keys).toEqual(['key-1', 'key-1'])
  })

  it('服务端确认拒收（4xx）后换新请求键', async () => {
    const gate = createSubmitGate(ids())
    const keys: string[] = []
    const send = vi.fn(async (attempt: SubmitAttempt) => {
      keys.push(attempt.requestId)
      if (keys.length === 1) throw new AiRequestError('INSUFFICIENT_CREDITS', '', 402)
      return 'task-1'
    })
    await expect(gate.run(prepare, send)).rejects.toBeInstanceOf(AiRequestError)
    await gate.run(prepare, send)
    expect(keys).toEqual(['key-1', 'key-2'])
  })

  it('拿到任务后下一次生成换新键；换了照片或模式也换新键', async () => {
    const gate = createSubmitGate(ids())
    const keys: string[] = []
    const send = async (attempt: SubmitAttempt) => {
      keys.push(attempt.requestId)
      if (attempt.fileId === 'file-1' && keys.length === 1) throw new Error('timeout')
      return 'task'
    }
    await gate.run(prepare, send).catch(() => {})
    await gate.run(async () => ({ mode: 'avatar', fileId: 'file-2' }), send)
    await gate.run(async () => ({ mode: 'avatar', fileId: 'file-2' }), send)
    expect(keys).toEqual(['key-1', 'key-2', 'key-3'])
  })

  it('上传出错也释放闸，不卡住按钮', async () => {
    const gate = createSubmitGate(ids())
    await expect(
      gate.run(async () => Promise.reject(new Error('upload')), vi.fn()),
    ).rejects.toThrow('upload')
    await expect(gate.run(prepare, async () => 'task')).resolves.toBe('task')
  })
})
