const express = require('express');
const pool = require('../db');
const deepseek = require('../services/providers/deepseek');
const memory = require('../services/memory');

const router = express.Router();

// 默认设置值（不写入 DB，仅用于未配置时的 fallback）
const DEFAULTS = {
  api_key: '',
  model: 'deepseek-v4-flash',
  assistant_name: 'DeepSeek',
  system_prompt: '你是一个有帮助的 AI 助手。请用简洁、清晰的中文回答问题。',
  theme: 'dark',
};

/**
 * 脱敏 API 密钥：sk-****xxxx（仅显示后 4 位）
 */
function maskApiKey(key) {
  if (!key || key.length <= 8) return key;
  return 'sk-****' + key.slice(-4);
}

/**
 * 判断是否为已脱敏的 api_key（含 ****）
 */
function isMasked(value) {
  return value && value.includes('****');
}

/**
 * 读取用户设置 → key-value map（含默认值 + api_key 脱敏）
 */
async function getUserSettings(userId, username) {
  const [rows] = await pool.query(
    'SELECT setting_key, setting_value FROM user_settings WHERE user_id = ?',
    [userId]
  );

  const settings = { ...DEFAULTS };
  settings.user_name = username; // 默认值为登录用户名

  for (const row of rows) {
    settings[row.setting_key] = row.setting_value;
  }

  // 脱敏 api_key
  settings.api_key = maskApiKey(settings.api_key);

  return settings;
}

/**
 * GET /api/settings — 返回当前用户全部设置
 */
router.get('/', async (req, res, next) => {
  try {
    const settings = await getUserSettings(req.user.id, req.user.username);
    res.json({ code: 200, data: settings });
  } catch (err) {
    next(err);
  }
});

/**
 * PUT /api/settings — 批量更新设置
 * Body: { "model": "deepseek-reasoner", "system_prompt": "...", ... }
 */
router.put('/', async (req, res, next) => {
  try {
    const updates = req.body;
    if (!updates || Object.keys(updates).length === 0) {
      return res.status(400).json({ code: 400, message: '请求体不能为空' });
    }

    for (const [key, value] of Object.entries(updates)) {
      // api_key: 跳过脱敏值（用户未修改）
      if (key === 'api_key') {
        if (!value || isMasked(value)) continue;
        if (!value.startsWith('sk-')) {
          return res.status(400).json({ code: 400, message: 'API 密钥必须以 sk- 开头' });
        }
      }

      await pool.query(
        'INSERT INTO user_settings (user_id, setting_key, setting_value) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)',
        [req.user.id, key, value]
      );
    }

    // 返回更新后的完整设置
    const settings = await getUserSettings(req.user.id, req.user.username);
    res.json({ code: 200, message: '设置已保存', data: settings });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/settings/balance — 查询 DeepSeek 账户余额
 */
router.get('/balance', async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      'SELECT setting_value FROM user_settings WHERE user_id = ? AND setting_key = ?',
      [req.user.id, 'api_key']
    );

    const apiKey = rows.length > 0 ? rows[0].setting_value : null;

    if (!apiKey) {
      return res.json({
        code: 200,
        data: { configured: false, message: '请先配置 API 密钥' },
      });
    }

    const balance = await deepseek.getBalance(apiKey);
    if (!balance) {
      return res.json({
        code: 200,
        data: { configured: true, available: false, message: '无法获取余额，请检查 API 密钥是否正确' },
      });
    }

    res.json({
      code: 200,
      data: { configured: true, available: true, ...balance },
    });
  } catch (err) {
    next(err);
  }
});

// ==================== 记忆管理端点 (Phase 12) ====================

/**
 * GET /api/settings/memories — 获取当前用户所有记忆列表
 */
router.get('/memories', async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      'SELECT id, memory_key, memory_value, created_at, updated_at FROM memories WHERE user_id = ? ORDER BY updated_at DESC',
      [req.user.id]
    );
    res.json({ code: 200, data: rows });
  } catch (err) { next(err); }
});

/**
 * POST /api/settings/memories — 新增/更新一条记忆
 * Body: { key, value }
 */
router.post('/memories', async (req, res, next) => {
  try {
    const { key, value } = req.body;
    if (!key || !value) {
      return res.status(400).json({ code: 400, message: 'key 和 value 不能为空' });
    }
    await memory.saveMemory(req.user.id, key, value);
    const result = await memory.getMemory(req.user.id, key);
    res.status(201).json({ code: 201, message: '记忆已保存', data: result });
  } catch (err) { next(err); }
});

/**
 * PUT /api/settings/memories/:id — 修改记忆
 * Body: { key?, value? }
 */
router.put('/memories/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    const { key, value } = req.body;

    // 校验归属
    const [rows] = await pool.query(
      'SELECT id FROM memories WHERE id = ? AND user_id = ?',
      [id, req.user.id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ code: 404, message: '记忆不存在' });
    }

    const updates = [];
    const values = [];
    if (key)   { updates.push('memory_key = ?');   values.push(key.trim()); }
    if (value) { updates.push('memory_value = ?'); values.push(value.trim()); }

    if (updates.length === 0) {
      return res.status(400).json({ code: 400, message: '至少提供 key 或 value' });
    }

    values.push(id);
    await pool.query(`UPDATE memories SET ${updates.join(', ')} WHERE id = ?`, values);
    res.json({ code: 200, message: '记忆已更新' });
  } catch (err) { next(err); }
});

/**
 * DELETE /api/settings/memories/:id — 删除记忆
 */
router.delete('/memories/:id', async (req, res, next) => {
  try {
    const { id } = req.params;

    const [rows] = await pool.query(
      'SELECT id FROM memories WHERE id = ? AND user_id = ?',
      [id, req.user.id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ code: 404, message: '记忆不存在' });
    }

    await pool.query('DELETE FROM memories WHERE id = ?', [id]);
    res.json({ code: 200, message: '记忆已删除' });
  } catch (err) { next(err); }
});

module.exports = router;
