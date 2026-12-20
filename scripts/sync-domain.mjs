import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import path from 'node:path'
import process from 'node:process'

/**
 * 把 onenav 里的领域层（数据模型 + 导入校验）同步到 src/domain/。
 *
 * 为什么是「复制」而不是「引用」：
 *  - Docker 构建上下文只有本仓库，GitHub Actions 里拿不到同级的 ../onenav；
 *  - 但校验规则必须只有一份真相，所以这里做「生成 + 校验哈希」：
 *    复制时写入源文件 sha256，test/domain-sync.test.ts 会在本机有 ../onenav 时比对，
 *    发现漂移就报错，提醒重新 npm run sync:domain。
 */
const SRC = process.env.ONENAV_SRC
  ? path.resolve(process.env.ONENAV_SRC)
  : path.resolve(process.cwd(), '..', 'onenav', 'src', 'lib')
const OUT = path.resolve(process.cwd(), 'src', 'domain')
const FILES = ['fridge-model.ts', 'fridge-import.ts']

function shortHash(text) {
  return createHash('sha256').update(text).digest('hex').slice(0, 12)
}

function header(file, hash) {
  return [
    `// ⚠️ 自动同步，请勿手改：来自 onenav/src/lib/${file}`,
    `// source-sha256:${hash}`,
    '// 重新同步：npm run sync:domain（需要本机存在 ../onenav）',
    '',
    '',
  ].join('\n')
}

async function main() {
  await mkdir(OUT, { recursive: true })
  for (const file of FILES) {
    const raw = await readFile(path.join(SRC, file), 'utf8')
    const body = raw.replace(/\r\n/g, '\n')
    await writeFile(path.join(OUT, file), header(file, shortHash(body)) + body, 'utf8')
    console.log(`synced ${file} (${shortHash(body)})`)
  }
}

main().catch((err) => {
  console.error('sync-domain failed:', err.message)
  process.exit(1)
})
