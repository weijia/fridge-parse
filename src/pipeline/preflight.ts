import { createHash } from 'node:crypto'
import sharp from 'sharp'
import { config } from '../config.js'
import { HttpError } from '../errors.js'

export interface Prepared {
  /** 归一化后的 JPEG（EXIF 已纠正、长边已压缩），后续一切都基于它 */
  buffer: Buffer
  mime: string
  width: number
  height: number
  /** 归一化图的哈希：同一张图重拍/重传会命中同一个 key */
  sha256: string
  /** 需要的切段数（1 表示不切） */
  segments: number
}

const ALLOWED_MIME = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
  'image/avif',
])

/** sharp 嗅探出来的真实格式白名单，用于兜住 octet-stream 这类客户端 */
const ALLOWED_FORMAT = new Set(['jpeg', 'jpg', 'png', 'webp', 'heif', 'avif'])

export function planSegments(width: number, height: number): number {
  if (width <= 0 || height <= 0) return 1
  const ratio = height / width
  if (ratio <= config.splitRatio) return 1
  const estimated = Math.ceil(ratio / (config.splitRatio * 0.85))
  return Math.min(config.maxSegments, Math.max(2, estimated))
}

/** 校验 + 归一化。所有失败都在这里抛出，不进入模型调用（省钱） */
export async function prepare(input: Buffer, mime: string): Promise<Prepared> {
  if (input.byteLength === 0) throw new HttpError(400, '图片内容为空')

  const maxBytes = config.maxUploadMB * 1024 * 1024
  if (input.byteLength > maxBytes) {
    throw new HttpError(413, `图片超过 ${config.maxUploadMB}MB 上限`)
  }

  const normalizedMime = (mime || '').toLowerCase().split(';')[0].trim()
  let pipeline = sharp(input, { failOn: 'none', limitInputPixels: 120_000_000 })
  let meta: Awaited<ReturnType<typeof pipeline.metadata>>
  try {
    meta = await pipeline.metadata()
  } catch {
    throw new HttpError(415, `不是可识别的图片，或格式不支持（声明为 ${normalizedMime || '未知'}）`)
  }

  // 先看声明的 mime，不可信/缺失时再按真实内容嗅探（很多客户端传 octet-stream）
  if (!ALLOWED_MIME.has(normalizedMime) && !ALLOWED_FORMAT.has(meta.format ?? '')) {
    throw new HttpError(415, `不支持的图片格式：${normalizedMime || meta.format || '(未知)'}`)
  }

  const width = meta.width ?? 0
  const height = meta.height ?? 0
  if (width === 0 || height === 0) throw new HttpError(400, '读不出图片尺寸，可能不是有效图片')

  pipeline = pipeline.rotate()
  const longEdge = Math.max(width, height)
  if (longEdge > config.maxEdge) {
    pipeline = pipeline.resize({
      width: width >= height ? config.maxEdge : undefined,
      height: height > width ? config.maxEdge : undefined,
      fit: 'inside',
      withoutEnlargement: true,
    })
  }

  const buffer = await pipeline.jpeg({ quality: 88, mozjpeg: true }).toBuffer()
  const after = await sharp(buffer).metadata()
  const outWidth = after.width ?? width
  const outHeight = after.height ?? height

  return {
    buffer,
    mime: 'image/jpeg',
    width: outWidth,
    height: outHeight,
    sha256: createHash('sha256').update(buffer).digest('hex'),
    segments: planSegments(outWidth, outHeight),
  }
}

/**
 * 长截图切段：每段带一点纵向重叠，避免商品行正好被切在接缝上。
 * segments = 1 时原样返回。
 */
export async function sliceSegments(prepared: Prepared): Promise<Buffer[]> {
  if (prepared.segments <= 1) return [prepared.buffer]

  const count = prepared.segments
  const overlap = Math.round(prepared.height * 0.04)
  const base = Math.ceil(prepared.height / count)
  const slices: Buffer[] = []

  for (let i = 0; i < count; i += 1) {
    const top = Math.max(0, i * base - (i === 0 ? 0 : overlap))
    const bottom = Math.min(prepared.height, (i + 1) * base + overlap)
    const height = bottom - top
    if (height <= 8) continue
    const buf = await sharp(prepared.buffer)
      .extract({ left: 0, top, width: prepared.width, height })
      .jpeg({ quality: 88, mozjpeg: true })
      .toBuffer()
    slices.push(buf)
  }
  return slices.length > 0 ? slices : [prepared.buffer]
}

export function toDataUrl(buffer: Buffer, mime = 'image/jpeg'): string {
  return `data:${mime};base64,${buffer.toString('base64')}`
}
