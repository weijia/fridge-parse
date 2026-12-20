import { parseFridgeImport, FRIDGE_IMPORT_VERSION } from '../domain/fridge-import.js'
import type { DraftItem } from './vlm.js'

export interface SanitizedItem {
  name: string
  qty?: number
  unit?: string
  category?: string
  expiresAt?: string
  note?: string
}

export interface DraftResult {
  /** 一定存在、可直接粘进冰箱导入框的对象 */
  import: unknown
  accepted: number
  rejected: number
  warnings: string[]
}

/** 中文量词白名单：不在里的不猜，交给校验器补默认「份」 */
const UNITS = new Set([
  '份', '个', '盒', '袋', '瓶', '包', '斤', '克', '千克', '升', '毫升',
  '只', '枚', '根', '颗', '把', '块', '条', '罐', '桶', '提', '箱', '片', '串', '扎',
])

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

function cleanName(raw: unknown): string {
  if (typeof raw !== 'string') return ''
  return raw
    .trim()
    .replace(/^[\s*·•\-–—>]+/, '')
    .replace(/\s+/g, ' ')
    .slice(0, 40)
    .trim()
}

/**
 * 数量清洗（本任务的头号错误来源）：
 *  - 只接受 0.5 的整数倍、1～999；
 *  - 带两位小数的（29.90 这类金额）、超大数、负数一律丢弃；
 *  - 丢弃比瞎填安全：校验器会按 1 处理并给 warning，用户能看见并改。
 */
export function cleanQty(raw: unknown): number | undefined {
  const n = typeof raw === 'number' ? raw : typeof raw === 'string' ? Number(raw.trim()) : Number.NaN
  if (!Number.isFinite(n)) return undefined
  if (n < 0.5 || n > 999) return undefined
  if (Math.abs(n * 2 - Math.round(n * 2)) > 1e-9) return undefined
  return n
}

function cleanUnit(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined
  const unit = raw.trim()
  return UNITS.has(unit) ? unit : undefined
}

function cleanDate(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined
  const s = raw.trim().slice(0, 10)
  return DATE_RE.test(s) ? s : undefined
}

export function sanitizeItems(items: DraftItem[]): SanitizedItem[] {
  const seen = new Set<string>()
  const out: SanitizedItem[] = []

  for (const item of items) {
    const name = cleanName(item?.name)
    if (!name) continue
    const key = name.replace(/\s+/g, '').toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)

    const sanitized: SanitizedItem = { name }
    const qty = cleanQty(item?.qty)
    if (qty !== undefined) sanitized.qty = qty

    const unit = cleanUnit(item?.unit)
    if (unit) sanitized.unit = unit

    if (typeof item?.category === 'string' && item.category.trim()) {
      sanitized.category = item.category.trim()
    }

    const expiresAt = cleanDate(item?.expiresAt)
    if (expiresAt) sanitized.expiresAt = expiresAt

    out.push(sanitized)
  }

  return out
}

/** 草稿 → fridge-import/v1 → 过 onenav 的校验器（唯一真相） */
export function buildImport(draft: DraftItem[], source = '照片解析'): DraftResult {
  const sanitized = sanitizeItems(draft)
  const payload = {
    version: FRIDGE_IMPORT_VERSION,
    items: sanitized.map((item) => ({ ...item, source })),
  }

  const result = parseFridgeImport(JSON.stringify(payload))

  if (!result.ok) {
    return {
      import: { version: FRIDGE_IMPORT_VERSION, items: [] },
      accepted: 0,
      rejected: sanitized.length,
      warnings: result.errors,
    }
  }

  return {
    import: payload,
    accepted: result.items.length,
    rejected: Math.max(0, sanitized.length - result.items.length),
    warnings: result.warnings,
  }
}
