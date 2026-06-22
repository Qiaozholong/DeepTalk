const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../db');
require('dotenv').config();

const router = express.Router();
const JWT_SECRET = process.env.JWT_SECRET || 'deeptalk_jwt_secret_change_in_production';
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '24h';

/**
 * POST /api/auth/register — 用户注册
 * Body: { username, password }
 */
router.post('/register', async (req, res, next) => {
  try {
    const { username, password } = req.body;

    // 参数校验
    if (!username || username.trim().length < 3 || username.trim().length > 50) {
      return res.status(400).json({ code: 400, message: '用户名长度需在 3-50 之间' });
    }
    if (!password || password.length < 6) {
      return res.status(400).json({ code: 400, message: '密码长度至少 6 位' });
    }

    // 检查用户名是否已存在
    const [existing] = await pool.query('SELECT id FROM users WHERE username = ?', [username.trim()]);
    if (existing.length > 0) {
      return res.status(409).json({ code: 409, message: '用户名已存在' });
    }

    // bcrypt 加密密码
    const hashedPassword = await bcrypt.hash(password, 10);
    const [result] = await pool.query(
      'INSERT INTO users (username, password) VALUES (?, ?)',
      [username.trim(), hashedPassword]
    );

    res.status(201).json({
      code: 201,
      message: '注册成功',
      data: {
        id: result.insertId,
        username: username.trim(),
      },
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/auth/login — 用户登录
 * Body: { username, password }
 * Response: { token, user: { id, username } }
 */
router.post('/login', async (req, res, next) => {
  try {
    const { username, password } = req.body;

    if (!username || !password) {
      return res.status(400).json({ code: 400, message: '用户名和密码不能为空' });
    }

    // 查找用户
    const [rows] = await pool.query('SELECT id, username, password FROM users WHERE username = ?', [username]);
    if (rows.length === 0) {
      return res.status(401).json({ code: 401, message: '用户名或密码错误' });
    }

    const user = rows[0];

    // 验证密码
    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) {
      return res.status(401).json({ code: 401, message: '用户名或密码错误' });
    }

    // 签发 JWT（24h 过期）
    const token = jwt.sign(
      { id: user.id, username: user.username },
      JWT_SECRET,
      { expiresIn: JWT_EXPIRES_IN }
    );

    res.json({
      code: 200,
      message: '登录成功',
      data: {
        token,
        user: { id: user.id, username: user.username },
      },
    });
  } catch (err) {
    next(err);
  }
});

/**
 * PUT /api/auth/change-password — 修改密码
 * 需要认证（req.user 来自 JWT 中间件）
 * Body: { oldPassword, newPassword }
 */
router.put('/change-password', async (req, res, next) => {
  try {
    const { oldPassword, newPassword } = req.body;

    if (!oldPassword || !newPassword) {
      return res.status(400).json({ code: 400, message: '旧密码和新密码不能为空' });
    }
    if (newPassword.length < 6) {
      return res.status(400).json({ code: 400, message: '新密码长度至少 6 位' });
    }

    // 查找用户
    const [rows] = await pool.query('SELECT id, password FROM users WHERE id = ?', [req.user.id]);
    if (rows.length === 0) {
      return res.status(404).json({ code: 404, message: '用户不存在' });
    }

    const user = rows[0];

    // 验证旧密码
    const isMatch = await bcrypt.compare(oldPassword, user.password);
    if (!isMatch) {
      return res.status(401).json({ code: 401, message: '旧密码错误' });
    }

    // 更新密码
    const hashedPassword = await bcrypt.hash(newPassword, 10);
    await pool.query('UPDATE users SET password = ? WHERE id = ?', [hashedPassword, req.user.id]);

    res.json({ code: 200, message: '密码修改成功' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
