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
    location.href = GA_PATH('/login') + '?next=' + encodeURIComponent(GA_REL(location.pathname) + location.search + location.hash);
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

  let modalOpener = null;
  let modalBackground = [];

  function closeModal() {
    const bg = $('#modalBg.open');
    if (!bg) return;
    bg.classList.remove('open');
    modalBackground.forEach(el => { el.inert = false; });
    modalBackground = [];
    let target = modalOpener;
    // Refreshing the drift list replaces the original patch button.
    if (target && !target.isConnected && target.dataset.pr) {
      target = $(`button[data-pr="${CSS.escape(target.dataset.pr)}"]`) || $('#detect');
    }
    modalOpener = null;
    target?.focus();
  }

  function modal(title, html, onMount) {
    let bg = $('#modalBg');
    if (!bg) {
      bg = document.createElement('div'); bg.id = 'modalBg'; bg.className = 'modal-bg';
      bg.innerHTML = '<div class="card modal" role="dialog" aria-modal="true" aria-labelledby="modalTitle"><div class="row" style="justify-content:space-between;margin-bottom:14px"><h3 id="modalTitle" style="margin:0"></h3><button type="button" class="x" id="modalX" aria-label="Close dialog">×</button></div><div id="modalBody"></div></div>';
      document.body.appendChild(bg);
      bg.addEventListener('click', (e) => { if (e.target === bg) closeModal(); });
      $('#modalX').onclick = closeModal;
      bg.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeModal(); }
        if (e.key !== 'Tab') return;
        const stops = $$('button, a[href], input, select, textarea, [tabindex]', bg)
          .filter(el => el.tabIndex >= 0 && !el.matches(':disabled') && el.getClientRects().length);
        const first = stops[0], last = stops[stops.length - 1];
        if (document.activeElement === (e.shiftKey ? first : last)) {
          e.preventDefault(); (e.shiftKey ? last : first).focus();
        }
      });
    }
    if (!bg.classList.contains('open')) {
      modalOpener = document.activeElement;
      modalBackground = Array.from(document.body.children).filter(el => el !== bg && !el.inert);
      modalBackground.forEach(el => { el.inert = true; });
    }
    $('#modalTitle').textContent = title;
    const body = $('#modalBody');
    body.innerHTML = html;
    bg.classList.add('open');
    if (onMount) onMount(body);
    if (bg.classList.contains('open')) {
      const field = $$('input, select, textarea', body).find(el => !el.disabled && el.getClientRects().length);
      (field || $('#modalX')).focus();
    }
    return closeModal;
  }

  async function session({ reportErrors = false } = {}) {
    if (!token()) { toLogin(); return null; }
    try {
      const me = await api('/api/auth/me');
      if (me.scope !== 'full') { toLogin(); return null; }
      return me;
    } catch (e) { if (reportErrors && token()) throw e; return null; }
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
