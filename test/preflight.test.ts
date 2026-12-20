import sharp from 'sharp'
import { describe, expect, it } from 'vitest'
import { planSegments, prepare, sliceSegments } from '../src/pipeline/preflight.js'

async function makeImage(width: number, height: number): Promise<Buffer> {
  return sharp({
    create: { width, height, channels: 3, background: { r: 240, g: 240, b: 240 } },
  })
    .png()
    .toBuffer()
}

describe('planSegments', () => {
  it('普通比例不切', () => {
    expect(planSegments(1000, 1200)).toBe(1)
  })

  it('长截图切多段，且有上限', () => {
    expect(planSegments(800, 3200)).toBeGreaterThanOrEqual(2)
    expect(planSegments(400, 12000)).toBeLessThanOrEqual(4)
  })
})

describe('prepare', () => {
  it('长边压到上限内并统一成 jpeg', async () => {
    const buf = await makeImage(4000, 3000)
    const prepared = await prepare(buf, 'image/png')
    expect(Math.max(prepared.width, prepared.height)).toBe(2048)
    expect(prepared.mime).toBe('image/jpeg')
    expect(prepared.buffer.subarray(0, 2).toString('hex')).toBe('ffd8')
  })

  it('同一张图两次归一化得到同一个 sha256（缓存 key 稳定）', async () => {
    const buf = await makeImage(1200, 900)
    const a = await prepare(buf, 'image/png')
    const b = await prepare(buf, 'image/png')
    expect(a.sha256).toBe(b.sha256)
    expect(a.sha256).toHaveLength(64)
  })

  it('拒绝不支持的类型与空图', async () => {
    await expect(prepare(Buffer.from('hello'), 'text/plain')).rejects.toThrow(/不支持/)
    await expect(prepare(Buffer.alloc(0), 'image/jpeg')).rejects.toThrow(/为空/)
  })
})

describe('sliceSegments', () => {
  it('按 segments 切出多段，且都非空', async () => {
    const buffer = await makeImage(600, 1800)
    const prepared = { buffer, mime: 'image/jpeg', width: 600, height: 1800, sha256: 'x', segments: 3 }
    const slices = await sliceSegments(prepared)
    expect(slices).toHaveLength(3)
    for (const slice of slices) {
      const meta = await sharp(slice).metadata()
      expect(meta.height).toBeGreaterThan(0)
    }
  })

  it('segments = 1 时原样返回', async () => {
    const buffer = await makeImage(600, 600)
    const prepared = { buffer, mime: 'image/jpeg', width: 600, height: 600, sha256: 'x', segments: 1 }
    const slices = await sliceSegments(prepared)
    expect(slices).toHaveLength(1)
    expect(slices[0]).toBe(buffer)
  })
})
