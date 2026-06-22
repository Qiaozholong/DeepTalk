const express = require('express');
const pool = require('../db');

const router = express.Router();

/**
 * GET /api/conversations/export/all — 导出当前用户全部对话
 */
router.get('/export/all', async (req, res, next) => {
  try {
    const [convs] = await pool.query(
      'SELECT id, title, model, system_prompt, reasoning_effort, created_at FROM conversations WHERE user_id = ? ORDER BY created_at DESC',
      [req.user.id]
    );

    const conversations = [];
    for (const conv of convs) {
      const [msgs] = await pool.query(
        'SELECT role, content, reasoning_content, tool_calls, model, created_at FROM messages WHERE conversation_id = ? ORDER BY created_at ASC',
        [conv.id]
      );
      conversations.push({
        title: conv.title,
        model: conv.model,
        system_prompt: conv.system_prompt,
        reasoning_effort: conv.reasoning_effort,
        created_at: conv.created_at,
        messages: msgs,
      });
    }

    res.json({
      code: 200,
      data: {
        version: '2.0',
        exported_at: new Date().toISOString(),
        conversations,
      },
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/conversations — 获取当前用户的对话列表
 * 按创建时间倒序
 */
router.get('/', async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      'SELECT id, user_id, title, model, system_prompt, title_auto, reasoning_effort, created_at FROM conversations WHERE user_id = ? ORDER BY created_at DESC',
      [req.user.id]
    );

    res.json({
      code: 200,
      data: rows,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/conversations — 新建对话
 * Body: { title?, model?, system_prompt?, reasoning_effort? }
 */
router.post('/', async (req, res, next) => {
  try {
    const { title, model, system_prompt, reasoning_effort } = req.body;

    const [result] = await pool.query(
      'INSERT INTO conversations (user_id, title, model, system_prompt, reasoning_effort) VALUES (?, ?, ?, ?, ?)',
      [req.user.id, title || '新对话', model || 'deepseek-v4-flash', system_prompt || null, reasoning_effort || 'medium']
    );

    // 回查完整记录
    const [rows] = await pool.query(
      'SELECT id, user_id, title, model, system_prompt, title_auto, reasoning_effort, created_at FROM conversations WHERE id = ?',
      [result.insertId]
    );

    res.status(201).json({
      code: 201,
      message: '对话创建成功',
      data: rows[0],
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/conversations/:id/export — 导出单对话 JSON
 */
router.get('/:id/export', async (req, res, next) => {
  try {
    const { id } = req.params;

    // 校验归属
    const [convRows] = await pool.query(
      'SELECT id, title, model, system_prompt, reasoning_effort, created_at FROM conversations WHERE id = ? AND user_id = ?',
      [id, req.user.id]
    );
    if (convRows.length === 0) {
      return res.status(404).json({ code: 404, message: '对话不存在' });
    }

    const [msgs] = await pool.query(
      'SELECT role, content, reasoning_content, tool_calls, model, created_at FROM messages WHERE conversation_id = ? ORDER BY created_at ASC',
      [id]
    );

    res.json({
      code: 200,
      data: {
        version: '3.0',
        exported_at: new Date().toISOString(),
        conversations: [{
          title: convRows[0].title,
          model: convRows[0].model,
          system_prompt: convRows[0].system_prompt,
          reasoning_effort: convRows[0].reasoning_effort,
          created_at: convRows[0].created_at,
          messages: msgs,
        }],
      },
    });
  } catch (err) {
    next(err);
  }
});

/**
 * PUT /api/conversations/:id — 更新对话（title + model + system_prompt + reasoning_effort）
 * Body: { title?, model?, system_prompt?, reasoning_effort? }
 */
router.put('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;
    const { title, model, system_prompt, reasoning_effort } = req.body;

    // 至少传一个有效字段
    const hasAny = (title && title.trim() !== '') || (model && model.trim() !== '') || system_prompt !== undefined || reasoning_effort !== undefined;
    if (!hasAny) {
      return res.status(400).json({ code: 400, message: 'title / model / system_prompt / reasoning_effort 至少提供一个' });
    }

    // reasoning_effort 校验
    if (reasoning_effort !== undefined) {
      const valid = ['low', 'medium', 'high'];
      if (!valid.includes(reasoning_effort)) {
        return res.status(400).json({ code: 400, message: 'reasoning_effort 必须为 low/medium/high' });
      }
    }

    // 校验归属：只有创建者可以修改
    const [rows] = await pool.query(
      'SELECT id FROM conversations WHERE id = ? AND user_id = ?',
      [id, req.user.id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ code: 404, message: '对话不存在' });
    }

    // 动态构建 UPDATE
    const updates = [];
    const values = [];
    if (title && title.trim() !== '') {
      updates.push('title = ?');
      values.push(title.trim());
      updates.push('title_auto = 0');
    }
    if (model && model.trim() !== '') {
      updates.push('model = ?');
      values.push(model.trim());
    }
    if (system_prompt !== undefined) {
      updates.push('system_prompt = ?');
      values.push(system_prompt || null);
    }
    if (reasoning_effort !== undefined) {
      updates.push('reasoning_effort = ?');
      values.push(reasoning_effort);
    }
    values.push(id);
    await pool.query(`UPDATE conversations SET ${updates.join(', ')} WHERE id = ?`, values);

    res.json({ code: 200, message: '更新成功' });
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /api/conversations/:id — 删除对话（消息由 FK ON DELETE CASCADE 自动级联删除）
 */
router.delete('/:id', async (req, res, next) => {
  try {
    const { id } = req.params;

    // 校验归属
    const [rows] = await pool.query(
      'SELECT id FROM conversations WHERE id = ? AND user_id = ?',
      [id, req.user.id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ code: 404, message: '对话不存在' });
    }

    await pool.query('DELETE FROM conversations WHERE id = ?', [id]);

    res.json({ code: 200, message: '对话已删除' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
