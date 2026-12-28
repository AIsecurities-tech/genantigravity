/* Shared helpers for /app and /admin (vanilla JS, no build step). */
window.GA = (function () {
  'use strict';
  const token = () => localStorage.getItem('authToken');
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const md = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/`(.+?)`/g, '<code>$1</code>');
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const ago = (iso) => {
    if (!iso) return '';
    const s = (Date.now() - new Date(iso).getTime()) / 1000;
    if (s < 60) return 'just now';
    if (s < 3600) return `${Math.floor(s / 60)}m ago`;
    if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
    return new Date(iso).toLocaleDateString();
  };

  function toLogin() {
    localStorage.removeItem('authToken');
    localStorage.removeItem('user');
    location.href = GA_PATH('/login') + '?next=' + encodeURIComponent(location.pathname);
  }

  async function api(path, opts = {}) {
    const headers = { Authorization: `Bearer ${token()}` };
    if (opts.body !== undefined && !(opts.body instanceof FormData)) headers['Content-Type'] = 'application/json';
    const r = await fetch(path, { method: opts.method || (opts.body !== undefined ? 'POST' : 'GET'), headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined });
    if (r.status === 401) { toLogin(); throw new Error('Session expired'); }
    if (opts.raw) {
      if (!r.ok) { const d = await r.json().catch(() => ({})); throw new Error(errText(d)); }
      return r;
    }
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(errText(d));
    return d;
  }
  function errText(d) {
    const x = d.detail ?? d.error ?? 'Request failed';
    if (typeof x === 'string') return x;
    if (x.errors) return x.errors.join('; ');
    return JSON.stringify(x);
  }

  async function download(path, fallbackName, body) {
    const r = await api(path, { raw: true, ...(body ? { body } : {}) });
    const blob = await r.blob();
    const cd = r.headers.get('Content-Disposition') || '';
    const m = cd.match(/filename="?([^";]+)"?/);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = m ? m[1] : fallbackName;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    return r;
  }

  function toast(msg, kind = 'ok') {
    let host = $('.toast');
    if (!host) { host = document.createElement('div'); host.className = 'toast'; document.body.appendChild(host); }
    const el = document.createElement('div');
    el.className = kind;
    el.textContent = msg;
    host.appendChild(el);
    setTimeout(() => el.remove(), kind === 'err' ? 6000 : 3500);
  }

  function modal(title, html, onMount) {
    let bg = $('#modalBg');
    if (!bg) {
      bg = document.createElement('div'); bg.id = 'modalBg'; bg.className = 'modal-bg';
      bg.innerHTML = '<div class="card modal"><div class="row" style="justify-content:space-between;margin-bottom:14px"><h3 id="modalTitle" style="margin:0"></h3><button class="x" id="modalX">×</button></div><div id="modalBody"></div></div>';
      document.body.appendChild(bg);
      bg.addEventListener('click', (e) => { if (e.target === bg) close(); });
      $('#modalX').onclick = close;
    }
    $('#modalTitle').textContent = title;
    $('#modalBody').innerHTML = html;
    bg.classList.add('open');
    if (onMount) onMount($('#modalBody'));
    function close() { bg.classList.remove('open'); }
    return close;
  }
  const closeModal = () => { const bg = $('#modalBg'); if (bg) bg.classList.remove('open'); };

  async function session() {
    if (!token()) { toLogin(); return null; }
    try {
      const me = await api('/api/auth/me');
      if (me.scope !== 'full') { toLogin(); return null; }
      return me;
    } catch (e) { return null; }
  }

  async function logout() {
    await fetch('/api/auth/logout', { method: 'POST', headers: { Authorization: `Bearer ${token()}` } }).catch(() => {});
    localStorage.removeItem('authToken'); localStorage.removeItem('user');
    location.href = GA_PATH('/');
  }

  const statusPill = (s) => {
    const map = { succeeded: 'green', running: 'purple', queued: 'purple', pending_approval: 'amber', failed: 'red', rejected: 'red',
      open: 'red', reverted: 'green', pr_opened: 'purple', verified: 'green', pending_verification: 'amber', active: 'green', empty: 'gray', destroyed: 'gray' };
    return `<span class="pill ${map[s] || 'gray'}">${esc(String(s).replace(/_/g, ' '))}</span>`;
  };
  const sevPill = (s) => `<span class="pill ${{ critical: 'red', high: 'amber', medium: 'purple', low: 'gray' }[s] || 'gray'}">${esc(s)}</span>`;
  const roleLabel = (r) => ({ developer: 'Developer', tech_lead: 'Tech Lead / DevOps', security_auditor: 'Security / Compliance Auditor', super_admin: 'Super Admin' }[r] || r);

  return { api, download, toast, modal, closeModal, session, logout, esc, md, $, $$, ago, statusPill, sevPill, roleLabel, token };
})();
