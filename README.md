# Inkwell Knowledge Base · 个人知识库

极简莫兰迪配色的个人知识库：**今日聚焦** + **文章存档（含配图与平台适配度）** + **多层级任务树** + **文章与任务双向关联** + **简/繁/英三语切换**。

## 项目结构

```text
inkwell-kb/
├── .github/workflows/deploy-pages.yml   # Push 到 main 自动部署前端至 GitHub Pages
├── docker-compose.yml                   # 一键前后端一体化自托管部署
├── frontend/                            # 纯静态前端（可直接部署 GitHub Pages）
│   ├── index.html
│   ├── css/themes.css                   # 6 套莫兰迪全表面配色 + 深浅色模式 + 语义化中性色
│   ├── js/
│   │   ├── main.js                      # 启动入口（探测可选后端）
│   │   ├── api.js                       # REST API 客户端（/api/health, /api/data, /api/clip）
│   │   └── app.js                       # 核心交互与视图逻辑
│   └── assets/images/                   # 优化后的示例封面图
├── backend/                             # Node.js + Express 后端（真实抓取 + 防盗链图片本地化）
│   ├── package.json
│   ├── Dockerfile
│   ├── .env.example
│   └── src/
│       ├── server.js
│       ├── routes/api.js
│       ├── routes/health.js
│       ├── services/clipper.js
│       ├── services/storage.js
│       └── middleware/errorHandler.js
└── docs/ARCHITECTURE.md                 # 代码审计报告与架构说明
```

## 部署指南

### 1. 纯前端部署到 GitHub Pages（推荐入门）
1. 将本仓库推送到 GitHub（默认分支 `main`）。
2. 打开仓库 `Settings → Pages → Build and deployment`，将 **Source** 设为 `GitHub Actions`。
3. 推送后自动触发部署；无后端时数据保存在浏览器 `localStorage`，支持 JSON 导入/导出备份。

### 2. 前后端一体化部署（Docker 自托管 / 解锁真实防盗链抓图）
```bash
docker compose up -d --build
```
访问 `http://localhost:3001` 即可同时使用前端与后端爬虫/图片本地化服务。

### 3. 本地开发
```bash
# 启动后端 (端口 3001)
cd backend
cp .env.example .env
npm install
npm run dev

# 启动前端静态服务 (另一个终端，端口 8080)
cd frontend
npx serve -l 8080
```
