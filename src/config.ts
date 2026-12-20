/**
 * 运行时配置：全部来自环境变量，缺省值面向本地/容器直接跑通。
 * 注意：VLM_MODEL 没有缺省值 —— 不同供应商的模型名不通用，宁可启动时报错也不要猜。
 */
function num(value: string | undefined, fallback: number): number {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? n : fallback
}

export const config = {
  host: process.env.HOST ?? '0.0.0.0',
  port: num(process.env.PORT, 8080),

  /** 单张图上限（MB），超过直接 413，不送模型 */
  maxUploadMB: num(process.env.MAX_UPLOAD_MB, 8),
  /** 送模型前把长边压到这个像素；再大只会烧 token 不会更准 */
  maxEdge: num(process.env.MAX_EDGE, 2048),
  /** 长图切段阈值：高 / 宽 超过这个比例就切段识别 */
  splitRatio: num(process.env.SPLIT_RATIO, 2.6),
  /** 最多切几段，防止超长截图把成本打穿 */
  maxSegments: num(process.env.MAX_SEGMENTS, 4),

  /** 缓存原始结果的天数；0 表示不缓存 */
  cacheDays: num(process.env.CACHE_DAYS, 30),
  cacheDir: process.env.CACHE_DIR ?? 'data/cache',

  /** 可选：设置后所有 /v1 接口都要带 x-api-token 头 */
  apiToken: process.env.API_TOKEN ?? '',
  /** 单 IP 每分钟请求上限 */
  ratePerMinute: num(process.env.RATE_PER_MINUTE, 30),

  vlm: {
    baseUrl: process.env.VLM_BASE_URL ?? 'https://ark.cn-beijing.volces.com/api/v3',
    apiKey: process.env.VLM_API_KEY ?? '',
    model: process.env.VLM_MODEL ?? '',
    timeoutMs: num(process.env.VLM_TIMEOUT_MS, 60_000),
  },
} as const

export function assertVlmConfigured(): void {
  const missing: string[] = []
  if (!config.vlm.apiKey) missing.push('VLM_API_KEY')
  if (!config.vlm.model) missing.push('VLM_MODEL')
  if (missing.length > 0) {
    throw new Error(
      `缺少环境变量 ${missing.join(' / ')}。示例：VLM_BASE_URL=https://ark.cn-beijing.volces.com/api/v3 VLM_MODEL=<你的视觉模型名> VLM_API_KEY=<key>`,
    )
  }
}
