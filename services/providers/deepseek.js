require('dotenv').config();

const DEEPSEEK_API_KEY = process.env.DEEPSEEK_API_KEY;
const DEEPSEEK_BASE_URL = process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com/v1';

/**
 * 兼容映射：DB 中可能仍存旧模型名，请求层统一映射到新名
 */
function normalizeModel(model) {
  const map = {
    'deepseek-chat':      'deepseek-v4-flash',
    'deepseek-reasoner':  'deepseek-v4-pro',
  };
  return map[model] || model;
}

/**
 * DeepSeek Provider — 统一接口
 *
 * 参考 Cherry Studio / RikkaHub 的 Provider 抽象层设计
 *
 * @param {Array<{role: string, content: string}>} messages — 对话历史
 * @param {object} [options] — 动态参数
 * @param {string} [options.apiKey] — API 密钥，不传则 fallback .env
 * @param {string} [options.model] — 模型名称，不传则默认 deepseek-v4-flash
 * @param {string} [options.reasoningEffort] — 推理深度 ('low' | 'medium' | 'high')
 * @param {Array<object>} [options.tools] — function-calling 工具定义
 * @returns {Promise<{content: string, reasoningContent: string|null, toolCalls: Array|null, promptTokens: number, completionTokens: number}>}
 */
async function chat(messages, options = {}) {
  const apiKey = options.apiKey || DEEPSEEK_API_KEY;
  const rawModel = options.model || 'deepseek-v4-flash';
  const model = normalizeModel(rawModel);
  const reasoningEffort = options.reasoningEffort || null;
  const tools = options.tools || undefined;

  const body = { model, messages };

  // V4 Pro 时启用 thinking 模式
  if (model === 'deepseek-v4-pro') {
    body.thinking = { type: 'enabled' };
    if (reasoningEffort) {
      body.reasoning_effort = reasoningEffort;
    }
  }

  // 有 tools 时附带
  if (tools) {
    body.tools = tools;
  }

  const response = await fetch(`${DEEPSEEK_BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(`DeepSeek API 错误 (${response.status}): ${error.error?.message || response.statusText}`);
  }

  const data = await response.json();
  const choice = data.choices[0];

  return {
    content:          choice.message.content || '',
    reasoningContent: choice.message.reasoning_content || null,
    toolCalls:        choice.message.tool_calls || null,
    promptTokens:     data.usage?.prompt_tokens || 0,
    completionTokens: data.usage?.completion_tokens || 0,
  };
}

/**
 * 查询 DeepSeek 账户余额
 *
 * @param {string} [apiKey] — API 密钥，不传则 fallback .env
 * @returns {Promise<{total_balance: string, total_used: string, total_available: string}|null>}
 */
async function getBalance(apiKey) {
  const key = apiKey || DEEPSEEK_API_KEY;
  if (!key) return null;

  try {
    const response = await fetch('https://api.deepseek.com/user/balance', {
      headers: {
        'Authorization': `Bearer ${key}`,
      },
    });

    if (!response.ok) return null;

    const data = await response.json();
    const info = data.balance_infos?.[0] || {};
    return {
      total_balance: info.total_balance || '0',
      total_used: info.topped_up_balance
        ? String(parseFloat(info.total_balance || 0) - parseFloat(info.topped_up_balance || 0))
        : '0',
      total_available: info.topped_up_balance || '0',
    };
  } catch {
    return null;
  }
}

module.exports = { chat, getBalance, normalizeModel };
