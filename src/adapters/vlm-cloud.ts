import { config } from '../config.js'

/**
 * OpenAI 兼容的视觉聊天客户端。
 * 换供应商（豆包方舟 / 通义 / 本地 Ollama / vLLM）只改 baseUrl + model，协议不变。
 */
export interface VisionRequest {
  imageDataUrls: string[]
  system: string
  user: string
}

export async function callVision(req: VisionRequest): Promise<string> {
  const url = `${config.vlm.baseUrl.replace(/\/+$/, '')}/chat/completions`
  const content = [
    ...req.imageDataUrls.map((url) => ({ type: 'image_url', image_url: { url } })),
    { type: 'text', text: req.user },
  ]

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), config.vlm.timeoutMs)
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${config.vlm.apiKey}`,
      },
      body: JSON.stringify({
        model: config.vlm.model,
        temperature: 0,
        messages: [
          { role: 'system', content: req.system },
          { role: 'user', content },
        ],
        // 支持 json_object 的供应商会在这里开约束解码；不支持也不影响下面的容错解析
        response_format: { type: 'json_object' },
      }),
      signal: controller.signal,
    })

    if (!res.ok) {
      const body = await res.text().catch(() => '')
      throw new Error(`VLM 返回 ${res.status}：${body.slice(0, 300)}`)
    }

    const data = (await res.json()) as {
      choices?: { message?: { content?: string } }[]
    }
    const text = data.choices?.[0]?.message?.content
    if (!text) throw new Error('VLM 返回为空')
    return text
  } finally {
    clearTimeout(timer)
  }
}
