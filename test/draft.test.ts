import { describe, expect, it } from 'vitest'
import { buildImport, cleanQty, sanitizeItems } from '../src/pipeline/draft.js'

describe('cleanQty：金额绝对不能进 qty', () => {
  it('整数与 .5 通过', () => {
    expect(cleanQty(2)).toBe(2)
    expect(cleanQty('3')).toBe(3)
    expect(cleanQty(0.5)).toBe(0.5)
  })

  it('两位小数的金额全部丢弃', () => {
    expect(cleanQty(29.9)).toBeUndefined()
    expect(cleanQty('29.90')).toBeUndefined()
    expect(cleanQty(12.99)).toBeUndefined()
    expect(cleanQty(199)).toBe(199)
  })

  it('超范围与非法值丢弃', () => {
    expect(cleanQty(0)).toBeUndefined()
    expect(cleanQty(-2)).toBeUndefined()
    expect(cleanQty(1200)).toBeUndefined()
    expect(cleanQty('两盒')).toBeUndefined()
    expect(cleanQty(null)).toBeUndefined()
  })
})

describe('sanitizeItems', () => {
  it('清洗名称、去重、丢掉空名', () => {
    const out = sanitizeItems([
      { name: '* 鲜牛奶 250ml' },
      { name: '鲜牛奶 250ml' },
      { name: '   ' },
      { name: '西兰花', unit: '颗', category: '蔬菜' },
    ])
    expect(out).toHaveLength(2)
    expect(out[0]?.name).toBe('鲜牛奶 250ml')
    expect(out[1]?.name).toBe('西兰花')
  })

  it('非法单位不保留，交给校验器补默认', () => {
    const out = sanitizeItems([{ name: '鸡蛋', unit: '大盒装' }])
    expect(out[0]?.unit).toBeUndefined()
  })

  it('非法日期不保留', () => {
    const out = sanitizeItems([{ name: '酸奶', expiresAt: '2026/12/25' }])
    expect(out[0]?.expiresAt).toBeUndefined()
  })
})

describe('buildImport：复用 onenav 校验器', () => {
  it('正常输出可通过 fridge-import/v1 校验', () => {
    const result = buildImport(
      [
        { name: '鲜牛奶', qty: 2, unit: '盒', category: 'dairy' },
        { name: '西兰花', qty: 1, unit: '颗', category: 'vegetable' },
      ],
      '测试',
    )
    expect(result.accepted).toBe(2)
    const payload = result.import as { version: string; items: { name: string; source: string }[] }
    expect(payload.version).toBe('fridge-import/v1')
    expect(payload.items[0]?.source).toBe('测试')
  })

  it('脏草稿也产出合法 JSON，且把 warning 带出来', () => {
    const result = buildImport([{ name: '鸡蛋', qty: '两盒' as unknown as number }], '测试')
    expect(result.accepted).toBe(1)
    expect(result.warnings.some((w) => w.includes('qty'))).toBe(true)
  })

  it('空草稿不崩，返回空 items', () => {
    const result = buildImport([])
    const payload = result.import as { items: unknown[] }
    expect(payload.items).toHaveLength(0)
    expect(result.accepted).toBe(0)
  })
})
