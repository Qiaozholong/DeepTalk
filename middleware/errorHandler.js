/**
 * 404 处理 — 未匹配的路由
 */
function notFound(req, res, next) {
  res.status(404).json({
    code: 404,
    message: `未找到路由: ${req.method} ${req.originalUrl}`,
  });
}

/**
 * 全局 500 错误处理
 */
function serverError(err, req, res, next) {
  console.error(`[ERROR] ${err.stack || err.message}`);

  const statusCode = err.status || 500;
  res.status(statusCode).json({
    code: statusCode,
    message: statusCode === 500 ? '服务器内部错误' : err.message,
  });
}

module.exports = { notFound, serverError };
