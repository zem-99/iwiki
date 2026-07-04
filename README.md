# SoftLab iWiki

软工学院知识库：Markdown 文档、权限管理、AI 检索问答。

## 结构

```
apps/iwiki-web/     # 前端 Vue 3
apps/iwiki-api/     # 后端 Node.js + Express + SQLite
packages/sse-ui/    # UI 组件库
deploy/             # Docker / Nginx 部署配置
docs/               # 平台文档
```

## 快速开始

```powershell
npm install
npm run dev:api   # http://localhost:3001
npm run dev:web   # http://localhost:5173
```

## 生产打包

```powershell
npm run pack:split
```

产出：`deploy/split-out/api/`、`deploy/split-out/web/html/`

## 文档

- [平台介绍](./docs/平台介绍.md)

## 线上地址（示例）

- 前端：https://ssemarket.cn/iwiki/
- API：https://ssemarket.cn/iwiki-api
