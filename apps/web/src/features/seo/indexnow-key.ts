/**
 * 请求日志与错误上报里的路径：形如 `/<密钥>.txt` 的地址（含大小写、百分号编码、语言前缀与尾斜杠变体，
 * 不论是否为当前密钥）一律记作 `/{key}.txt`；`/indexnow.txt` 与其他路径原样返回。
 */
export function requestLogPath(path: string): string {
  let decoded = path
  try {
    decoded = decodeURIComponent(path)
  } catch {
    // 非法编码按原文判断
  }
  const name = /^(?:\/[^/]+)?\/([a-z0-9-]{8,128})\.txt\/*$/i.exec(decoded)?.[1]
  return name && name.toLowerCase() !== 'indexnow' ? '/{key}.txt' : path
}
