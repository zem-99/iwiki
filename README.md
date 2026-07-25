# sse-iwiki

SSE Market 软工学院知识库：**Markdown 所见即所得 · CodeWiki · 三路合并协同 · 权限管理 · AI 检索问答**

> 独立仓库：https://gitee.com/xindonhub/iwiki

---

## 文档

| 文档 | 说明 |
|------|------|
| [文档索引](./docs/README.md) | 全部文档入口 |
| [更新公告 2026-07-25](./docs/更新公告-2026-07-25.md) | 本期上线说明 |
| [平台介绍](./docs/平台介绍.md) | 产品定位、功能、架构、部署 |
| [多人协作设计](./docs/多人协作设计.md) | 三路合并协同设计规格 |
| [多人协作实现说明](./docs/多人协作实现说明.md) | 三路合并协同实现细节 |
| [API 参考](./docs/API参考.md) | REST / SSE 接口 |
| [前端架构](./docs/前端架构.md) | 前端分层与冲突页 |
| [RAG 方案](./docs/rag方案.md) | AI 知识库检索 |
| [部署指南](./docs/部署指南.md) | 编译、打包、上传服务器 |

---

## 结构

```
apps/iwiki-web/       # 前端 Vue 3 + Vite
apps/iwiki-api/       # 后端 Express + SQLite
packages/sse-ui/      # UI 组件库
deploy/               # Docker / Nginx
docs/                 # 产品与技术文档
```

---

## 快速开始

```powershell
npm install
npm run dev:api   # http://localhost:3001
npm run dev:web   # http://localhost:5173
```

---

## 生产打包与上传

```powershell
npm install
npm run pack:split -- --no-data   # 上线推荐：不带本地数据库
```

| 产出 | 路径 |
|------|------|
| 后端 | `deploy/split-out/api/` |
| 前端 | `deploy/split-out/web/html/` |

**详细步骤**（上传路径、Docker、Nginx、`.env`）→ **[部署指南](./docs/部署指南.md)**

---

## 线上环境

| 组件 | 地址 |
|------|------|
| 前端 | https://ssemarket.cn/iwiki/ |
| API | https://ssemarket.cn/iwiki-api |

---

## 核心能力速览

- **协同编辑**：保存时 node-diff3 三路合并；冲突专用页按钮式解决
- **所见即所得 Markdown**：点选编辑、粘贴渲染、表格/代码块；工具栏固定
- **CodeWiki**：粘贴 Git 地址自动生成仓库 Wiki（无需本机 git）
- **版本存储**：快照 + gzip 增量 diff；定时清理旧版本
- **OAuth**：SSE Market 统一登录
- **AI 问答**：MiMo / DeepSeek 流式 RAG
- **权限**：公开 / 私密 / 指定成员 + 申请审批
