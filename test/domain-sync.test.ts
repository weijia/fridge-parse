import { readFile, stat } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import path from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * 领域层一致性检查：
 * src/domain/* 是从 onenav 复制来的（见 scripts/sync-domain.mjs）。
 * 本机存在 ../onenav 时，比对其真实 sha256 与文件头记录是否一致；
 * 不一致说明 onenav 改了校验规则而这里没同步 —— CI 里没有 ../onenav，自动跳过。
 */
const ONENAV_LIB = path.resolve(process.cwd(), '..', 'onenav', 'src', 'lib')
const FILES = ['fridge-model.ts', 'fridge-import.ts']

async function exists(p: string): Promise<boolean> {
  try {
    await stat(p)
    return true
  } catch {
    return false
  }
}

describe('domain 与 onenav 同步', () => {
  it('本机存在 onenav 时，校验 source-sha256 一致', async () => {
    if (!(await exists(ONENAV_LIB))) {
      console.warn(`跳过：未找到 ${ONENAV_LIB}`)
      return
    }

    for (const file of FILES) {
      const vendored = await readFile(path.join('src', 'domain', file), 'utf8')
      const declared = vendored.match(/source-sha256:([a-f0-9]{12})/)?.[1]
      expect(declared, `${file} 缺少 source-sha256 头`).toBeTruthy()

      const upstream = (await readFile(path.join(ONENAV_LIB, file), 'utf8')).replace(/\r\n/g, '\n')
      const actual = createHash('sha256').update(upstream).digest('hex').slice(0, 12)
      expect(declared, `${file} 与 onenav 不一致，请跑 npm run sync:domain`).toBe(actual)
    }
  })
})
