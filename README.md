# DeepTalk

> 基于 Express + MySQL + DeepSeek API 的 AI 对话管理平台

---

## 技术栈

| 层 | 技术 |
|---|------|
| 运行时 | Node.js 18+ |
| 框架 | Express 4.x |
| 数据库 | MySQL 8.x（mysql2/promise 连接池） |
| 认证 | JWT（jsonwebtoken，24h 过期） |
| 密码 | bcryptjs 哈希 |
| AI | DeepSeek Chat API（/v1/chat/completions） |
| 前端 | 原生 HTML/CSS/JS（零依赖） |

---

## 功能特性

### V1.0 基础

- **用户系统**：注册 / 登录 / 修改密码（bcrypt 哈希 + JWT 24h）
- **对话管理**：新建 / 列表 / 重命名 / 删除（级联删除消息）
- **AI 对话**：发送消息 → DeepSeek API 管道 → 存回复 + Token 统计
- **消息管理**：分页加载历史消息 / 删除单条消息
- **安全防护**：参数化查询防 SQL 注入、JWT 鉴权中间件、CORS 跨域
- **中间件栈**：请求日志（文件+控制台）、全局 404/500 错误处理（JSON）

### V2.0 增强

- **用户设置页面**：API 密钥 / 默认模型 / 名称自定义 / System Prompt / Skills 模板 / 账户余额查询
- **多主题**：5 套主题（深色 / 浅色 / 森林绿 / 暖色 / 极简白）
- **对话模型切换**：每对话独立模型选择（deepseek-v4-flash / deepseek-v4-pro）
- **对话导出**：单对话 / 全部导出 JSON
- **自定义发送者名称**：助手名 + 用户名可自定义

### V3.0 高级功能

- **思维展示**：V4 Pro 模型返回推理过程，前端可折叠渲染思考块
- **思维深度调整**：三档可调（快速 / 平衡 / 深度），每对话独立设置
- **对话自动标题**：首次消息交换时异步生成标题，手动重命名后不再覆盖
- **每对话独立 Prompt**：对话级 System Prompt 优先级 > 全局设置 > 默认值
- **记忆系统**：AI 通过 Tool Calling 自动读写用户记忆（save/get/delete），设置页提供管理界面
- **工具调用可视化**：前端以可展开卡片展示工具调用的参数和结果

---

## 快速开始

### 环境要求

- Node.js >= 18
- MySQL >= 8.0
- DeepSeek API Key（[获取地址](https://platform.deepseek.com/api_keys)）

### 1. 安装依赖

```bash
cd DeepTalk
npm install
```

### 2. 配置环境变量

编辑 `.env` 文件：

```env
DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=你的数据库密码
DB_NAME=DeepTalk

JWT_SECRET=自行生成随机字符串
JWT_EXPIRES_IN=24h

DEEPSEEK_API_KEY=sk-你的DeepSeek密钥
DEEPSEEK_BASE_URL=https://api.deepseek.com/v1

PORT=3000
```

### 3. 建库建表

```bash
mysql -u root -p < sql/schema.sql
```

### 4. 启动服务

```bash
# 生产模式
npm start

# 开发模式（热重载）
npm run dev
```

启动后访问：**http://localhost:3000**

---

## 目录结构

```
DeepTalk/
├── app.js                    # Express 入口，中间件挂载，路由注册
├── db.js                     # MySQL 连接池（mysql2/promise）
├── package.json              # 依赖声明
├── .env                      # 环境变量
├── README.md                 # 本文件
│
├── sql/
│   └── schema.sql            # 建表脚本（5 表 + 外键 + 索引）
│
├── middleware/
│   ├── auth.js               # JWT 鉴权中间件
│   ├── logger.js             # 请求日志（控制台 + logs/access.log）
│   └── errorHandler.js       # 404 / 500 错误处理（JSON 响应）
│
├── routes/
│   ├── auth.js               # /api/auth/*（注册/登录/改密）
│   ├── conversations.js      # /api/conversations（CRUD + 导出）
│   ├── messages.js           # /api/conversations/:id/messages（分页 + AI 管道）
│   └── settings.js           # /api/settings（用户设置 + 记忆管理）
│
├── services/
│   ├── chatPipeline.js       # AI 处理管道（预处理→Tool Calling→后处理）
│   ├── memory.js             # 记忆系统（格式化记忆注入 prompt）
│   ├── tools.js              # Tool Calling 工具注册分发中心
│   └── providers/
│       └── deepseek.js       # DeepSeek Provider 统一接口
│
├── logs/
│   └── access.log            # 请求日志文件
│
└── public/                   # 前端静态文件
    ├── login.html            # 登录/注册页
    ├── chat.html             # 聊天主页面
    ├── settings.html         # 设置页面（9 卡片布局）
    ├── css/
    │   └── style.css         # 全局样式（5 套主题 + CSS 变量 + 响应式）
    └── js/
        ├── auth.js           # 认证模块（Token 管理 + API 封装 + 401 拦截）
        ├── chat.js           # 聊天核心（状态管理 + 渲染 + CRUD + AI 交互）
        └── settings.js       # 设置页逻辑（主题 / Skills 记忆 / 模型等）
```

---

## 架构图

```
┌─────────────────────────────────────────────────────┐
│                    public/                           │
│   login.html    chat.html    settings.html          │
│   auth.js       chat.js      settings.js            │
│   style.css                                         │
│          ▲ 展示层（Ajax/Fetch，原生 JS）              │
└──────────┼──────────────────────────────────────────┘
           │  HTTP (JSON)
┌──────────▼──────────────────────────────────────────┐
│                    app.js                            │
│  ┌──────────┐  ┌──────────┐  ┌──────────────────┐  │
│  │  CORS    │  │  JSON    │  │  urlencoded      │  │
│  └──────────┘  └──────────┘  └──────────────────┘  │
│  ┌──────────────────────────────────────────────┐   │
│  │              middleware/                       │   │
│  │  logger.js ─► auth.js ─► errorHandler.js     │   │
│  └──────────────────────────────────────────────┘   │
│  ┌──────────────────────────────────────────────┐   │
│  │              routes/                           │   │
│  │  auth.js  conversations.js  messages.js       │   │
│  │  settings.js                                   │   │
│  └──────────┬───────────────────────────────────┘   │
└─────────────┼──────────────────────────────────────┘
              │
┌─────────────▼──────────────────────────────────────┐
│               services/                              │
│  chatPipeline.js                                     │
│  ① 预处理 ─► ② Tool Calling 循环 ─► ③ 后处理      │
│  providers/deepseek.js                               │
│  memory.js    tools.js                               │
└─────────────────────┬───────────────────────────────┘
                      │
┌─────────────────────▼───────────────────────────────┐
│                    db.js                              │
│              mysql2/promise 连接池                    │
│  users ──► conversations ──► messages                │
│  user_settings    memories                            │
│                      MySQL                           │
└──────────────────────────────────────────────────────┘
```

### AI 处理管道流程

```
用户发送消息
    │
    ▼
POST /api/conversations/:id/messages
    │
    ├── ① 存用户消息到数据库（role=user）
    │
    ▼
chatPipeline.processMessage()
    │
    ├── ① 预处理
    │   ├── 拉取对话历史消息
    │   ├── 注入用户记忆 → system prompt
    │   └── 组装消息列表（system + history + user）
    │
    ├── ② Tool Calling 循环（最多 5 轮）
    │   ├── 调用 DeepSeek API
    │   ├── 有 tool_calls？→ 执行工具 → 追加结果 → 继续
    │   │   └── save_memory / get_memory / delete_memory
    │   └── 无 tool_calls？→ 得到最终回复
    │
    └── ③ 后处理
        └── 返回 { content, reasoningContent, promptTokens, completionTokens }

    │
    ▼
存储 AI 回复到数据库（role=assistant）
异步生成对话标题（首次消息交换时）
```

---

## API 文档

### 通用说明

- **Base URL**：`http://localhost:3000/api`
- **认证方式**：`Authorization: Bearer <token>`（除 `/api/auth/*` 和 `/api/health` 外均需携带）
- **Content-Type**：`application/json`
- **所有写入接口均使用参数化查询防 SQL 注入**

### 通用响应格式

成功：
```json
{
  "code": 200,
  "message": "操作成功",
  "data": { ... }
}
```

错误：
```json
{
  "code": 400,
  "message": "错误描述信息"
}
```

| 状态码 | 含义 |
|--------|------|
| 200 | 成功 |
| 201 | 创建成功 |
| 400 | 请求参数错误 |
| 401 | 未认证或令牌无效 |
| 403 | 无权操作 |
| 404 | 资源不存在 |
| 409 | 资源冲突（如用户名已存在） |
| 500 | 服务器内部错误 |

---

### 健康检查

```
GET /api/health
```

**无需认证**

```json
{
  "status": "ok",
  "version": "1.0.0",
  "timestamp": "2026-06-17T12:00:00.000Z"
}
```

---

### 认证模块 — `/api/auth`

#### 注册

```
POST /api/auth/register
Body: { "username": "zhangsan", "password": "123456" }
```

校验：username 3-50 字符，password 6+ 字符

```json
// 201
{ "code": 201, "message": "注册成功", "data": { "id": 1, "username": "zhangsan" } }
// 400
{ "code": 400, "message": "用户名长度需在 3-50 之间" }
// 409
{ "code": 409, "message": "用户名已存在" }
```

#### 登录

```
POST /api/auth/login
Body: { "username": "zhangsan", "password": "123456" }
```

```json
// 200
{ "code": 200, "message": "登录成功", "data": { "token": "eyJ...", "user": { "id": 1, "username": "zhangsan" } } }
// 401
{ "code": 401, "message": "用户名或密码错误" }
```

#### 修改密码

```
PUT /api/auth/change-password
Authorization: Bearer <token>
Body: { "oldPassword": "123456", "newPassword": "654321" }
```

```json
// 200
{ "code": 200, "message": "密码修改成功" }
// 401
{ "code": 401, "message": "旧密码错误" }
```

---

### 对话模块 — `/api/conversations`

#### 获取对话列表

```
GET /api/conversations
```

```json
// 200
{ "code": 200, "data": [
  { "id": 1, "title": "新对话", "model": "deepseek-v4-flash", "system_prompt": null, "title_auto": 1, "reasoning_effort": "medium", "created_at": "..." }
]}
```

#### 新建对话

```
POST /api/conversations
Body: { "title": "可选", "model": "可选", "system_prompt": "可选", "reasoning_effort": "可选" }
```

默认值：title = "新对话", model = "deepseek-v4-flash", reasoning_effort = "medium"

#### 更新对话

```
PUT /api/conversations/:id
Body: { "title": "新标题", "model": "deepseek-v4-pro", "system_prompt": "自定义提示词", "reasoning_effort": "high" }
```

至少提供一个字段。手动修改标题后 title_auto 置为 0（停止自动覆盖）。

#### 删除对话

```
DELETE /api/conversations/:id
```

消息由外键 ON DELETE CASCADE 级联删除。

#### 导出对话

```
GET /api/conversations/:id/export    // 单对话 JSON
GET /api/conversations/export/all    // 全部对话 JSON
```

---

### 消息模块

#### 获取消息列表（分页）

```
GET /api/conversations/:id/messages?page=1&pageSize=20
```

| 参数 | 类型 | 默认 | 说明 |
|------|------|------|------|
| page | number | 1 | 页码 |
| pageSize | number | 20 | 每页条数（最大 100） |

```json
// 200
{ "code": 200, "data": {
  "conversation": { "id": 1, "title": "...", "model": "..." },
  "messages": [
    { "id": 1, "role": "user", "content": "你好", "model": null, "reasoning_content": null, "tool_calls": null, "prompt_tokens": 0, "completion_tokens": 0, "created_at": "..." },
    { "id": 2, "role": "assistant", "content": "你好！", "model": "deepseek-v4-flash", "reasoning_content": null, "tool_calls": null, "prompt_tokens": 15, "completion_tokens": 8, "created_at": "..." }
  ],
  "pagination": { "page": 1, "pageSize": 20, "total": 50, "totalPages": 3 }
}}
```

#### 发送消息（触发 AI 管道）

```
POST /api/conversations/:id/messages
Body: { "content": "用 Python 写一个快速排序" }
```

```json
// 201
{ "code": 201, "message": "消息发送成功", "data": {
  "userMessage": { "id": 51, "role": "user", "content": "..." },
  "assistantMessage": { "id": 52, "role": "assistant", "content": "...", "model": "deepseek-v4-flash", "reasoning_content": "...", "tool_calls": null, "prompt_tokens": 120, "completion_tokens": 45 }
}}
```

AI 调用失败时返回 200，assistantMessage 为 null，message 字段包含错误说明。

#### 删除消息

```
DELETE /api/messages/:id
```

---

### 设置模块 — `/api/settings`

```
GET  /api/settings                    // 获取当前用户全部设置（api_key 脱敏）
PUT  /api/settings                    // 批量更新设置
GET  /api/settings/balance            // 查询 DeepSeek 账户余额
GET  /api/settings/memories           // 获取记忆列表
POST /api/settings/memories           // 新增记忆
PUT  /api/settings/memories/:id       // 修改记忆
DELETE /api/settings/memories/:id     // 删除记忆
```

---

## 数据库设计

### 表关系

```
users (1) ──< (N) conversations (1) ──< (N) messages
  │                │
  │                └── user_settings (1:1 key-value)
  └── memories (1:N key-value)
```

### users（用户表）

| 字段 | 类型 | 说明 |
|------|------|------|
| id | INT PK AUTO_INCREMENT | 用户 ID |
| username | VARCHAR(50) UNIQUE | 用户名 |
| password | VARCHAR(255) | bcrypt 哈希密码 |
| created_at | TIMESTAMP | 创建时间 |

### conversations（对话表）

| 字段 | 类型 | 说明 |
|------|------|------|
| id | INT PK AUTO_INCREMENT | 对话 ID |
| user_id | INT FK → users(id) CASCADE | 所属用户 |
| title | VARCHAR(255) DEFAULT '新对话' | 对话标题 |
| model | VARCHAR(50) DEFAULT 'deepseek-v4-flash' | 使用的模型 |
| system_prompt | TEXT | 对话级自定义提示词 |
| title_auto | TINYINT(1) DEFAULT 1 | 是否允许自动生成标题 |
| reasoning_effort | VARCHAR(10) DEFAULT 'medium' | 推理深度（low/medium/high） |
| created_at | TIMESTAMP | 创建时间 |

### messages（消息表）

| 字段 | 类型 | 说明 |
|------|------|------|
| id | INT PK AUTO_INCREMENT | 消息 ID |
| conversation_id | INT FK → conversations(id) CASCADE | 所属对话 |
| role | ENUM('user','assistant') | 角色 |
| content | TEXT | 消息内容 |
| reasoning_content | TEXT | 模型推理过程（V4 Pro） |
| tool_calls | JSON | 工具调用记录 |
| model | VARCHAR(50) | 生成模型 |
| prompt_tokens | INT DEFAULT 0 | 输入 token 数 |
| completion_tokens | INT DEFAULT 0 | 输出 token 数 |
| created_at | TIMESTAMP | 创建时间 |

### user_settings（用户设置表）

| 字段 | 类型 | 说明 |
|------|------|------|
| id | INT PK AUTO_INCREMENT | |
| user_id | INT FK → users(id) CASCADE | 所属用户 |
| setting_key | VARCHAR(100) | 设置键名 |
| setting_value | TEXT | 设置值 |
| updated_at | TIMESTAMP ON UPDATE | 更新时间 |
| UNIQUE(user_id, setting_key) | | 键值唯一约束 |

### memories（记忆表）

| 字段 | 类型 | 说明 |
|------|------|------|
| id | INT PK AUTO_INCREMENT | |
| user_id | INT FK → users(id) CASCADE | 所属用户 |
| memory_key | VARCHAR(255) | 记忆键名 |
| memory_value | TEXT | 记忆内容 |
| created_at / updated_at | TIMESTAMP | 创建/更新时间 |
| UNIQUE(user_id, memory_key) | | 键值唯一约束 |

---

## 课程要求对照

| 要求 | DeepTalk 实现 |
|------|--------------|
| Express 框架 | ✅ app.js 入口 |
| Router 模块化 | ✅ routes/ 下 4 个路由文件，Express Router 注册 |
| MySQL 数据库 | ✅ mysql2/promise 连接池 |
| 完整 CRUD | ✅ conversations 增删改查 + messages 增删查 |
| 关联表 | ✅ users → conversations → messages 两层外键 |
| JSON + urlencoded | ✅ app.use(express.json()) + express.urlencoded() |
| CORS 跨域 | ✅ app.use(cors()) |
| 日志中间件（写文件） | ✅ middleware/logger.js → logs/access.log |
| 全局错误处理（404/500 JSON） | ✅ middleware/errorHandler.js |
| 参数化查询防 SQL 注入 | ✅ 全部使用 `?` 占位符 |
| Ajax/Fetch 数据交互 | ✅ 前端统一 fetch 封装 |
| 列表展示 | ✅ 对话列表 + 消息列表 |
| 分页加载 | ✅ 消息 GET 接口支持 ?page=&pageSize= |
| 表单客户端校验 | ✅ 非空、长度、格式、密码一致性校验 |
| 后端数据完整性校验 | ✅ 所有路由参数校验 |
