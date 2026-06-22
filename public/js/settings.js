/* ==========================================================
   DeepTalk V2.0 — 设置页面模块
   依赖: Auth (auth.js)
   ========================================================== */

const Settings = (() => {
  const state = {
    settings: {},
    balance: null,
    memories: [],     // [{id, memory_key, memory_value}]
    apiKeyTouched: false,
  };

  const DEFAULT_PROMPT = '你是一个有帮助的 AI 助手。请用简洁、清晰的中文回答问题。';

  /* ---------- DOM 缓存 ---------- */
  const $ = (sel) => document.querySelector(sel);

  /* ---------- Toast ---------- */
  function toast(message, type = 'info') {
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 2800);
  }

  /* ---------- 加载设置 ---------- */
  async function loadSettings() {
    try {
      const res = await Auth.api.get('/api/settings');
      if (res.code === 200) {
        state.settings = res.data;

        // 填表
        $('#api-key-input').value = res.data.api_key || '';
        $('#model-select').value = res.data.model || 'deepseek-v4-flash';
        $('#assistant-name-input').value = res.data.assistant_name || 'DeepSeek';
        $('#user-name-input').value = res.data.user_name || '';
        $('#system-prompt-input').value = res.data.system_prompt || DEFAULT_PROMPT;
        $('#theme-select').value = res.data.theme || 'light';

        // 思维深度
        $('#effort-low').checked    = (res.data.reasoning_effort === 'low');
        $('#effort-medium').checked = (res.data.reasoning_effort === 'medium' || !res.data.reasoning_effort);
        $('#effort-high').checked   = (res.data.reasoning_effort === 'high');

        // 主题预览
        previewTheme(res.data.theme || 'light');

        // 余额
        fetchBalance();
      } else {
        toast(res.message || '加载设置失败', 'error');
      }
    } catch (err) {
      toast('加载设置失败: ' + err.message, 'error');
    }
  }

  /* ---------- API 密钥 ---------- */
  function setupApiKey() {
    // 点击输入框时：如果是脱敏值则清空，标记为已修改
    $('#api-key-input').addEventListener('focus', () => {
      if (!state.apiKeyTouched && $('#api-key-input').value.includes('****')) {
        $('#api-key-input').value = '';
        $('#api-key-input').type = 'text';
        state.apiKeyTouched = true;
      }
    });

    // 切换可见性
    $('#toggle-key-vis').addEventListener('click', () => {
      const input = $('#api-key-input');
      input.type = input.type === 'password' ? 'text' : 'password';
    });

    // 保存
    $('#btn-save-apikey').addEventListener('click', async () => {
      const value = $('#api-key-input').value.trim();
      if (!value) {
        toast('请输入 API 密钥', 'error');
        return;
      }
      if (value.includes('****')) {
        // 用户未修改脱敏值
        toast('密钥未变更', 'info');
        return;
      }
      if (!value.startsWith('sk-')) {
        toast('API 密钥必须以 sk- 开头', 'error');
        return;
      }

      const res = await Auth.api.put('/api/settings', { api_key: value });
      if (res.code === 200) {
        state.settings.api_key = res.data.api_key;
        $('#api-key-input').value = res.data.api_key;
        $('#api-key-input').type = 'password';
        state.apiKeyTouched = false;
        toast('API 密钥已保存', 'success');
        showApiKeyStatus('');
      } else {
        toast(res.message || '保存失败', 'error');
      }
    });

    // 测试连接
    $('#btn-test-connection').addEventListener('click', async () => {
      const statusEl = $('#api-key-status');
      statusEl.textContent = '测试中…';
      statusEl.className = 'card-status';

      // 使用当前输入值或已存储的密钥
      let key = $('#api-key-input').value.trim();
      if (key.includes('****') && state.settings.api_key) {
        // 脱敏状态，先用 GET 读到的值尝试（但那是脱敏的）
        // 实际上需要从存储中读取 —— 我们调用 balance 来间接测试
        // balance 接口会读 db 中的真实 key
      }

      // 直接调用 balance 接口测试
      const res = await Auth.api.get('/api/settings/balance');
      if (res.code === 200) {
        if (res.data.available) {
          statusEl.textContent = '连接成功';
          statusEl.className = 'card-status success';
        } else if (res.data.configured) {
          statusEl.textContent = '错误: ' + res.data.message;
          statusEl.className = 'card-status error';
        } else {
          statusEl.textContent = '警告: ' + res.data.message;
          statusEl.className = 'card-status';
        }
      } else {
        statusEl.textContent = '测试失败';
        statusEl.className = 'card-status error';
      }
    });
  }

  function showApiKeyStatus(msg) {
    const el = $('#api-key-status');
    el.textContent = msg;
    el.className = 'card-status';
  }

  /* ---------- 模型 ---------- */
  function setupModel() {
    $('#btn-save-model').addEventListener('click', async () => {
      const model = $('#model-select').value;
      const res = await Auth.api.put('/api/settings', { model });
      if (res.code === 200) {
        state.settings.model = model;
        toast('模型已保存', 'success');
      } else {
        toast(res.message || '保存失败', 'error');
      }
    });
  }

  /* ---------- 名称 ---------- */
  function setupNames() {
    $('#btn-save-names').addEventListener('click', async () => {
      const assistant = $('#assistant-name-input').value.trim();
      const userName = $('#user-name-input').value.trim();
      if (!assistant && !userName) {
        toast('至少填写一项', 'error');
        return;
      }

      const body = {};
      if (assistant) body.assistant_name = assistant;
      if (userName) body.user_name = userName;

      const res = await Auth.api.put('/api/settings', body);
      if (res.code === 200) {
        state.settings.assistant_name = res.data.assistant_name;
        state.settings.user_name = res.data.user_name;
        toast('名称已保存', 'success');
      } else {
        toast(res.message || '保存失败', 'error');
      }
    });
  }

  /* ---------- System Prompt ---------- */
  function setupPrompt() {
    $('#btn-save-prompt').addEventListener('click', async () => {
      let prompt = $('#system-prompt-input').value.trim();
      if (!prompt) {
        prompt = DEFAULT_PROMPT;
        $('#system-prompt-input').value = DEFAULT_PROMPT;
      }

      const res = await Auth.api.put('/api/settings', { system_prompt: prompt });
      if (res.code === 200) {
        state.settings.system_prompt = prompt;
        toast('System Prompt 已保存', 'success');
      } else {
        toast(res.message || '保存失败', 'error');
      }
    });

    $('#btn-reset-prompt').addEventListener('click', () => {
      $('#system-prompt-input').value = DEFAULT_PROMPT;
    });
  }

  /* ---------- 主题 ---------- */
  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  function previewTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
  }

  function setupTheme() {
    // 实时预览
    $('#theme-select').addEventListener('change', () => {
      previewTheme($('#theme-select').value);
    });

    // 保存
    $('#btn-save-theme').addEventListener('click', async () => {
      const theme = $('#theme-select').value;
      const res = await Auth.api.put('/api/settings', { theme });
      if (res.code === 200) {
        state.settings.theme = theme;
        previewTheme(theme);
        toast('主题已保存', 'success');
      } else {
        toast(res.message || '保存失败', 'error');
      }
    });
  }

  /* ---------- 余额 ---------- */
  async function fetchBalance() {
    const display = $('#balance-display');
    const hint = $('#balance-hint');

    try {
      const res = await Auth.api.get('/api/settings/balance');
      if (res.code === 200) {
        state.balance = res.data;

        if (res.data.available) {
          display.style.display = '';
          $('#bal-total').textContent = '¥ ' + (Number(res.data.total_balance) || 0).toFixed(2);
          $('#bal-used').textContent = '¥ ' + (Number(res.data.total_used) || 0).toFixed(2);
          $('#bal-available').textContent = '¥ ' + (Number(res.data.total_available) || 0).toFixed(2);
          hint.textContent = '';
        } else {
          display.style.display = 'none';
          hint.textContent = res.data.message || '无法获取余额';
        }
      }
    } catch (err) {
      display.style.display = 'none';
      hint.textContent = '获取余额失败';
    }
  }

  function setupBalance() {
    $('#btn-refresh-balance').addEventListener('click', () => {
      fetchBalance();
    });
  }

  /* ---------- 思维深度 ---------- */
  function setupEffort() {
    $('#btn-save-effort').addEventListener('click', async () => {
      const effort = document.querySelector('input[name="reasoning_effort"]:checked')?.value;
      if (!effort) return;

      const res = await Auth.api.put('/api/settings', { reasoning_effort: effort });
      if (res.code === 200) {
        state.settings.reasoning_effort = effort;
        $('#effort-status').textContent = '已保存';
        $('#effort-status').className = 'card-status success';
      } else {
        $('#effort-status').textContent = '';
        toast(res.message || '保存失败', 'error');
      }
    });
  }

  /* ---------- 记忆管理 ---------- */
  async function loadMemories() {
    try {
      const res = await Auth.api.get('/api/settings/memories');
      if (res.code === 200) {
        state.memories = res.data || [];
        renderMemories();
      }
    } catch {
      state.memories = [];
      renderMemories();
    }
  }

  function renderMemories(filter) {
    const list = $('#memory-list');
    let items = state.memories;
    if (filter) {
      const q = filter.toLowerCase();
      items = items.filter(m =>
        (m.memory_key || '').toLowerCase().includes(q) ||
        (m.memory_value || '').toLowerCase().includes(q)
      );
    }

    if (!items || items.length === 0) {
      list.innerHTML = '<div class="memory-empty">暂无记忆</div>';
      return;
    }

    list.innerHTML = items.map(m => `
      <div class="memory-item" data-id="${m.id}">
        <div class="memory-item-info">
          <span class="memory-key">${escapeHtml(m.memory_key)}</span>
          <span class="memory-value">${escapeHtml(m.memory_value)}</span>
        </div>
        <div class="memory-item-actions">
          <button class="btn btn-sm" data-action="edit-memory" data-id="${m.id}">编辑</button>
          <button class="btn btn-sm btn-danger" data-action="delete-memory" data-id="${m.id}">删除</button>
        </div>
      </div>
    `).join('');
  }

  function setupMemories() {
    // 新增
    $('#btn-add-memory').addEventListener('click', async () => {
      const key = $('#memory-key-input').value.trim();
      const value = $('#memory-value-input').value.trim();
      if (!key || !value) return toast('请填写键名和内容', 'error');

      const res = await Auth.api.post('/api/settings/memories', { key, value });
      if (res.code === 201) {
        toast('记忆已添加', 'success');
        $('#memory-key-input').value = '';
        $('#memory-value-input').value = '';
        loadMemories();
      } else {
        toast(res.message || '添加失败', 'error');
      }
    });

    // 搜索
    $('#memory-search-input').addEventListener('input', () => {
      renderMemories($('#memory-search-input').value);
    });

    // 编辑 / 删除（事件委托）
    $('#memory-list').addEventListener('click', async (e) => {
      const btn = e.target.closest('button');
      if (!btn) return;

      const action = btn.dataset.action;
      const id = parseInt(btn.dataset.id);

      if (action === 'delete-memory') {
        if (!confirm('确定删除此记忆？')) return;
        const res = await Auth.api.delete(`/api/settings/memories/${id}`);
        if (res.code === 200) {
          toast('已删除', 'success');
          loadMemories();
        } else {
          toast(res.message || '删除失败', 'error');
        }
      }

      if (action === 'edit-memory') {
        const memory = state.memories.find(m => m.id === id);
        if (!memory) return;
        const newKey   = prompt('键名', memory.memory_key);
        const newValue = prompt('内容', memory.memory_value);
        if (!newKey && !newValue) return;

        const body = {};
        if (newKey)   body.key   = newKey.trim();
        if (newValue) body.value = newValue.trim();

        const res = await Auth.api.put(`/api/settings/memories/${id}`, body);
        if (res.code === 200) {
          toast('记忆已更新', 'success');
          loadMemories();
        } else {
          toast(res.message || '更新失败', 'error');
        }
      }
    });
  }

  /* ---------- 绑定事件 ---------- */
  function bindEvents() {
    setupApiKey();
    setupModel();
    setupNames();
    setupPrompt();
    setupTheme();
    setupBalance();
    setupEffort();
    setupMemories();
  }

  /* ---------- 初始化 ---------- */
  function init() {
    Auth.requireAuth();
    loadSettings();
    loadMemories();
    bindEvents();
  }

  return { init };
})();

document.addEventListener('DOMContentLoaded', () => {
  Settings.init();
});
