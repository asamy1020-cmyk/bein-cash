/* bein cash — shared API client.
   Uses the live Node backend when /api/health responds, otherwise falls back
   to a static preview so the GitHub Pages build keeps working. */
(function () {
  const base = new URL('.', document.currentScript.src);
  const stylesheet = document.createElement('link');
  stylesheet.rel = 'stylesheet';
  stylesheet.href = new URL('site.css?v=6', base).href;
  document.head.appendChild(stylesheet);
  const favicon = document.createElement('link');
  favicon.rel = 'icon';
  favicon.type = 'image/svg+xml';
  favicon.href = new URL('bein-cash-logo.svg', base).href;
  document.head.appendChild(favicon);
  window.BC_UI_READY = new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = new URL('site-ui.js?v=6', base).href;
    script.onload = resolve;
    script.onerror = resolve;
    document.head.appendChild(script);
  });
})();

(function () {
  const state = {
    mode: 'demo',
    user: null,
    balance: null,
    summary: null,
    ready: null,
    minWithdrawalCents: 10,
    referralRate: 0.05,
  };

  const LIVE_API_ORIGIN = 'https://bein-cash-production.up.railway.app';
  const apiOrigin = () => /\.github\.io$/i.test(location.hostname) ? LIVE_API_ORIGIN : '';
  const adminSurface = /(?:^|\/)(?:admin\.html|admin-login)(?:\/|$)/i.test(location.pathname);

  async function api(path, options = {}) {
    const requestPath = adminSurface && /^\/auth\//i.test(path) ? '/admin' + path : path;
    const response = await fetch(apiOrigin() + '/api' + requestPath, {
      method: options.method || 'GET',
      headers: options.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      credentials: 'include',
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }
    if (!response.ok) {
      const error = new Error((data && data.error) || 'Request failed');
      error.status = response.status;
      error.code = data && data.code;
      if (!adminSurface && ['high_ip_risk', 'vpn_detected', 'ip_check_unavailable'].includes(error.code)) {
        state.securityError = error;
        if (!/\/(?:login|register)\//.test(location.pathname)) showSecurityError(error);
      }
      throw error;
    }
    return data || {};
  }

  function toast(message) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(toast._timer);
    toast._timer = setTimeout(() => el.classList.remove('show'), 3000);
  }

  const money = (cents) => '$' + (Number(cents || 0) / 100).toFixed(2);

  function parseDate(value) {
    if (!value) return null;
    let text = String(value);
    if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(text)) text = text.replace(' ', 'T') + 'Z';
    const date = new Date(text);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  function fmtDate(value) {
    const date = parseDate(value);
    if (!date) return '—';
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }

  function fmtDateTime(value) {
    const date = parseDate(value);
    if (!date) return '—';
    return date.toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  }

  const escape = (value) =>
    String(value ?? '').replace(
      /[&<>'"]/g,
      (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[char]),
    );

  const STATUS_CLASS = {
    pending: 'pending',
    processing: 'processing',
    approved: 'processing',
    paid: 'completed',
    completed: 'completed',
    active: 'completed',
    rejected: 'rejected',
    suspended: 'rejected',
    closed: 'rejected',
    open: 'processing',
  };

  function statusPill(status) {
    const key = String(status || '').toLowerCase();
    const label = key ? key.charAt(0).toUpperCase() + key.slice(1) : '—';
    return `<span class="status ${STATUS_CLASS[key] || 'pending'}">${escape(label)}</span>`;
  }

  function basePrefix() {
    let segments = location.pathname.split('/').filter(Boolean);
    if (segments[0] === 'bein-cash') segments = segments.slice(1);
    if (segments.length && /\.[a-z0-9]+$/i.test(segments[segments.length - 1])) segments.pop();
    return '../'.repeat(segments.length);
  }

  /* Build a URL that works both on the live server (root) and on GitHub Pages (/bein-cash/). */
  function url(path) {
    const clean = String(path || '').replace(/^\/+/, '');
    return /\.github\.io$/i.test(location.hostname) ? basePrefix() + clean : '/' + clean;
  }

  function navigate(path) {
    location.href = url(path);
  }

  function demoBadge() {
    if (document.querySelector('.demo-badge')) return;
    const badge = document.createElement('div');
    badge.className = 'demo-badge';
    badge.title = 'Static preview. Run the Node server for accounts, balances and real payouts.';
    badge.textContent = 'Preview mode';
    document.body.appendChild(badge);
  }

  async function boot() {
    state.ready = (async () => {
      await window.BC_UI_READY;
      const onGithubPages = /\.github\.io$/i.test(location.hostname);
      try {
          const response = await fetch(apiOrigin() + '/api/health', { credentials: 'include' });
          const data = response.ok ? await response.json() : null;
          if (data && data.ok) state.mode = 'live';
      } catch {
        state.mode = 'demo';
      }
      document.documentElement.dataset.mode = state.mode;
      if (state.mode === 'live') {
        try {
          const session = await api('/auth/session');
          if (session.authenticated) {
            state.user = session.user;
            state.balance = session.balance;
            state.summary = session;
            state.minWithdrawalCents = session.minWithdrawalCents ?? 10;
          }
        } catch {
          state.user = null;
          state.balance = null;
          state.summary = null;
        }
      } else {
        demoBadge();
      }
      return state;
    })();
    return state.ready;
  }

  async function refresh() {
    if (state.mode !== 'live') return null;
    try {
      const me = await api(adminSurface ? '/auth/session' : '/auth/me');
      state.user = me.user;
      state.balance = me.balance;
      state.summary = me;
      state.minWithdrawalCents = me.minWithdrawalCents ?? 10;
      return me;
    } catch {
      return null;
    }
  }

  const isLive = () => state.mode === 'live';

  function showSecurityError(error) {
    let screen = document.getElementById('security-screen');
    if (!screen) {
      screen = document.createElement('section');
      screen.id = 'security-screen'; screen.className = 'security-screen'; screen.setAttribute('role', 'alert');
      screen.innerHTML = '<div><h1>Account security check</h1><p></p><button class="btn" type="button">Try again</button></div>';
      screen.querySelector('button').addEventListener('click', () => location.reload());
      document.body.appendChild(screen);
    }
    screen.querySelector('p').textContent = error.message;
  }

  /* Returns true when the page may continue. Redirects to login in live mode. */
  function guard() {
    if (state.securityError) { showSecurityError(state.securityError); return false; }
    if (!isLive()) return true;
    if (!state.user) {
      const next = encodeURIComponent(location.pathname + location.search);
      navigate('login/?next=' + next);
      return false;
    }
    return true;
  }

  function adminGuard() {
    if (!isLive()) return true;
    if (!state.user) {
      const next = encodeURIComponent(location.pathname + location.search);
      navigate('admin-login/?next=' + next);
      return false;
    }
    if (isLive() && state.user?.role !== 'admin') {
      toast('Administrator access required');
      setTimeout(() => navigate('admin-login/'), 900);
      return false;
    }
    return true;
  }

  function one(selector, value) {
    const el = typeof selector === 'string' ? document.querySelector(selector) : selector;
    if (el) el.textContent = value;
  }

  function all(selector, value) {
    document.querySelectorAll(selector).forEach((el) => {
      el.textContent = value;
    });
  }

  /* Fill every balance/user hook in the current page from cached state. */
  function setShell() {
    if (state.balance) {
      const b = state.balance;
      all('[data-balance]', money(b.available_cents || 0));
      all('[data-balance-pending]', money(b.pending_cents || 0));
      all('[data-balance-lifetime]', money(b.lifetime_cents || 0));
      all('[data-balance-referral]', money(b.referral_cents || 0));
    }
    if (!state.user) return;
    const user = state.user;
    all('[data-user-name]', user.name || 'Guest');
    all('[data-user-email]', user.email || '—');
    all('[data-user-first]', (user.name || 'there').split(/\s+/)[0]);
    all('[data-user-initial]', (user.name || 'A').trim().charAt(0).toUpperCase() || 'A');
    all('[data-member-since]', fmtDate(user.createdAt));
    const link = state.summary?.referralLink || '';
    if (link) {
      document.querySelectorAll('input[data-referral-link]').forEach((el) => {
        el.value = link;
      });
      document.querySelectorAll('[data-referral-link-text]').forEach((el) => {
        el.textContent = link;
      });
      document.querySelectorAll('[data-copy-referral]').forEach((el) => {
        el.dataset.copy = link;
      });
    }
    all('[data-referral-code]', user.referralCode || '—');
  }

  async function logout() {
    try {
      await api('/auth/logout', { method: 'POST' });
    } catch {
      /* ignore */
    }
    navigate(adminSurface ? 'admin-login/' : 'login/');
  }

  function showError(form, message) {
    let box = form.querySelector('.form-error');
    if (!box) {
      box = document.createElement('div');
      box.className = 'form-error';
      box.setAttribute('role', 'alert');
      form.prepend(box);
    }
    box.textContent = message;
    box.hidden = false;
  }

  function clearError(form) {
    const box = form.querySelector('.form-error');
    if (box) box.hidden = true;
  }

  async function copyText(text, message = 'Copied to clipboard') {
    try {
      await navigator.clipboard.writeText(text);
      toast(message);
    } catch {
      toast('Copy failed. Select the text and copy manually.');
    }
  }

  function setLoading(button, loading, label) {
    if (!button) return;
    if (loading) {
      button.dataset.label = window.BC_I18N?.original(button) || button.textContent;
      button.textContent = label || 'Please wait…';
      button.disabled = true;
    } else {
      button.textContent = button.dataset.label || button.textContent;
      button.disabled = false;
    }
  }

  function emptyRow(colspan, message) {
    return `<tr><td colspan="${colspan}" class="empty">${escape(message)}</td></tr>`;
  }

  /* Run a callback once the shell is ready and the page is allowed to render. */
  function page(callback, { admin = false } = {}) {
    boot().then(() => {
      if (admin ? !adminGuard() : !guard()) return;
      setShell();
      callback(state);
    });
  }

  window.BC = {
    S: state,
    api,
    boot,
    refresh,
    guard,
    adminGuard,
    page,
    isLive,
    url,
    navigate,
    toast,
    money,
    fmtDate,
    fmtDateTime,
    escape,
    statusPill,
    setShell,
    logout,
    showError,
    clearError,
    copyText,
    setLoading,
    emptyRow,
  };
})();
