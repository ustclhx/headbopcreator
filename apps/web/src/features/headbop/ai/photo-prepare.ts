import { AiRequestError } from './client.ts'
import { HEADBOP_PHOTO_MAX_SIDE } from './models.ts'

/**
 * 上传前在浏览器里把照片重画成 JPEG：每边缩到服务端上限以内，WebP 等格式也变成服务端能整张解码的 JPEG，
 * 顺带去掉拍摄地点等 EXIF 信息。浏览器打不开的文件（伪装成图片的其他内容）按格式不对报错，不上传。
 */
export async function preparePhotoForUpload(photo: Blob): Promise<File> {
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(photo)
  } catch {
    throw new AiRequestError('FILE_TYPE_NOT_ALLOWED', '', 422)
  }
  try {
    const scale = Math.min(1, HEADBOP_PHOTO_MAX_SIDE / Math.max(bitmap.width, bitmap.height))
    const width = Math.max(1, Math.round(bitmap.width * scale))
    const height = Math.max(1, Math.round(bitmap.height * scale))
    const canvas = new OffscreenCanvas(width, height)
    const context = canvas.getContext('2d')
    if (!context) throw new AiRequestError('FILE_TYPE_NOT_ALLOWED', '', 422)
    // 透明区域铺白底，JPEG 里不会变黑
    context.fillStyle = '#fff'
    context.fillRect(0, 0, width, height)
    context.drawImage(bitmap, 0, 0, width, height)
    const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.92 })
    return new File([blob], 'photo.jpg', { type: 'image/jpeg' })
  } finally {
    bitmap.close()
  }
}
