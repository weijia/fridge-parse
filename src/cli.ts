import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { parsePhoto } from './service.js'
import { assertVlmConfigured } from './config.js'

/**
 * 命令行形态：没有常驻服务时也能用。
 *   node dist/cli.js photo.jpg > import.json
 */
async function main(): Promise<void> {
  const target = process.argv[2]
  if (!target) {
    console.error('用法：fridge-parse <图片路径>')
    process.exit(2)
  }
  assertVlmConfigured()

  const ext = path.extname(target).toLowerCase()
  const mime =
    ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : ext === '.heic' ? 'image/heic' : 'image/jpeg'

  const buffer = await readFile(target)
  const result = await parsePhoto(buffer, mime)
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`)
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
})
