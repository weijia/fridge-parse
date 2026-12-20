import Fastify from 'fastify'
import multipart from '@fastify/multipart'
import { config } from './config.js'
import { parseRoutes } from './routes/parse.js'
import { HttpError } from './errors.js'

export function buildServer() {
  const app = Fastify({
    logger: false,
    bodyLimit: config.maxUploadMB * 1024 * 1024 + 1024 * 1024,
  })

  app.register(multipart, {
    limits: {
      fileSize: config.maxUploadMB * 1024 * 1024,
      files: 1,
      fields: 4,
    },
  })

  app.get('/healthz', async () => ({ ok: true, model: config.vlm.model || null }))

  // 可选鉴权：设了 API_TOKEN 才生效，方便内网裸跑
  app.addHook('onRequest', async (request) => {
    if (!config.apiToken) return
    if (request.url === '/healthz') return
    const token = request.headers['x-api-token']
    if (token !== config.apiToken) throw new HttpError(401, '缺少或错误的 x-api-token')
  })

  // 极简限流：单 IP 每分钟 N 次，进程内计数，够用于单机部署
  const hits = new Map<string, { count: number; resetAt: number }>()
  app.addHook('onRequest', async (request) => {
    if (request.url === '/healthz') return
    const now = Date.now()
    const key = request.ip
    const slot = hits.get(key)
    if (!slot || now > slot.resetAt) {
      hits.set(key, { count: 1, resetAt: now + 60_000 })
      return
    }
    slot.count += 1
    if (slot.count > config.ratePerMinute) {
      throw new HttpError(429, `超过每分钟 ${config.ratePerMinute} 次限制`)
    }
  })

  app.register(parseRoutes)

  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof HttpError) {
      return reply.code(error.status).send({ error: error.message })
    }
    const status = (error as { statusCode?: number }).statusCode ?? 500
    // 模型侧/网络侧失败统一降成 502，让调用方知道「不是你的请求有问题」
    const code = status >= 400 && status < 500 ? status : 502
    return reply.code(code).send({ error: (error as Error).message })
  })

  return app
}

async function main(): Promise<void> {
  const app = buildServer()
  await app.listen({ host: config.host, port: config.port })
  console.log(JSON.stringify({ at: new Date().toISOString(), event: 'listening', port: config.port }))
}

const isMain = process.argv[1]?.replace(/\\/g, '/').endsWith('/dist/server.js') === true
if (isMain) {
  main().catch((err) => {
    console.error(err)
    process.exit(1)
  })
}
