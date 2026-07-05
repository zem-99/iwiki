# sse-iwiki RAG 方案

AI 问答使用 **检索增强生成（RAG）**：先从用户有权限的文档中召回相关片段，再交给 DeepSeek / MiMo 生成回答。

## 检索链路

```
用户提问
  → 权限过滤（仅可访问文档）
  → [已配置 SiliconFlow] Embedding 向量召回 Top 24
  → Rerank 精排 Top 8
  → 拼入 system prompt
  → LLM 流式回答 + 引用来源
  ↓ 未配置 / API 失败
  → 关键词检索（降级）
```

## 外部 API（SiliconFlow）

| 能力 | 端点 | 默认模型 |
|------|------|----------|
| Embedding | `POST /v1/embeddings` | `BAAI/bge-m3` |
| Rerank | `POST /v1/rerank` | `BAAI/bge-reranker-v2-m3` |

- 文档：[Embedding](https://api-docs.siliconflow.cn/docs/api/embeddings-post)
- 文档：[Rerank](https://api-docs.siliconflow.cn/docs/api/rerank-post)
- Base URL：`https://api.siliconflow.cn/v1`

### 配置方式

| 项 | 环境变量 | 管理后台 |
|----|----------|----------|
| API Key | `SILICONFLOW_API_KEY` | 平台管理 → RAG 知识库检索 |
| Embedding 模型 | `RAG_EMBEDDING_MODEL` | 同上（可改） |
| Rerank 模型 | `RAG_RERANK_MODEL` | 同上（可改） |

`.env` 中已设置 Key 时，后台不可覆盖（与 DeepSeek / MiMo 一致）。

## 索引

- 表：`page_rag_chunks`（文档片段 + embedding JSON）
- **发布文档**或 **PUT 更新正文** 后异步重建该页索引
- 删除文档时级联删除片段
- 首次启用 RAG 后，请在管理后台点击 **「重建全部索引」**

## 代码位置

| 模块 | 路径 |
|------|------|
| 检索入口 | `apps/iwiki-api/src/services/ai-rag.ts` |
| SiliconFlow 调用 | `apps/iwiki-api/src/services/siliconflow.ts` |
| 索引 | `apps/iwiki-api/src/services/rag-index.ts` |
| 分块 | `apps/iwiki-api/src/services/rag-chunk.ts` |
| 配置 | `apps/iwiki-api/src/services/rag-settings.ts` |
| AI 路由 | `apps/iwiki-api/src/routes/ai.ts` |
| 管理 API | `GET/PUT/DELETE /api/admin/settings/rag`、`POST /api/admin/rag/reindex` |

## 本地开发示例

```powershell
# apps/iwiki-api/.env
SILICONFLOW_API_KEY=sk-xxx
RAG_EMBEDDING_MODEL=BAAI/bge-m3
RAG_RERANK_MODEL=BAAI/bge-reranker-v2-m3
```

配置完成后重启 API，并在管理后台执行一次「重建全部索引」。
