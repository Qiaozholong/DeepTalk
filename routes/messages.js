const express = require('express');
const pool = require('../db');
const { processMessage } = require('../services/chatPipeline');
const deepseek = require('../services/providers/deepseek');

const router = express.Router();

/**
 * GET /api/conversations/:id/messages — 分页获取消息
 * Query: page (默认 1), pageSize (默认 20, 最大 100)
 *
 * 验证对话归属当前用户，按创建时间正序返回
 */
router.get('/conversations/:id/messages', async (req, res, next) => {
  try {
    const { id } = req.params;
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, parseInt(req.query.pageSize) || 20));
    const offset = (page - 1) * pageSize;

    // 校验对话归属
    const [convRows] = await pool.query(
      'SELECT id, title, model FROM conversations WHERE id = ? AND user_id = ?',
      [id, req.user.id]
    );
    if (convRows.length === 0) {
      return res.status(404).json({ code: 404, message: '对话不存在' });
    }

    // 查询消息（按时间正序）
    const [messages] = await pool.query(
      `SELECT id, conversation_id, role, content, reasoning_content, tool_calls, model, prompt_tokens, completion_tokens, created_at
       FROM messages
       WHERE conversation_id = ?
       ORDER BY created_at ASC
       LIMIT ? OFFSET ?`,
      [id, pageSize, offset]
    );

    // 查询总数
    const [countRows] = await pool.query(
      'SELECT COUNT(*) AS total FROM messages WHERE conversation_id = ?',
      [id]
    );
    const total = countRows[0].total;

    res.json({
      code: 200,
      data: {
        conversation: convRows[0],
        messages,
        pagination: {
          page,
          pageSize,
          total,
          totalPages: Math.ceil(total / pageSize),
        },
      },
    });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/conversations/:id/messages — 发送消息
 * Body: { content }
 *
 * 流程: 存用户消息 → AI 管道 → 存 AI 回复
 */
router.post('/conversations/:id/messages', async (req, res, next) => {
  try {
    const { id } = req.params;
    const { content } = req.body;

    // 参数校验
    if (!content || content.trim() === '') {
      return res.status(400).json({ code: 400, message: '消息内容不能为空' });
    }

    // 校验对话归属 + 获取 model + V3.0 字段
    const [convRows] = await pool.query(
      'SELECT id, title, model, system_prompt, title_auto, reasoning_effort FROM conversations WHERE id = ? AND user_id = ?',
      [id, req.user.id]
    );
    if (convRows.length === 0) {
      return res.status(404).json({ code: 404, message: '对话不存在' });
    }

    const conversation = convRows[0];
    const model = conversation.model || 'deepseek-v4-flash';

    // ① 存储用户消息
    const [userResult] = await pool.query(
      'INSERT INTO messages (conversation_id, role, content, model) VALUES (?, ?, ?, ?)',
      [id, 'user', content.trim(), model]
    );

    // 回查用户消息
    const [userMsgRows] = await pool.query(
      'SELECT id, conversation_id, role, content, model, prompt_tokens, completion_tokens, created_at FROM messages WHERE id = ?',
      [userResult.insertId]
    );

    // ② 查询用户设置
    let pipelineOptions = {};
    try {
      const [settingRows] = await pool.query(
        'SELECT setting_key, setting_value FROM user_settings WHERE user_id = ?',
        [req.user.id]
      );
      for (const row of settingRows) {
        if (row.setting_key === 'api_key' && row.setting_value) {
          pipelineOptions.apiKey = row.setting_value;
        } else if (row.setting_key === 'system_prompt' && row.setting_value) {
          pipelineOptions.systemPrompt = row.setting_value;
        } else if (row.setting_key === 'assistant_name' && row.setting_value) {
          pipelineOptions.assistantName = row.setting_value;
        } else if (row.setting_key === 'user_name' && row.setting_value) {
          pipelineOptions.userName = row.setting_value;
        }
      }
    } catch (settingErr) {
      console.error('[messages] 读取用户设置失败:', settingErr.message);
    }

    // 对话级 system_prompt（优先级高于全局设置）
    if (conversation.system_prompt) {
      pipelineOptions.systemPrompt = conversation.system_prompt;
    }
    // 对话级 reasoning_effort
    if (conversation.reasoning_effort) {
      pipelineOptions.reasoningEffort = conversation.reasoning_effort;
    }
    // 用户 ID（记忆系统需要）
    pipelineOptions.userId = req.user.id;

    // ③ 调用 AI 管道
    let aiResult;
    try {
      aiResult = await processMessage(id, model, content.trim(), pipelineOptions);
    } catch (aiErr) {
      // AI 调用失败时，返回用户消息和错误信息
      console.error('[chatPipeline] AI 调用失败:', aiErr.message);
      return res.status(200).json({
        code: 200,
        message: '消息已发送，但 AI 回复失败: ' + aiErr.message,
        data: {
          userMessage: userMsgRows[0],
          assistantMessage: null,
        },
      });
    }

    // ④ 存储 AI 回复（含 reasoning_content、tool_calls）
    const [assistantResult] = await pool.query(
      'INSERT INTO messages (conversation_id, role, content, reasoning_content, tool_calls, model, prompt_tokens, completion_tokens) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [id, 'assistant', aiResult.content, aiResult.reasoningContent || null, aiResult.toolCalls ? JSON.stringify(aiResult.toolCalls) : null, model, aiResult.promptTokens, aiResult.completionTokens]
    );

    // 回查 AI 消息
    const [assistantMsgRows] = await pool.query(
      'SELECT id, conversation_id, role, content, reasoning_content, tool_calls, model, prompt_tokens, completion_tokens, created_at FROM messages WHERE id = ?',
      [assistantResult.insertId]
    );

    // ⑤ 自动标题生成（首次消息交换 + title_auto=1 时）
    if (conversation.title_auto === 1) {
      const [countRows] = await pool.query(
        'SELECT COUNT(*) AS cnt FROM messages WHERE conversation_id = ?',
        [id]
      );
      if (countRows[0].cnt <= 2) {
        setImmediate(async () => {
          try {
            const titlePrompt = '请为以下对话生成一个简短的标题（5-15个字，不要引号，纯中文）：\n用户：' + content.trim().substring(0, 100) + '\nAI：' + aiResult.content.substring(0, 100);
            const titleResult = await deepseek.chat(
              [{ role: 'user', content: titlePrompt }],
              { model: 'deepseek-v4-flash', apiKey: pipelineOptions.apiKey }
            );
            const newTitle = titleResult.content?.trim()?.replace(/["「」『』]/g, '')?.substring(0, 50);
            if (newTitle && newTitle !== conversation.title) {
              await pool.query(
                'UPDATE conversations SET title = ? WHERE id = ? AND title_auto = 1',
                [newTitle, id]
              );
            }
          } catch (e) {
            console.error('[auto-title] 生成失败:', e.message);
          }
        });
      }
    }

    res.status(201).json({
      code: 201,
      message: '消息发送成功',
      data: {
        userMessage: userMsgRows[0],
        assistantMessage: assistantMsgRows[0],
      },
    });
  } catch (err) {
    next(err);
  }
});

/**
 * DELETE /api/messages/:id — 删除单条消息
 *
 * 验证消息所属对话归属于当前用户
 */
router.delete('/messages/:id', async (req, res, next) => {
  try {
    const { id } = req.params;

    // 查询消息是否存在 + 校验对话归属
    const [rows] = await pool.query(
      `SELECT m.id, m.conversation_id, c.user_id
       FROM messages m
       JOIN conversations c ON m.conversation_id = c.id
       WHERE m.id = ?`,
      [id]
    );

    if (rows.length === 0) {
      return res.status(404).json({ code: 404, message: '消息不存在' });
    }

    if (rows[0].user_id !== req.user.id) {
      return res.status(403).json({ code: 403, message: '无权操作此消息' });
    }

    await pool.query('DELETE FROM messages WHERE id = ?', [id]);

    res.json({ code: 200, message: '消息已删除' });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
