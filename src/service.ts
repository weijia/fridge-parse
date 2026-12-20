import { config } from './config.js'
import { prepare, sliceSegments } from './pipeline/preflight.js'
import { parseImage, type DraftItem } from './pipeline/vlm.js'
import { buildImport } from './pipeline/draft.js'
import { getCached, putCached } from './store.js'

export interface ParseMeta {
  route: 'vlm'
  model: string
  segments: number
  accepted: number
  rejected: number
  cached: boolean
  elapsedMs: number
  warnings: string[]
}

export interface ParseResult {
  import: unknown
  meta: ParseMeta
}

/**
 * 编排：归一化 → 查缓存 → （必要时）切段 → 逐段调 VLM → 清洗 → 过校验器。
 * 任何一步的局部失败都降级成 warnings，不抛给调用方（鉴权/格式错误除外）。
 */
export async function parsePhoto(input: Buffer, mime: string): Promise<ParseResult> {
  const startedAt = Date.now()
  const prepared = await prepare(input, mime)

  const cached = await getCached<ParseResult>(prepared.sha256)
  if (cached) {
    return { import: cached.import, meta: { ...cached.meta, cached: true, elapsedMs: Date.now() - startedAt } }
  }

  const slices = await sliceSegments(prepared)
  const drafts: DraftItem[] = []
  const warnings: string[] = []

  for (const [index, slice] of slices.entries()) {
    try {
      drafts.push(...(await parseImage(slice)))
    } catch (err) {
      // 长截图中间某段失败，保留其余段的结果，别整单丢弃
      warnings.push(`第 ${index + 1}/${slices.length} 段识别失败：${(err as Error).message}`)
    }
  }

  if (drafts.length === 0 && warnings.length > 0) {
    throw new Error(`全部 ${slices.length} 段识别失败：${warnings[0]}`)
  }

  const built = buildImport(drafts)
  const result: ParseResult = {
    import: built.import,
    meta: {
      route: 'vlm',
      model: config.vlm.model,
      segments: slices.length,
      accepted: built.accepted,
      rejected: built.rejected,
      cached: false,
      elapsedMs: Date.now() - startedAt,
      warnings: [...warnings, ...built.warnings],
    },
  }

  if (built.accepted > 0) await putCached(prepared.sha256, result)
  return result
}
