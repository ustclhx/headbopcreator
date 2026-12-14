import { decode as decodePng } from 'fast-png'
import { decode as decodeJpeg } from 'jpeg-js'
import { HEADBOP_PHOTO_MAX_SIDE } from './models.ts'

export type PhotoDecodeResult =
  | { ok: true; mime: 'image/png' | 'image/jpeg'; width: number; height: number }
  | { ok: false; reason: 'format' | 'dimensions' }

const MAX_PIXELS = HEADBOP_PHOTO_MAX_SIDE * HEADBOP_PHOTO_MAX_SIDE

function isPng(bytes: Uint8Array) {
  return (
    bytes.length >= 24 &&
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => bytes[i] === v) &&
    String.fromCharCode(...bytes.subarray(12, 16)) === 'IHDR'
  )
}

const isJpeg = (bytes: Uint8Array) =>
  bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff

const fits = (width: number, height: number) =>
  width > 0 && height > 0 && width <= HEADBOP_PHOTO_MAX_SIDE && height <= HEADBOP_PHOTO_MAX_SIDE

/**
 * 把整张照片实际解码一遍：只认 PNG 与 JPEG，文件头对、内容坏（截断、伪装）的一律算格式不对；
 * 解码前先看声明的尺寸，超过每边上限不解码，防止小文件声明巨大画面占满内存。
 */
export function decodePhoto(bytes: Uint8Array): PhotoDecodeResult {
  try {
    if (isPng(bytes)) {
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
      if (!fits(view.getUint32(16), view.getUint32(20))) return { ok: false, reason: 'dimensions' }
      const image = decodePng(bytes, { checkCrc: true })
      // 截断的图像数据解压后长度不够：按格式不对处理
      const expected = (image.width * image.height * image.channels * image.depth) / 8
      if (!fits(image.width, image.height) || image.data.byteLength < expected)
        return { ok: false, reason: 'format' }
      return { ok: true, mime: 'image/png', width: image.width, height: image.height }
    }
    if (isJpeg(bytes)) {
      const image = decodeJpeg(bytes, {
        useTArray: true,
        tolerantDecoding: false,
        maxResolutionInMP: MAX_PIXELS / 1_000_000,
        maxMemoryUsageInMB: 64,
      })
      if (!fits(image.width, image.height)) return { ok: false, reason: 'dimensions' }
      return { ok: true, mime: 'image/jpeg', width: image.width, height: image.height }
    }
    return { ok: false, reason: 'format' }
  } catch (error) {
    // jpeg-js 在解码前发现画面超限时抛这条
    if (error instanceof Error && /maxResolutionInMP/.test(error.message))
      return { ok: false, reason: 'dimensions' }
    return { ok: false, reason: 'format' }
  }
}
