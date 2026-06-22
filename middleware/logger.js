const fs = require('fs');
const path = require('path');

const logDir = path.join(__dirname, '..', 'logs');
const logFile = path.join(logDir, 'access.log');

// 确保日志目录存在
if (!fs.existsSync(logDir)) {
  fs.mkdirSync(logDir, { recursive: true });
}

/**
 * 请求日志中间件
 * 格式: [时间] METHOD /url IP - StatusCode ResponseTime
 * 同时输出到控制台和 logs/access.log
 */
function logger(req, res, next) {
  const start = Date.now();

  // 监听响应结束事件
  res.on('finish', () => {
    const duration = Date.now() - start;
    const logLine = `[${new Date().toISOString()}] ${req.method} ${req.originalUrl} ${req.ip} - ${res.statusCode} ${duration}ms\n`;

    // 输出到控制台
    process.stdout.write(logLine);

    // 追加写入日志文件
    fs.appendFile(logFile, logLine, (err) => {
      if (err) {
        console.error('日志写入失败:', err.message);
      }
    });
  });

  next();
}

module.exports = logger;
