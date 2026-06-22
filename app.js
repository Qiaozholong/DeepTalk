const path = require('path');
const express = require('express');
const cors = require('cors');
require('dotenv').config();

const logger = require('./middleware/logger');
const auth = require('./middleware/auth');
const { notFound, serverError } = require('./middleware/errorHandler');

const app = express();
const PORT = process.env.PORT || 3000;

// ==================== 全局中间件 ====================

// CORS 跨域
app.use(cors());

// 请求体解析
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// 请求日志
app.use(logger);

// JWT 鉴权（/api/auth/* 放行）
app.use(auth);

// ==================== 路由 ====================

// 健康检查
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', version: '1.0.0', timestamp: new Date().toISOString() });
});

// Auth 路由（注册 / 登录 / 改密）
app.use('/api/auth', require('./routes/auth'));

// 对话 CRUD
app.use('/api/conversations', require('./routes/conversations'));

// 用户设置 (Phase 7)
app.use('/api/settings', require('./routes/settings'));

// 消息路由（分页 GET / POST / DELETE）
app.use('/api', require('./routes/messages'));

// ==================== 静态文件 ====================
app.use(express.static(path.join(__dirname, 'public')));

// ==================== 错误处理 ====================

// 404 — 必须放在所有路由之后
app.use(notFound);

// 500 — 全局错误处理
app.use(serverError);

// ==================== 启动 ====================
app.listen(PORT, () => {
  console.log(`\n🚀 DeepTalk V1.0 服务已启动: http://localhost:${PORT}`);
  console.log(`📋 健康检查: http://localhost:${PORT}/api/health\n`);
});

module.exports = app;
