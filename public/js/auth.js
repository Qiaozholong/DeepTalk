/* ==========================================================
   DeepTalk V1.0 — 认证模块
   提供: Token 管理、API 请求封装、登录/注册/登出
   ========================================================== */

const Auth = (() => {
  const TOKEN_KEY = 'deeptalk_token';
  const USER_KEY = 'deeptalk_user';

  /* ---------- Token 管理 ---------- */
  function getToken() {
    return localStorage.getItem(TOKEN_KEY);
  }

  function setToken(token) {
    localStorage.setItem(TOKEN_KEY, token);
  }

  function removeToken() {
    localStorage.removeItem(TOKEN_KEY);
  }

  function getUser() {
    try {
      const raw = localStorage.getItem(USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function setUser(user) {
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  }

  function removeUser() {
    localStorage.removeItem(USER_KEY);
  }

  /* ---------- API 请求封装 ---------- */
  async function request(url, options = {}) {
    const token = getToken();
    const headers = {
      'Content-Type': 'application/json',
      ...options.headers,
    };
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const res = await fetch(url, { ...options, headers });
    const data = await res.json();

    if (data.code === 401) {
      // Token 过期或无效 → 清理并跳转登录
      removeToken();
      removeUser();
      if (window.location.pathname !== '/login.html') {
        window.location.href = '/login.html';
      }
    }

    return data;
  }

  /* ---------- API 方法 ---------- */
  const api = {
    get(url) {
      return request(url);
    },
    post(url, body) {
      return request(url, {
        method: 'POST',
        body: JSON.stringify(body),
      });
    },
    put(url, body) {
      return request(url, {
        method: 'PUT',
        body: JSON.stringify(body),
      });
    },
    delete(url) {
      return request(url, { method: 'DELETE' });
    },
  };

  /* ---------- 认证操作 ---------- */
  async function login(username, password) {
    const data = await api.post('/api/auth/login', { username, password });
    if (data.code === 200) {
      setToken(data.data.token);
      setUser(data.data.user);
    }
    return data;
  }

  async function register(username, password) {
    const data = await api.post('/api/auth/register', { username, password });
    return data;
  }

  function logout() {
    removeToken();
    removeUser();
    window.location.href = '/login.html';
  }

  function isLoggedIn() {
    return !!getToken() && !!getUser();
  }

  function requireAuth() {
    if (!isLoggedIn()) {
      window.location.href = '/login.html';
    }
  }

  /* ---------- 公开接口 ---------- */
  return {
    getToken,
    getUser,
    login,
    register,
    logout,
    isLoggedIn,
    requireAuth,
    api,
  };
})();
