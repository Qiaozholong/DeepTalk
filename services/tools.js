/**
 * Memory MCP 工具定义
 * 参考 Cherry Studio / RikkaHub 的 tool 抽象设计
 */
const memoryTools = [
  {
    type: 'function',
    function: {
      name: 'save_memory',
      description: '保存一条信息到用户记忆。当用户明确告诉你关于他们自己的重要信息时调用（如"我叫张三"、"我在北京工作"、"我的爱好是编程"）。不要为琐碎信息调用。',
      parameters: {
        type: 'object',
        properties: {
          key: {
            type: 'string',
            description: '记忆主题/键名，如"姓名"、"职业"、"编程语言偏好"'
          },
          value: {
            type: 'string',
            description: '记忆内容，如"张三"、"后端开发"、"Python"'
          }
        },
        required: ['key', 'value']
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'get_memory',
      description: '查询用户之前告诉你的信息。当你需要回忆用户背景以便更好地回答时调用。',
      parameters: {
        type: 'object',
        properties: {
          key: {
            type: 'string',
            description: '要查询的记忆键名。留空或不传则返回所有记忆。'
          }
        }
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'delete_memory',
      description: '删除一条用户记忆。当用户明确要求忘记某条信息时调用（如"忘记我的地址"）。',
      parameters: {
        type: 'object',
        properties: {
          key: {
            type: 'string',
            description: '要删除的记忆键名'
          }
        },
        required: ['key']
      }
    }
  }
];

/**
 * 执行工具调用
 * @param {string} name - 工具名
 * @param {object} args - 参数
 * @param {number} userId - 用户 ID
 * @returns {Promise<string>} 执行结果 JSON 字符串
 */
async function executeToolCall(name, args, userId) {
  const memory = require('./memory');

  switch (name) {
    case 'save_memory': {
      const result = await memory.saveMemory(userId, args.key, args.value);
      return JSON.stringify({ success: true, message: `已保存记忆: ${result.key}` });
    }
    case 'get_memory': {
      const result = await memory.getMemory(userId, args.key || null);
      return JSON.stringify(result || { message: '未找到相关记忆' });
    }
    case 'delete_memory': {
      const deleted = await memory.deleteMemory(userId, args.key);
      return JSON.stringify({ success: deleted, message: deleted ? `已删除记忆: ${args.key}` : '未找到该记忆' });
    }
    default:
      return JSON.stringify({ error: `未知工具: ${name}` });
  }
}

module.exports = { memoryTools, executeToolCall };
