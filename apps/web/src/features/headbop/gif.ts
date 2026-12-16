// 纯 JS 动态 GIF 编码：全局调色板（按全部帧的 15 位颜色直方图取最常用的颜色），LZW 压缩，
// 可选透明色（索引 0），无限循环。

export interface GifFrame {
  data: Uint8ClampedArray
}

export interface GifOptions {
  width: number
  height: number
  /** 每帧时长（百分之一秒） */
  delayCs: number
  transparent: boolean
}

/** GIF 帧延时只能以 1/100 秒计：均分后取整，且不低于 2（更短的延时有些浏览器会放慢播放） */
export const GIF_MIN_DELAY_CS = 2

/** 工作台 GIF 导出与 /bpm-to-loop-calculator 共用：seconds 秒分成 frames 帧时每帧写进文件的延时 */
export function gifDelayCs(seconds: number, frames: number) {
  return Math.max(GIF_MIN_DELAY_CS, Math.round((seconds * 100) / frames))
}

function buildPalette(frames: GifFrame[], transparent: boolean) {
  const hist = new Uint32Array(32768)
  for (const f of frames) {
    const d = f.data
    for (let i = 0; i < d.length; i += 4) {
      if (transparent && d[i + 3]! < 128) continue
      const key = ((d[i]! >> 3) << 10) | ((d[i + 1]! >> 3) << 5) | (d[i + 2]! >> 3)
      hist[key]!++
    }
  }
  const keys: number[] = []
  for (let k = 0; k < 32768; k++) if (hist[k]! > 0) keys.push(k)
  keys.sort((a, b) => hist[b]! - hist[a]!)
  const max = transparent ? 255 : 256
  const chosen = keys.slice(0, max)
  const pal = new Uint8Array(256 * 3)
  const offset = transparent ? 1 : 0
  chosen.forEach((k, i) => {
    const j = (i + offset) * 3
    pal[j] = ((k >> 10) & 31) * 8 + 4
    pal[j + 1] = ((k >> 5) & 31) * 8 + 4
    pal[j + 2] = (k & 31) * 8 + 4
  })
  if (transparent) {
    pal[0] = 0
    pal[1] = 0
    pal[2] = 0
  }
  return { pal, count: chosen.length + offset }
}

function makeMapper(pal: Uint8Array, count: number, start: number) {
  const cache = new Int16Array(32768).fill(-1)
  return (key: number) => {
    const c = cache[key]!
    if (c >= 0) return c
    const r = ((key >> 10) & 31) * 8 + 4
    const g = ((key >> 5) & 31) * 8 + 4
    const b = (key & 31) * 8 + 4
    let best = start
    let bestD = Number.POSITIVE_INFINITY
    for (let i = start; i < count; i++) {
      const dr = pal[i * 3]! - r
      const dg = pal[i * 3 + 1]! - g
      const db = pal[i * 3 + 2]! - b
      const dd = dr * dr * 2 + dg * dg * 4 + db * db * 3
      if (dd < bestD) {
        bestD = dd
        best = i
        if (dd === 0) break
      }
    }
    cache[key] = best
    return best
  }
}

class ByteWriter {
  buf = new Uint8Array(1 << 20)
  len = 0
  byte(b: number) {
    if (this.len >= this.buf.length) {
      const n = new Uint8Array(this.buf.length * 2)
      n.set(this.buf)
      this.buf = n
    }
    this.buf[this.len++] = b
  }
  bytes(arr: ArrayLike<number>) {
    for (let i = 0; i < arr.length; i++) this.byte(arr[i]!)
  }
  u16(v: number) {
    this.byte(v & 255)
    this.byte((v >> 8) & 255)
  }
  str(s: string) {
    for (let i = 0; i < s.length; i++) this.byte(s.charCodeAt(i))
  }
}

function lzw(out: ByteWriter, indices: Uint8Array, minCode: number) {
  out.byte(minCode)
  const clear = 1 << minCode
  const eoi = clear + 1
  let codeSize = minCode + 1
  let next = eoi + 1
  const dict = new Map<number, number>()
  let block: number[] = []
  let acc = 0
  let accBits = 0
  const emit = (code: number) => {
    acc |= code << accBits
    accBits += codeSize
    while (accBits >= 8) {
      block.push(acc & 255)
      acc >>>= 8
      accBits -= 8
      if (block.length === 255) {
        out.byte(255)
        out.bytes(block)
        block = []
      }
    }
  }
  emit(clear)
  let prefix = indices[0]!
  for (let i = 1; i < indices.length; i++) {
    const k = indices[i]!
    const key = (prefix << 8) | k
    const found = dict.get(key)
    if (found !== undefined) {
      prefix = found
      continue
    }
    emit(prefix)
    if (next < 4096) {
      dict.set(key, next++)
      if (next > 1 << codeSize && codeSize < 12) codeSize++
    } else {
      emit(clear)
      dict.clear()
      codeSize = minCode + 1
      next = eoi + 1
    }
    prefix = k
  }
  emit(prefix)
  emit(eoi)
  if (accBits > 0) block.push(acc & 255)
  if (block.length) {
    out.byte(block.length)
    out.bytes(block)
  }
  out.byte(0)
}

export async function encodeGif(
  frames: GifFrame[],
  opts: GifOptions,
  onProgress?: (r: number) => void,
) {
  const { width, height } = opts
  const { pal, count } = buildPalette(frames, opts.transparent)
  const map = makeMapper(pal, count, opts.transparent ? 1 : 0)
  const out = new ByteWriter()
  out.str('GIF89a')
  out.u16(width)
  out.u16(height)
  out.byte(0xf7) // 全局调色板，256 色
  out.byte(0)
  out.byte(0)
  out.bytes(pal)
  // NETSCAPE 循环
  out.byte(0x21)
  out.byte(0xff)
  out.byte(11)
  out.str('NETSCAPE2.0')
  out.byte(3)
  out.byte(1)
  out.u16(0)
  out.byte(0)
  const indices = new Uint8Array(width * height)
  for (let f = 0; f < frames.length; f++) {
    const d = frames[f]!.data
    for (let i = 0, j = 0; j < indices.length; i += 4, j++) {
      if (opts.transparent && d[i + 3]! < 128) indices[j] = 0
      else indices[j] = map(((d[i]! >> 3) << 10) | ((d[i + 1]! >> 3) << 5) | (d[i + 2]! >> 3))
    }
    // 图形控制扩展：透明时每帧先清回背景（disposal 2）
    out.byte(0x21)
    out.byte(0xf9)
    out.byte(4)
    out.byte(opts.transparent ? (2 << 2) | 1 : 1 << 2)
    out.u16(opts.delayCs)
    out.byte(0)
    out.byte(0)
    out.byte(0x2c)
    out.u16(0)
    out.u16(0)
    out.u16(width)
    out.u16(height)
    out.byte(0)
    lzw(out, indices, 8)
    onProgress?.((f + 1) / frames.length)
    // 让出主线程，界面保持响应
    if (f % 4 === 3) await new Promise((r) => setTimeout(r, 0))
  }
  out.byte(0x3b)
  return new Blob([out.buf.slice(0, out.len)], { type: 'image/gif' })
}
