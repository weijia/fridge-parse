/** 带 HTTP 状态码的业务错误：路由层统一翻译成响应体 */
export class HttpError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
    this.name = 'HttpError'
  }
}
