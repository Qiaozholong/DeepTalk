/* ==========================================================
   DeepTalk V1.0 — 聊天核心模块
   状态集中管理 + 统一渲染函数
   ========================================================== */

const Chat = (() => {
  /* ---------- 状态 ---------- */
  const state = {
    conversations: [],
    currentConvId: null,
    messages: [],
    pagination: { page: 1, pageSize: 20, total: 0, totalPages: 0 },
    loading: false,
    sending: false,
    user: Auth.getUser(),
    settings: {},
  };

  /* ---------- DOM 引用缓存 ---------- */
  let dom = {};

  function cacheDom() {
    dom = {
      convList: document.getElementById('conv-list'),
      sidebar: document.getElementById('sidebar'),
      mobileOverlay: document.getElementById('mobile-overlay'),
      menuBtn: document.getElementById('menu-btn'),
      menuBtnMobile: document.getElementById('menu-btn-mobile'),
      userName: document.getElementById('user-name'),
      chatHeader: document.getElementById('chat-header'),
      chatTitle: document.getElementById('chat-title'),
      modelSelect: document.getElementById('model-select'),
      messagesContainer: document.getElementById('messages-container'),
      emptyState: document.getElementById('empty-state'),
      loadMore: document.getElementById('load-more'),
      messageInput: document.getElementById('message-input'),
      sendBtn: document.getElementById('send-btn'),
      btnNewConv: document.getElementById('btn-new-conv'),
      btnLogout: document.getElementById('btn-logout'),
      btnExport: document.getElementById('btn-export'),
      btnGoSettings: document.getElementById('btn-go-settings'),
      promptGuide: document.getElementById('prompt-guide'),
      btnSettings: document.getElementById('btn-settings'),
      effortSelect:     document.getElementById('effort-select'),
    };
  }

  /* ---------- Toast ---------- */
  function showToast(message, type = 'info') {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 3000);
  }

  /* ---------- 时间格式化 ---------- */
  function formatTime(isoString) {
    const d = new Date(isoString);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function shortTime(isoString) {
    const d = new Date(isoString);
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    if (d.toDateString() === now.toDateString()) {
      return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    }
    return `${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  /* =============================================
     渲染函数
     ============================================= */

  /* 渲染对话列表 */
  function renderConvList() {
    if (!dom.convList) return;

    if (state.conversations.length === 0) {
      dom.convList.innerHTML = '<div style="text-align:center;color:var(--text-tertiary);padding:24px 12px;font-size:13px;">暂无对话</div>';
      return;
    }

    dom.convList.innerHTML = state.conversations.map(conv => `
      <div class="conv-item ${conv.id === state.currentConvId ? 'active' : ''}"
           data-id="${conv.id}">
        <span class="title" title="${escapeHtml(conv.title)}">${escapeHtml(conv.title)}</span>
        <span class="conv-actions">
          <button class="btn-rename" data-id="${conv.id}" title="重命名">&#9998;</button>
          <button class="btn-delete" data-id="${conv.id}" title="删除">&#10005;</button>
        </span>
      </div>
    `).join('');

    // 绑定事件
    dom.convList.querySelectorAll('.conv-item').forEach(item => {
      item.addEventListener('click', (e) => {
        if (e.target.closest('.conv-actions')) return;
        selectConversation(parseInt(item.dataset.id));
      });
    });

    dom.convList.querySelectorAll('.btn-rename').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        renameConversation(parseInt(btn.dataset.id));
      });
    });

    dom.convList.querySelectorAll('.btn-delete').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        deleteConversation(parseInt(btn.dataset.id));
      });
    });
  }

  /* 渲染聊天头部 */
  function renderChatHeader() {
    const conv = state.conversations.find(c => c.id === state.currentConvId);
    dom.chatTitle.textContent = conv ? conv.title : 'DeepTalk';
    dom.chatHeader.style.display = state.currentConvId ? 'flex' : 'none';
    // 同步模型下拉
    if (conv && dom.modelSelect) {
      dom.modelSelect.value = conv.model || 'deepseek-v4-flash';
    }
    // 同步思维深度下拉
    if (conv && dom.effortSelect) {
      dom.effortSelect.value = conv.reasoning_effort || 'medium';
    }
  }

  /* 渲染消息列表 */
  function renderMessages() {
    const container = dom.messagesContainer;
    if (!container) return;

    // 分页加载更多按钮
    const loadMoreHtml = state.pagination.page < state.pagination.totalPages
      ? `<div class="load-more" id="load-more-btn-area"><button id="btn-load-more">加载更早的消息</button></div>`
      : '';

    if (state.messages.length === 0) {
      container.innerHTML = loadMoreHtml;
      dom.emptyState.style.display = 'flex';
    } else {
      dom.emptyState.style.display = 'none';
      const assistantName = state.settings?.assistant_name || 'DeepSeek';
      const userName = state.settings?.user_name || state.user?.username || 'User';
      const msgsHtml = state.messages.map(msg => {
        // 工具调用卡片
        const toolCards = (msg.tool_calls || [])
          .map(tc => renderToolCallCard(tc))
          .join('');
        // 思考块
        const reasoningBlock = renderReasoningBlock(msg);
        return `
        <div class="message ${msg.role}" data-id="${msg.id}">
          <div class="sender-name">${escapeHtml(msg.role === 'assistant' ? assistantName : userName)}</div>
          ${toolCards}
          ${reasoningBlock}
          <div class="bubble">${escapeHtml(msg.content)}</div>
          <div class="meta">
            <span class="time">${formatTime(msg.created_at)}</span>
            ${msg.prompt_tokens || msg.completion_tokens
              ? `<span class="tokens">
                   ${msg.prompt_tokens ? '↑' + msg.prompt_tokens : ''}
                   ${msg.prompt_tokens && msg.completion_tokens ? ' / ' : ''}
                   ${msg.completion_tokens ? '↓' + msg.completion_tokens : ''}
                 </span>`
              : ''}
            <span class="msg-actions">
              <button class="btn-msg-delete" data-id="${msg.id}">删除</button>
            </span>
          </div>
        </div>
      `}).join('');

      container.innerHTML = loadMoreHtml + msgsHtml;

      // 绑定加载更多
      const loadMoreBtn = container.querySelector('#btn-load-more');
      if (loadMoreBtn) {
        loadMoreBtn.addEventListener('click', loadMoreMessages);
      }

      // 绑定删除
      container.querySelectorAll('.btn-msg-delete').forEach(btn => {
        btn.addEventListener('click', () => deleteMessage(parseInt(btn.dataset.id)));
      });

      // 滚动到底部 (仅首次加载)
      if (state.pagination.page === 1) {
        container.scrollTop = container.scrollHeight;
      }
    }
  }

  /* 添加加载中动画 */
  function showThinking() {
    const container = dom.messagesContainer;
    const thinking = document.createElement('div');
    thinking.className = 'thinking';
    thinking.id = 'thinking-indicator';
    thinking.innerHTML = '<span></span><span></span><span></span>';
    container.appendChild(thinking);
    container.scrollTop = container.scrollHeight;
  }

  function hideThinking() {
    const el = document.getElementById('thinking-indicator');
    if (el) el.remove();
  }

  /* =============================================
     数据操作
     ============================================= */

  /* 加载对话列表 */
  async function loadConversations() {
    try {
      const res = await Auth.api.get('/api/conversations');
      if (res.code === 200) {
        state.conversations = res.data || [];
        renderConvList();
      }
    } catch (e) {
      console.error('加载对话列表失败:', e);
    }
  }

  /* 选择对话 */
  async function selectConversation(convId) {
    if (state.currentConvId === convId) return;
    state.currentConvId = convId;
    state.messages = [];
    state.pagination = { page: 1, pageSize: 20, total: 0, totalPages: 0 };

    renderConvList();
    renderChatHeader();
    updatePromptGuide();

    // 关闭移动端侧边栏
    closeSidebar();

    await loadMessages(1);
    dom.messageInput.focus();
  }

  /* 加载消息 */
  async function loadMessages(page = 1) {
    if (!state.currentConvId || state.loading) return;

    state.loading = true;
    try {
      const res = await Auth.api.get(
        `/api/conversations/${state.currentConvId}/messages?page=${page}&pageSize=${state.pagination.pageSize}`
      );
      if (res.code === 200) {
        if (page === 1) {
          state.messages = res.data.messages || [];
        } else {
          // 加载更早的消息 → 插入到头部
          const oldScrollHeight = dom.messagesContainer.scrollHeight;
          state.messages = [...(res.data.messages || []), ...state.messages];
          // 保持滚动位置
          requestAnimationFrame(() => {
            dom.messagesContainer.scrollTop = dom.messagesContainer.scrollHeight - oldScrollHeight;
          });
        }
        state.pagination = res.data.pagination;
        renderMessages();
      }
    } catch (e) {
      console.error('加载消息失败:', e);
    } finally {
      state.loading = false;
    }
  }

  /* 加载更多消息 */
  function loadMoreMessages() {
    if (state.pagination.page < state.pagination.totalPages) {
      loadMessages(state.pagination.page + 1);
    }
  }

  /* 新建对话 */
  async function createConversation() {
    try {
      const res = await Auth.api.post('/api/conversations', {});
      if (res.code === 201) {
        state.conversations.unshift(res.data);
        renderConvList();
        selectConversation(res.data.id);
        showToast('对话创建成功', 'success');
      }
    } catch (e) {
      showToast('创建对话失败', 'error');
    }
  }

  /* 重命名对话 */
  async function renameConversation(convId) {
    const conv = state.conversations.find(c => c.id === convId);
    if (!conv) return;

    const newTitle = prompt('请输入新标题', conv.title);
    if (!newTitle || newTitle.trim() === '') return;

    try {
      const res = await Auth.api.put(`/api/conversations/${convId}`, { title: newTitle.trim() });
      if (res.code === 200) {
        conv.title = newTitle.trim();
        renderConvList();
        if (convId === state.currentConvId) renderChatHeader();
        showToast('重命名成功', 'success');
      } else {
        showToast(res.message || '重命名失败', 'error');
      }
    } catch (e) {
      showToast('重命名失败', 'error');
    }
  }

  /* 删除对话 */
  async function deleteConversation(convId) {
    if (!confirm('确定要删除此对话吗？所有消息将被永久删除。')) return;

    try {
      const res = await Auth.api.delete(`/api/conversations/${convId}`);
      if (res.code === 200) {
        state.conversations = state.conversations.filter(c => c.id !== convId);
        if (state.currentConvId === convId) {
          state.currentConvId = null;
          state.messages = [];
          state.pagination = { page: 1, pageSize: 20, total: 0, totalPages: 0 };
          renderChatHeader();
          renderMessages();
        }
        renderConvList();
        showToast('对话已删除', 'success');
      } else {
        showToast(res.message || '删除失败', 'error');
      }
    } catch (e) {
      showToast('删除失败', 'error');
    }
  }

  /* 发送消息 */
  async function sendMessage() {
    if (!state.currentConvId || state.sending) return;

    const content = dom.messageInput.value.trim();
    if (!content) return;

    state.sending = true;
    dom.sendBtn.disabled = true;
    dom.messageInput.value = '';
    dom.messageInput.style.height = 'auto';

    // 显示临时用户消息
    const tempUserMsg = {
      id: 0,
      conversation_id: state.currentConvId,
      role: 'user',
      content,
      model: null,
      prompt_tokens: 0,
      completion_tokens: 0,
      created_at: new Date().toISOString(),
    };
    state.messages.push(tempUserMsg);
    renderMessages();
    dom.messagesContainer.scrollTop = dom.messagesContainer.scrollHeight;

    showThinking();

    try {
      const body = { content };
      const res = await Auth.api.post(`/api/conversations/${state.currentConvId}/messages`, body);
      if (res.code === 201 || res.code === 200) {
        // 替换临时消息为服务器返回的真实消息
        const realUserMsg = res.data.userMessage;
        const assistantMsg = res.data.assistantMessage;

        // 找到临时消息并替换
        const tempIdx = state.messages.findIndex(m => m.id === 0);
        if (tempIdx !== -1) {
          state.messages[tempIdx] = realUserMsg;
        }

        if (assistantMsg) {
          state.messages.push(assistantMsg);
        } else {
          // AI 失败但消息已发送
          showToast(res.message || 'AI 回复失败', 'error');
        }

        // 更新 token 统计
        state.pagination.total = (state.pagination.total || 0) + 2;
        renderMessages();
        dom.messagesContainer.scrollTop = dom.messagesContainer.scrollHeight;

        // 刷新对话列表（更新排序）
        await loadConversations();
      } else {
        showToast(res.message || '发送失败', 'error');
        // 移除临时消息
        state.messages = state.messages.filter(m => m.id !== 0);
        renderMessages();
      }
    } catch (e) {
      showToast('网络错误，请重试', 'error');
      state.messages = state.messages.filter(m => m.id !== 0);
      renderMessages();
    } finally {
      hideThinking();
      state.sending = false;
      dom.sendBtn.disabled = false;
      dom.messageInput.focus();
    }
  }

  /* 删除消息 */
  async function deleteMessage(msgId) {
    if (!confirm('确定要删除此消息吗？')) return;

    try {
      const res = await Auth.api.delete(`/api/messages/${msgId}`);
      if (res.code === 200) {
        state.messages = state.messages.filter(m => m.id !== msgId);
        state.pagination.total = Math.max(0, (state.pagination.total || 1) - 1);
        renderMessages();
        showToast('消息已删除', 'success');
      } else {
        showToast(res.message || '删除失败', 'error');
      }
    } catch (e) {
      showToast('删除失败', 'error');
    }
  }

  /* ---------- 工具 ---------- */
  function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }

  /* ---------- 侧边栏 ---------- */
  function toggleSidebar() {
    dom.sidebar.classList.toggle('open');
    dom.mobileOverlay.classList.toggle('show');
  }

  function closeSidebar() {
    dom.sidebar.classList.remove('open');
    dom.mobileOverlay.classList.remove('show');
  }

  /* =============================================
     Phase 9: 主题 / 设置 / 模型切换 / 导出 / 引导条
     ============================================= */

  /* 加载主题（从已缓存的 settings 中读取） */
  function loadTheme() {
    const theme = state.settings?.theme || 'light';
    document.documentElement.setAttribute('data-theme', theme);
  }

  /* 加载设置 */
  async function loadSettings() {
    try {
      const res = await Auth.api.get('/api/settings');
      state.settings = res.data || {};
    } catch { state.settings = {}; }
  }

  /* 模型下拉切换 */
  async function onModelChange() {
    const newModel = dom.modelSelect.value;
    const conv = state.conversations.find(c => c.id === state.currentConvId);
    if (!conv || conv.model === newModel) return;
    try {
      await Auth.api.put(`/api/conversations/${state.currentConvId}`, { model: newModel });
      conv.model = newModel;
      showToast(`模型已切换为 ${newModel}`, 'success');
    } catch { showToast('切换模型失败', 'error'); }
  }

  /* 导出对话 JSON 下载 */
  async function exportConversation() {
    if (!state.currentConvId) return showToast('请先选择对话', 'info');
    try {
      const res = await Auth.api.get(`/api/conversations/${state.currentConvId}/export`);
      const blob = new Blob([JSON.stringify(res.data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `DeepTalk_${state.currentConvId}_${Date.now()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('导出成功', 'success');
    } catch { showToast('导出失败', 'error'); }
  }

  /* 对话级 Prompt 引导条更新 */
  function updatePromptGuide() {
    const conv = state.conversations.find(c => c.id === state.currentConvId);
    if (!conv) {
      dom.promptGuide.style.display = 'none';
      return;
    }

    dom.promptGuide.classList.remove('expanded');

    const DEFAULT_PROMPT = '你是一个有帮助的 AI 助手。请用简洁、清晰的中文回答问题。';
    let label, resetDisplay = 'none';

    if (conv.system_prompt) {
      label = '对话自定义 Prompt';
      resetDisplay = '';
    } else {
      const isDefault = state.settings?.system_prompt === DEFAULT_PROMPT || !state.settings?.system_prompt;
      label = isDefault ? '全局默认 Prompt' : '全局自定义 Prompt';
    }

    dom.promptGuide.innerHTML = `
      <span class="prompt-label" id="prompt-source-label">${label}</span>
      <span class="prompt-toggle">&#9660;</span>
      <span class="prompt-actions" id="prompt-actions">
        <button class="btn btn-sm" id="btn-edit-prompt">编辑</button>
        <button class="btn btn-sm" id="btn-reset-prompt" style="display:${resetDisplay};">恢复全局</button>
      </span>
    `;
    dom.promptGuide.style.display = 'flex';

    // 重新绑定子元素事件
    const editBtn = document.getElementById('btn-edit-prompt');
    const resetBtn = document.getElementById('btn-reset-prompt');
    if (editBtn) editBtn.addEventListener('click', (e) => { e.stopPropagation(); showPromptEditor(); });
    if (resetBtn) {
      resetBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        await Auth.api.put(`/api/conversations/${state.currentConvId}`, { system_prompt: null });
        conv.system_prompt = null;
        showToast('已恢复为全局默认 Prompt', 'success');
        updatePromptGuide();
      });
    }
  }

  /* 展开编辑器修改对话级 prompt */
  function showPromptEditor() {
    const conv = state.conversations.find(c => c.id === state.currentConvId);
    const currentPrompt = conv?.system_prompt || state.settings?.system_prompt || '你是一个有帮助的 AI 助手。请用简洁、清晰的中文回答问题。';
    dom.promptGuide.innerHTML = `
      <textarea id="prompt-editor" rows="4" style="flex:1;padding:8px 12px;background:var(--bg-input);border:1px solid var(--border-color);border-radius:var(--radius-sm);color:var(--text-primary);font-size:13px;resize:vertical;min-height:80px;">${escapeHtml(currentPrompt)}</textarea>
      <button class="btn btn-sm btn-primary" id="btn-save-prompt">保存</button>
      <button class="btn btn-sm" id="btn-cancel-prompt">取消</button>
    `;
    document.getElementById('btn-save-prompt').addEventListener('click', async () => {
      const val = document.getElementById('prompt-editor').value.trim();
      try {
        if (val) {
          await Auth.api.put(`/api/conversations/${state.currentConvId}`, { system_prompt: val });
          conv.system_prompt = val;
          showToast('对话 Prompt 已更新', 'success');
        } else {
          await Auth.api.put(`/api/conversations/${state.currentConvId}`, { system_prompt: null });
          conv.system_prompt = null;
          showToast('已恢复为全局 Prompt', 'success');
        }
        updatePromptGuide();
      } catch { showToast('保存失败', 'error'); }
    });
    document.getElementById('btn-cancel-prompt').addEventListener('click', () => {
      updatePromptGuide();
    });
  }

  /* =============================================
     Phase 14: 思维深度 / 思考块 / 工具卡片
     ============================================= */

  /* ---------- 思维深度切换 ---------- */
  async function onEffortChange() {
    const newEffort = dom.effortSelect.value;
    const conv = state.conversations.find(c => c.id === state.currentConvId);
    if (!conv || conv.reasoning_effort === newEffort) return;
    try {
      await Auth.api.put(`/api/conversations/${state.currentConvId}`, { reasoning_effort: newEffort });
      conv.reasoning_effort = newEffort;
      showToast(`思维深度切换为 ${newEffort}`, 'success');
    } catch { showToast('切换失败', 'error'); }
  }

  /* ---------- 思考块渲染 ---------- */
  function renderReasoningBlock(msg) {
    if (!msg.reasoning_content) return '';
    return `
      <div class="reasoning-block collapsed" data-msg-id="${msg.id}">
        <div class="reasoning-header" onclick="this.parentElement.classList.toggle('collapsed')">
          <span class="reasoning-title">思考过程</span>
          <span class="reasoning-toggle">▶</span>
        </div>
        <div class="reasoning-content">${escapeHtml(msg.reasoning_content)}</div>
      </div>
    `;
  }

  /* ---------- 工具调用卡片渲染 ---------- */
  function renderToolCallCard(toolCall) {
    return `
      <div class="tool-call-card">
        <div class="tool-call-header">
          <span class="tool-call-name">调用了 ${escapeHtml(toolCall.name)} 工具</span>
        </div>
        <details class="tool-call-details">
          <summary>查看详情</summary>
          <div class="tool-call-args">
            <strong>参数：</strong>
            <pre>${escapeHtml(JSON.stringify(toolCall.args, null, 2))}</pre>
          </div>
          <div class="tool-call-result">
            <strong>结果：</strong>
            <pre>${escapeHtml(JSON.stringify(toolCall.result, null, 2))}</pre>
          </div>
        </details>
      </div>
    `;
  }

  /* =============================================
     初始化
     ============================================= */
  function init() {
    Auth.requireAuth();

    cacheDom();

    const user = Auth.getUser();
    if (user && dom.userName) {
      dom.userName.textContent = user.username;
    }

    // Phase 14: 加载设置 → 主题 / 引导条
    loadSettings().then(() => {
      loadTheme();
      updatePromptGuide();
    });

    // 事件绑定
    if (dom.btnNewConv) dom.btnNewConv.addEventListener('click', createConversation);
    if (dom.btnLogout) dom.btnLogout.addEventListener('click', () => Auth.logout());
    if (dom.menuBtn) dom.menuBtn.addEventListener('click', closeSidebar);
    if (dom.menuBtnMobile) dom.menuBtnMobile.addEventListener('click', toggleSidebar);
    if (dom.mobileOverlay) dom.mobileOverlay.addEventListener('click', closeSidebar);

    // Phase 9: 模型下拉 / 导出 / 设置跳转
    if (dom.modelSelect) dom.modelSelect.addEventListener('change', onModelChange);
    if (dom.btnExport) dom.btnExport.addEventListener('click', exportConversation);
    if (dom.btnGoSettings) dom.btnGoSettings.addEventListener('click', () => {
      window.location.href = '/settings.html';
    });
    if (dom.btnSettings) dom.btnSettings.addEventListener('click', () => {
      window.location.href = '/settings.html';
    });
    // 引导条折叠切换
    if (dom.promptGuide) {
      dom.promptGuide.addEventListener('click', (e) => {
        if (e.target.closest('button') || e.target.closest('textarea')) return;
        dom.promptGuide.classList.toggle('expanded');
      });
    }

    // Phase 14: 思维深度
    if (dom.effortSelect) dom.effortSelect.addEventListener('change', onEffortChange);

    // 发送消息
    if (dom.sendBtn) dom.sendBtn.addEventListener('click', sendMessage);
    if (dom.messageInput) {
      dom.messageInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          sendMessage();
        }
      });
      // 自动调整高度
      dom.messageInput.addEventListener('input', () => {
        dom.messageInput.style.height = 'auto';
        dom.messageInput.style.height = Math.min(dom.messageInput.scrollHeight, 150) + 'px';
      });
    }

    // 加载对话列表
    loadConversations();

    // 初始状态：无选中对话
    renderMessages();
    renderChatHeader();
  }

  return { init, state };
})();

// 页面加载完成后初始化
document.addEventListener('DOMContentLoaded', () => Chat.init());
