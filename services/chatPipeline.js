const pool = require('../db');
const deepseek = require('./providers/deepseek');
const { memoryTools, executeToolCall } = require('./tools');
const memory = require('./memory');

/**
 * 最大 tool-calling 循环次数
 */
const MAX_TOOL_ROUNDS = 5;

/**
 * AI 处理管道 — 参考 Cherry Studio 三层中间件模式
 * 支持 tool-calling 循环（记忆工具自动调用）
 *
 * 流程: ① 预处理 → ② 模型调用（含 tool-calling 循环）→ ③ 后处理
 *
 * @param {number} conversationId — 对话 ID
 * @param {string} model — 模型名称 (如 deepseek-chat)
 * @param {string} userMessage — 用户最新消息内容
 * @param {object} [options] — 用户个性化设置
 * @param {string} [options.apiKey] — 用户自定义 API 密钥
 * @param {string} [options.systemPrompt] — 自定义系统提示词
 * @param {string} [options.assistantName] — 助手显示名称
 * @param {string} [options.userName] — 用户显示名称
 * @param {string} [options.reasoningEffort] — 推理深度 ('low' | 'medium' | 'high')
 * @param {number} [options.userId] — 用户 ID（记忆系统需要）
 * @returns {Promise<{content: string, reasoningContent: string|null, toolCalls: Array|null, promptTokens: number, completionTokens: number, assistantName: string, userName: string}>}
 */
async function processMessage(conversationId, model, userMessage, options = {}) {
  const systemPrompt = options.systemPrompt || '你是一个有帮助的 AI 助手。请用简洁、清晰的中文回答问题。';
  const assistantName = options.assistantName || 'DeepSeek';
  const userName = options.userName || 'User';
  const reasoningEffort = options.reasoningEffort || 'medium';
  const userId = options.userId;

  // ==================== ① 预处理 ====================
  // 注入记忆
  const memoriesText = userId ? await memory.formatMemoriesForPrompt(userId) : '';
  const systemContent = systemPrompt + memoriesText;

  // 从数据库拉取该对话的历史消息（按时间正序）
  const [historyRows] = await pool.query(
    'SELECT role, content FROM messages WHERE conversation_id = ? ORDER BY created_at ASC',
    [conversationId]
  );

  // 组装消息列表：system prompt + 历史消息 + 当前用户消息
  const messages = [
    {
      role: 'system',
      content: systemContent,
    },
    ...historyRows.map(row => ({
      role: row.role,
      content: row.content,
    })),
    {
      role: 'user',
      content: userMessage,
    },
  ];

  // ==================== ② Tool-Calling 循环 ====================
  let allToolCalls = [];
  let finalResult = null;

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const result = await deepseek.chat(messages, {
      apiKey: options.apiKey,
      model: model,
      reasoningEffort,
      tools: memoryTools,
    });

    // 检查是否有 tool_calls
    if (!result.toolCalls || result.toolCalls.length === 0) {
      // 无工具调用 → 最终回复
      finalResult = result;
      break;
    }

    // 记录本轮工具调用
    const roundCalls = [];
    for (const tc of result.toolCalls) {
      let toolResult;
      try {
        toolResult = await executeToolCall(
          tc.function.name,
          JSON.parse(tc.function.arguments || '{}'),
          userId || 0
        );
      } catch (parseErr) {
        toolResult = JSON.stringify({ error: '工具调用参数解析失败: ' + parseErr.message });
      }
      roundCalls.push({
        id:   tc.id,
        name: tc.function.name,
        args: JSON.parse(tc.function.arguments || '{}'),
        result: JSON.parse(toolResult),
      });
    }
    allToolCalls.push(...roundCalls);

    // 追加 assistant 消息（含 tool_calls）到上下文
    messages.push({
      role: 'assistant',
      content: result.content || null,
      tool_calls: result.toolCalls,
    });

    // 追加 tool 结果消息
    for (const tc of result.toolCalls) {
      let toolResult;
      try {
        toolResult = await executeToolCall(
          tc.function.name,
          JSON.parse(tc.function.arguments || '{}'),
          userId || 0
        );
      } catch (parseErr) {
        toolResult = JSON.stringify({ error: '工具调用参数解析失败: ' + parseErr.message });
      }
      messages.push({
        role: 'tool',
        tool_call_id: tc.id,
        content: toolResult,
      });
    }
  }

  // 如果没有最终回复（全部都是 tool calls），再做一次无工具调用
  if (!finalResult) {
    finalResult = await deepseek.chat(messages, {
      apiKey: options.apiKey,
      model: model,
      reasoningEffort,
      // 不传 tools → 强制生成文本回复
    });
  }

  // ==================== ③ 后处理 ====================
  // 返回结果给路由层，由路由层负责存储消息和 token 统计
  return {
    content: finalResult.content,
    reasoningContent: finalResult.reasoningContent,
    toolCalls: allToolCalls.length > 0 ? allToolCalls : null,
    promptTokens: finalResult.promptTokens,
    completionTokens: finalResult.completionTokens,
    assistantName,
    userName,
  };
}

module.exports = { processMessage };
