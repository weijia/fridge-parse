# fridge-parse

把「订单截图 / 小票 / 商品包装 / 冰箱实拍」解析成 **`fridge-import/v1`** JSON 的最小 HTTP 服务，输出可直接粘进 [OneNav 电子冰箱](https://weijia.github.io/onenav/apps/fridge/index.html) 的导入框。

- 输入：一张图（jpg / png / webp / heic / avif，≤8MB）
- 输出：`{ import, meta }`，`import` 就是冰箱要的 JSON
- 校验：直接复用 OneNav 的 `parseFridgeImport()`，**格式只有一份真相**（见下文「领域层同步」）

## 快速开始

```bash
npm ci
cp .env.example .env      # 填 VLM_BASE_URL / VLM_MODEL / VLM_API_KEY
npm run dev               # http://127.0.0.1:8080
```

```bash
curl -s -X POST http://127.0.0.1:8080/v1/fridge/parse \
  -F "file=@order.png" | jq .import
```

命令行形态（不想起服务时）：

```bash
node dist/cli.js order.png > import.json
```

## 接口

`POST /v1/fridge/parse`（multipart/form-data，字段名 `file`）

```json
{
  "import": {
    "version": "fridge-import/v1",
    "items": [
      { "name": "鲜牛奶", "qty": 2, "unit": "盒", "category": "dairy", "source": "照片解析" }
    ]
  },
  "meta": {
    "route": "vlm",
    "model": "doubao-vision-xxx",
    "segments": 1,
    "accepted": 1,
    "rejected": 0,
    "cached": false,
    "elapsedMs": 4210,
    "warnings": []
  }
}
```

状态码约定：

| 码 | 含义 |
| --- | --- |
| 200 | 正常（`meta.accepted` 可能为 0，看 `warnings`） |
| 400 / 413 / 415 | 图片为空 / 超限 / 格式不支持（**不会花模型的钱**） |
| 401 / 429 | token 不对 / 触发限流 |
| 422 | 图能读，但一条都没认出来 |
| 502 | 模型或网络失败 |

`GET /healthz` 探活，`GET /v1/config` 回显当前限制（不含密钥）。

## 环境变量

| 变量 | 默认 | 说明 |
| --- | --- | --- |
| `VLM_BASE_URL` | 豆包方舟 | OpenAI 兼容的 base url |
| `VLM_MODEL` | — | **必填**，不同供应商模型名不通用 |
| `VLM_API_KEY` | — | **必填** |
| `MAX_UPLOAD_MB` | 8 | 超过直接 413 |
| `MAX_EDGE` | 2048 | 送模型前压缩的长边 |
| `SPLIT_RATIO` | 2.6 | 高/宽超过它就切段识别长截图 |
| `MAX_SEGMENTS` | 4 | 切段上限，防成本失控 |
| `CACHE_DAYS` | 30 | 结果缓存天数，0 = 关闭 |
| `API_TOKEN` | 空 | 设了就要求 `x-api-token` 头 |
| `RATE_PER_MINUTE` | 30 | 单 IP 限流 |

换供应商只改前三项：通义、vLLM、Ollama 都是 OpenAI 兼容协议。

## 设计要点

- **金额不进数量**：`cleanQty()` 只接受 1～999 的 0.5 倍数，`29.90` 这类金额一律丢弃。丢弃比瞎填安全 —— 校验器会按 1 处理并给 warning，用户能看见并改。
- **长截图切段**：高宽比 > 2.6 时按段切开、保留 4% 重叠，避免商品行被切在接缝上；某段失败只降级为 warning，不整单丢弃。
- **缓存按图片哈希**：`sha256(归一化后的图)` 做 key，重传同一张图 0 成本、< 200ms。
- **不落原图**：只在内存里处理，日志只记 sha256 / route / model / 耗时，不记文件名。
- **确定性字段不交给模型**：`zone` 和 `expiresAt` 由 `parseFridgeImport` 按品类推导，模型只负责 `name / qty / unit / category`。

## 领域层同步

`src/domain/` 里的 `fridge-model.ts`、`fridge-import.ts` 是从 OneNav 复制来的（`npm run sync:domain`），头部写着源文件的 sha256。`test/domain-sync.test.ts` 会在本机存在 `../onenav` 时校验哈希，发现漂移就报错 —— 保证服务端校验规则和前端永远一致。

Docker 构建上下文里没有 onenav，所以用「复制 + 哈希校验」而不是直接 import。

## Docker

```bash
docker build -t fridge-parse .
docker run --rm -p 8080:8080 \
  -e VLM_MODEL=xxx -e VLM_API_KEY=xxx \
  fridge-parse
```

镜像基于 `node:22-bookworm-slim`，非 root 运行，内置 healthcheck，数据落在 `/app/data`。

## CI / 自动推送 Docker Hub

`.github/workflows/docker.yml`：

1. `test` job：`npm ci` → `typecheck` → `test` → `build`，红了就停。
2. `docker` job：buildx 构建 `linux/amd64,linux/arm64`，用 gha 缓存。

要启用自动推送，在仓库 **Settings → Secrets and variables → Actions** 里加两个 secret：

| Secret | 值 |
| --- | --- |
| `DOCKERHUB_USERNAME` | Docker Hub 用户名 |
| `DOCKERHUB_TOKEN` | Docker Hub 的 **Access Token**（不是登录密码） |

没有这两个 secret 时，工作流只验证「镜像能构建」，不会推送，也不会失败。

推上 `main` 会打 `latest` + `sha-xxxx` + 分支名；打 `v1.2.3` 标签会额外生成 `1.2.3` 与 `1.2`。

## 开发

```bash
npm run typecheck
npm test
npm run build
```

测试覆盖：EXIF/压缩/切段、金额污染防护、去重与清洗、缓存 TTL、领域层哈希一致性。
