import { callVision } from '../adapters/vlm-cloud.js'
import { toDataUrl } from './preflight.js'

/** 模型吐出来的原始草稿，未经清洗；清洗与校验在 draft.ts */
export interface DraftItem {
  name?: unknown
  qty?: unknown
  unit?: unknown
  category?: unknown
  expiresAt?: unknown
  note?: unknown
}

const CATEGORY_ENUM = [
  'vegetable',
  'fruit',
  'dairy',
  'meat',
  'frozen',
  'cooked',
  'egg',
  'drink',
  'sauce',
  'other',
]

const SYSTEM_PROMPT = [
  '你是「电子冰箱」的录入助手。看图，把图里能吃或能喝的东西逐条列出来。',
  '只输出 JSON，不要解释、不要 Markdown、不要代码块围栏。',
  '输出结构：{"items":[{"name":"鲜牛奶","qty":2,"unit":"盒","category":"dairy","expiresAt":"2026-12-25"}]}',
  `category 只能取这十个值之一：${CATEGORY_ENUM.join(' / ')}；拿不准就填 other。`,
  'name 用中文通用名，不带品牌前缀和促销词，最多 20 字。',
  'qty 只填件数（整数，例如 2 盒、1 袋）。绝对不要把金额、单价、小计、重量、毫升数填进 qty；看不到明确件数就省略 qty。',
  'unit 用中文量词：个 / 盒 / 袋 / 瓶 / 包 / 斤 / 份 / 罐 / 根 / 颗。',
  'expiresAt 只在图上印着保质期或到期日时给，格式 YYYY-MM-DD；看不清就省略，不要猜。',
  '看不清的商品不要编造；同一商品只出现一次。',
].join('\n')

const USER_PROMPT =
  '识别这张图里的食品/饮料，按 system 约定的 JSON 格式输出。图里没有食物就返回 {"items":[]}。'

/** 从模型文本里抠出第一个 JSON 对象：兼容 ```json 围栏、前后多余解释 */
export function extractJson(text: string): unknown {
  const trimmed = text.trim()
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const candidate = fenced ? fenced[1] : trimmed
  const start = candidate.indexOf('{')
  const end = candidate.lastIndexOf('}')
  if (start < 0 || end <= start) throw new Error('模型输出里找不到 JSON 对象')
  return JSON.parse(candidate.slice(start, end + 1))
}

export async function parseImage(buffer: Buffer): Promise<DraftItem[]> {
  const text = await callVision({
    imageDataUrls: [toDataUrl(buffer)],
    system: SYSTEM_PROMPT,
    user: USER_PROMPT,
  })
  const data = extractJson(text) as { items?: unknown }
  if (!Array.isArray(data.items)) return []
  return data.items.filter((x): x is DraftItem => typeof x === 'object' && x !== null) as DraftItem[]
}
