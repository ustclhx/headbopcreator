// AI 生成页的浏览器端请求：上传文件、提交任务、轮询任务。核心不能直接导入插件（check-deps），
// 这里按公开 HTTP 接口（/api/files/*、/api/headbop/generate、/api/ai/tasks/:id）自己发请求，只取页面用到的字段。

export interface AiTask {
  id: string
  kind: 'image' | 'video'
  status: 'queued' | 'running' | 'succeeded' | 'failed' | 'canceled'
  errorCode: string | null
  files: { id: string; downloadUrl: string }[]
}

/**
 * 服务端带错误码的答复。只有 4xx 是确认拒收（没建任务、没预扣积分）；
 * 5xx（含网关 502、审核暂不可用 503）与断网、超时一样结果不确定，重试要沿用同一个请求键（submit-gate.ts）。
 */
export class AiRequestError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: number,
  ) {
    super(message)
  }
}

/** 请求没有到达服务端或没收到答复：断网、超时、连接中断 */
export class AiNetworkError extends Error {}

function send(url: string, init: RequestInit) {
  return fetch(url, init).catch((cause: unknown) => {
    throw new AiNetworkError('AI_NETWORK_FAILED', { cause })
  })
}

async function request(path: string, init?: RequestInit): Promise<unknown> {
  const response = await send(path, { ...init, cache: 'no-store' })
  const body: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    const error = (body as { error?: { code?: unknown; message?: unknown } } | null)?.error
    if (typeof error?.code === 'string')
      throw new AiRequestError(
        error.code,
        typeof error.message === 'string' ? error.message : '',
        response.status,
      )
    throw new Error('AI_REQUEST_FAILED')
  }
  return body
}

function post(path: string, input: unknown) {
  return request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  })
}

/** 声明 → 直传存储 → 确认，返回已就绪的文件 id */
export async function uploadImage(workspaceId: string, file: File): Promise<string> {
  const declared = (await post('/api/files/uploads', {
    workspaceId,
    mime: file.type,
    size: file.size,
  })) as { fileId: string; uploadUrl: string; headers: Record<string, string> }
  const put = await send(declared.uploadUrl, {
    method: 'PUT',
    headers: declared.headers,
    body: file,
  })
  if (!put.ok) throw new Error('AI_UPLOAD_FAILED')
  const ready = (await post(`/api/files/${encodeURIComponent(declared.fileId)}/complete`, {
    workspaceId,
  })) as { id: string; status: string }
  if (ready.status !== 'ready' || ready.id !== declared.fileId) throw new Error('AI_UPLOAD_FAILED')
  return ready.id
}

/** 站内生成入口；requestId 每次「生成」操作一个，网络重试沿用，服务端据此只建一个任务 */
export async function submitTask(input: {
  workspaceId: string
  mode: 'avatar' | 'video'
  fileId: string
  requestId: string
  termsVersion: string
  consent: true
}): Promise<string> {
  const body = (await post('/api/headbop/generate', input)) as { taskId?: unknown }
  if (typeof body.taskId !== 'string') throw new Error('AI_SUBMIT_FAILED')
  return body.taskId
}

export async function getTask(workspaceId: string, taskId: string, signal: AbortSignal) {
  const query = new URLSearchParams({ workspaceId })
  const body = (await request(`/api/ai/tasks/${encodeURIComponent(taskId)}?${query}`, {
    signal,
  })) as { task: AiTask }
  return body.task
}

/** 2 秒起逐次加倍、最长 10 秒轮询，直到任务结束；返回停止函数 */
export function pollTask(options: {
  load: (signal: AbortSignal) => Promise<AiTask>
  onTask: (task: AiTask) => void
  onError: (error: unknown) => void
}) {
  let delay = 2000
  let timer: ReturnType<typeof setTimeout> | undefined
  let current: AbortController | undefined
  let stopped = false
  async function load() {
    if (stopped) return
    current = new AbortController()
    try {
      const task = await options.load(current.signal)
      if (stopped) return
      options.onTask(task)
      if (task.status === 'queued' || task.status === 'running') {
        timer = setTimeout(() => void load(), delay)
        delay = Math.min(delay * 2, 10000)
      }
    } catch (error) {
      if (!stopped) options.onError(error)
    }
  }
  void load()
  return {
    stop() {
      stopped = true
      clearTimeout(timer)
      current?.abort()
    },
  }
}
