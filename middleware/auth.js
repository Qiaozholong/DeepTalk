const jwt = require('jsonwebtoken');
require('dotenv').config();

const JWT_SECRET = process.env.JWT_SECRET || 'deeptalk_jwt_secret_change_in_production';

/**
 * JWT 鉴权中间件
 * - 从 Authorization: Bearer <token> 提取 token
 * - /api/auth/* 路径放行（注册/登录不需要认证）
 * - 验证成功：req.user = { id, username }
 * - 验证失败：返回 401 JSON
 */
function auth(req, res, next) {
  // 放行无需认证的路由
  const publicPaths = ['/api/auth/register', '/api/auth/login', '/api/health'];
  if (publicPaths.includes(req.path)) {
    return next();
  }

  // 非 /api/ 路径放行（静态文件、health 等）
  if (!req.path.startsWith('/api/')) {
    return next();
  }

  // 提取 token
  const authHeader = req.headers.authorization;
  const token = authHeader && authHeader.startsWith('Bearer ')
    ? authHeader.slice(7)
    : null;

  if (!token) {
    return res.status(401).json({
      code: 401,
      message: '未提供认证令牌',
    });
  }

  // 验证 token
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = {
      id: decoded.id,
      username: decoded.username,
    };
    next();
  } catch (err) {
    return res.status(401).json({
      code: 401,
      message: '令牌无效或已过期',
    });
  }
}

module.exports = auth;
