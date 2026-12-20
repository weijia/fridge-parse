import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

let dir = ''
let store: typeof import('../src/store.js')

beforeAll(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'fridge-cache-'))
  process.env.CACHE_DIR = dir
  process.env.CACHE_DAYS = '30'
  store = await import('../src/store.js')
})

afterAll(async () => {
  await rm(dir, { recursive: true, force: true })
})

describe('结果缓存', () => {
  it('写进去能取出来', async () => {
    await store.putCached('abc123', { hello: 'world' })
    const got = await store.getCached<{ hello: string }>('abc123')
    expect(got?.hello).toBe('world')
  })

  it('不存在的 key 返回 null', async () => {
    expect(await store.getCached('nope')).toBeNull()
  })

  it('key 里的非十六进制字符被忽略，不会逃出缓存目录', async () => {
    await store.putCached('../../etc/passwd', { safe: true })
    expect(await store.getCached('etcpasswd')).toEqual({ safe: true })
  })
})
