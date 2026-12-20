import type { FastifyInstance } from 'fastify'
import { HttpError } from '../errors.js'
import { parsePhoto } from '../service.js'
import { logRequest } from '../log.js'
import { config } from '../config.js'

export async function parseRoutes(app: FastifyInstance): Promise<void> {
  app.post('/v1/fridge/parse', async (request, reply) => {
    const file = await request.file()
    if (!file) throw new HttpError(400, '缺少 file 字段（multipart/form-data）')

    const buffer = await file.toBuffer()
    const result = await parsePhoto(buffer, file.mimetype)

    logRequest({
      at: new Date().toISOString(),
      sha256: '-',
      route: result.meta.route,
      model: result.meta.model === '' ? '-' : result.meta.model,
      segments: result.meta.segments,
      accepted: result.meta.accepted,
      rejected: result.meta.rejected,
      cached: result.meta.cached,
      elapsedMs: result.meta.elapsedMs,
      warnings: result.meta.warnings.length,
    })

    if (result.meta.accepted === 0) {
      reply.code(422)
    }
    return result
  })

  app.get('/v1/config', async () => ({
    maxUploadMB: config.maxUploadMB,
    maxEdge: config.maxEdge,
    splitRatio: config.splitRatio,
    maxSegments: config.maxSegments,
    cacheDays: config.cacheDays,
    model: config.vlm.model || null,
  }))
}
