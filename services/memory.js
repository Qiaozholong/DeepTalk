const pool = require('../db');

/**
 * 获取用户所有记忆 → key-value map
 * @param {number} userId
 * @returns {Promise<Array<{key: string, value: string}>>}
 */
async function getAllMemories(userId) {
  const [rows] = await pool.query(
    'SELECT memory_key, memory_value FROM memories WHERE user_id = ? ORDER BY updated_at DESC',
    [userId]
  );
  return rows.map(r => ({ key: r.memory_key, value: r.memory_value }));
}

/**
 * 格式化为系统注入文本
 * @param {number} userId
 * @returns {Promise<string>} 如 "[用户记忆]\n- 姓名: 张三\n- 职业: 程序员"
 */
async function formatMemoriesForPrompt(userId) {
  const memories = await getAllMemories(userId);
  if (memories.length === 0) return '';
  return '\n[用户记忆]\n' + memories.map((m, i) => `#${i + 1} ${m.key}: ${m.value}`).join('\n');
}

/**
 * 保存一条记忆（重复 key 则更新 value）
 * @param {number} userId
 * @param {string} key
 * @param {string} value
 * @returns {Promise<{key: string, value: string}>}
 */
async function saveMemory(userId, key, value) {
  await pool.query(
    'INSERT INTO memories (user_id, memory_key, memory_value) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE memory_value = VALUES(memory_value)',
    [userId, key.trim(), value.trim()]
  );
  return { key: key.trim(), value: value.trim() };
}

/**
 * 查询记忆（不传 key 返回全部）
 * @param {number} userId
 * @param {string} [key]
 * @returns {Promise<{key: string, value: string}|Array<{key: string, value: string}>|null>}
 */
async function getMemory(userId, key) {
  if (!key) return getAllMemories(userId);
  const [rows] = await pool.query(
    'SELECT memory_key, memory_value FROM memories WHERE user_id = ? AND memory_key = ?',
    [userId, key]
  );
  return rows.length > 0 ? { key: rows[0].memory_key, value: rows[0].memory_value } : null;
}

/**
 * 删除记忆
 * @param {number} userId
 * @param {string} key
 * @returns {Promise<boolean>}
 */
async function deleteMemory(userId, key) {
  const [result] = await pool.query(
    'DELETE FROM memories WHERE user_id = ? AND memory_key = ?',
    [userId, key]
  );
  return result.affectedRows > 0;
}

module.exports = { getAllMemories, formatMemoriesForPrompt, saveMemory, getMemory, deleteMemory };
