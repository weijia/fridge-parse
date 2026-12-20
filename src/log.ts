/**
 * 结构化日志：一行一个 JSON，只记元数据。
 * 硬约束：不记录原图、不记录 base64、不记录原始文件名（文件名常含个人信息）。
 */
export interface RequestLog {
  at: string
  sha256: string
  route: 'vlm'
  model: string
  segments: number
  accepted: number
  rejected: number
  cached: boolean
  elapsedMs: number
  warnings: number
  error?: string
}

export function logRequest(entry: RequestLog): void {
  console.log(JSON.stringify(entry))
}
