import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { config } from './config.js'

/**
 * 结果缓存：key = 归一化图片的 sha256，落成一个 JSON 文件。
 * 不用 sqlite 是刻意的 —— 这里只有「按 key 取、带 TTL」，文件足够，
 * 还能少一个原生依赖（镜像更小、构建更快）。
 */
export interface CacheEntry<T> {
  createdAt: number
  value: T
}

function fileOf(key: string): string {
  const safe = key.replace(/[^a-f0-9]/gi, '').slice(0, 64)
  return path.join(config.cacheDir, `${safe}.json`)
}

export async function getCached<T>(key: string): Promise<T | null> {
  if (config.cacheDays <= 0) return null
  try {
    const raw = await readFile(fileOf(key), 'utf8')
    const entry = JSON.parse(raw) as CacheEntry<T>
    const ageMs = Date.now() - entry.createdAt
    if (!Number.isFinite(entry.createdAt) || ageMs > config.cacheDays * 86_400_000) return null
    return entry.value
  } catch {
    return null
  }
}

export async function putCached<T>(key: string, value: T): Promise<void> {
  if (config.cacheDays <= 0) return
  try {
    await mkdir(config.cacheDir, { recursive: true })
    const entry: CacheEntry<T> = { createdAt: Date.now(), value }
    await writeFile(fileOf(key), JSON.stringify(entry), 'utf8')
  } catch {
    // 缓存失败不影响主流程
  }
}
