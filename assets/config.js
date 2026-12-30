/*
 * Deployment config. Local / same-origin: base '' and api ''.
 * The GitHub Pages build (app/scripts/publish_pages.py) overwrites the two values below.
 */
window.GA_CONFIG = Object.assign({ base: '/genantigravity', api: 'https://genantigravity-api.onrender.com' }, window.GA_CONFIG || {});
(function () {
  'use strict';
  const C = window.GA_CONFIG;
  const isRoot = (p) => typeof p === 'string' && p[0] === '/' && p[1] !== '/';

  // Site path helper: '/app' -> '/genantigravity/app' on Pages
  window.GA_PATH = (p) => (C.base && isRoot(p) && p !== C.base && !p.startsWith(C.base + '/') ? C.base + p : p);
  // Strip the site base from a pathname: '/genantigravity/app/x' -> '/app/x'
  window.GA_REL = (p) => (C.base && p.startsWith(C.base) ? p.slice(C.base.length) || '/' : p);
  window.GA_API = (p) => (C.api || '') + p;

  // Send '/api/...' calls to the backend, and show a notice while a sleeping free-tier server wakes up
  const nativeFetch = window.fetch.bind(window);
  let pending = 0, timer = null, banner = null;
  const showBanner = () => {
    if (banner) return;
    banner = document.createElement('div');
    banner.setAttribute('role', 'status');
    banner.textContent = 'Waiting for the workspace API to respond…';
    banner.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:9999;padding:10px 16px;text-align:center;font:600 14px Poppins,sans-serif;'
      + 'background:linear-gradient(90deg,#f97316,#a855f7);color:#0b1120';
    document.body.appendChild(banner);
  };
  window.fetch = (url, opts) => {
    if (!isRoot(url) || !url.startsWith('/api/')) return nativeFetch(url, opts);
    url = (C.api || '') + url;
    if (!C.api) return nativeFetch(url, opts);
    pending++;
    if (!timer) timer = setTimeout(showBanner, 3500);
    return nativeFetch(url, opts).finally(() => {
      if (--pending <= 0) { pending = 0; clearTimeout(timer); timer = null; if (banner) { banner.remove(); banner = null; } }
    });
  };

  // Root-relative links created by scripts get the site base (capture phase, before page handlers)
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[href]');
    if (a) a.setAttribute('href', window.GA_PATH(a.getAttribute('href')));
  }, true);

  // Public pages keep their source links as a no-script fallback. The portal has its own shell.
  function renderPublicShell() {
    const nav = document.querySelector('[data-public-nav]');
    const footer = document.querySelector('[data-public-footer]');
    if (!nav && !footer) return;
    document.documentElement.classList.add('public-site');
    const current = window.GA_REL(location.pathname).replace(/\/$/, '') || '/';
    const site = (path) => window.GA_PATH(C.base && /^\/(pricing|login|signup|app)$/.test(path) ? path + '/' : path);
    const link = ([name, path]) => `<a href="${site(path)}"${current === path ? ' aria-current="page"' : ''}>${name}</a>`;
    const clouds = [['AWS', '/aws-services.html'], ['Microsoft Azure', '/azure-services.html'], ['Google Cloud', '/gcp-services.html'],
      ['Oracle Cloud (OCI)', '/oci-services.html'], ['Alibaba Cloud', '/alibaba-services.html']];
    const guides = [['Documentation', '/documentation.html'], ['Learning center', '/learning.html'], ['Blog', '/blog.html'], ['About', '/about.html']];
    const product = [['Features', '/features.html'], ['Security', '/security.html'], ['Pricing', '/pricing']];
    const links = (items) => items.map(link).join('');
    const group = (name, items) => `<details class="pub-group"><summary>${name}</summary><div>${links(items)}</div></details>`;
    const signedIn = !!localStorage.getItem('authToken');
    const account = signedIn ? ['Open portal', '/app'] : ['Log in', '/login'];
    if (nav) {
      nav.setAttribute('aria-label', 'Primary');
      nav.innerHTML = `<a class="pub-brand" href="${site('/')}"><span aria-hidden="true">G</span>GenAntiGravity</a>
        <button class="pub-toggle" type="button" aria-controls="public-sections" aria-expanded="false">Menu</button>
        <div class="pub-sections" id="public-sections">${link(['Home', '/'])}${link(product[0])}${group('Cloud services', clouds)}${link(product[1])}${link(product[2])}${group('Resources', guides)}</div>
        <a class="pub-account" id="navLoginBtn" href="${site(account[1])}">${account[0]}</a>`;
      nav.classList.add('nav-ready');
      const toggle = nav.querySelector('.pub-toggle');
      const groups = [...nav.querySelectorAll('details')];
      const close = () => { toggle.setAttribute('aria-expanded', 'false'); groups.forEach((g) => { g.open = false; }); };
      toggle.addEventListener('click', () => {
        if (toggle.getAttribute('aria-expanded') === 'true') close();
        else toggle.setAttribute('aria-expanded', 'true');
      });
      groups.forEach((g) => g.addEventListener('toggle', () => {
        if (g.open) groups.filter((other) => other !== g).forEach((other) => { other.open = false; });
      }));
      document.addEventListener('click', (e) => { if (!nav.contains(e.target)) close(); });
      nav.addEventListener('focusout', (e) => { if (e.relatedTarget && !nav.contains(e.relatedTarget)) close(); });
      nav.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape') return;
        const opened = groups.find((g) => g.open);
        if (opened) { opened.open = false; opened.querySelector('summary').focus(); }
        else if (toggle.getAttribute('aria-expanded') === 'true') { close(); toggle.focus(); }
      });
    }
    if (footer) {
      const column = (title, items) => `<div><h2>${title}</h2>${links(items)}</div>`;
      footer.innerHTML = `<div class="pub-foot-inner"><div class="pub-foot-about"><a href="${site('/')}">GenAntiGravity</a><p>Architecture proposals, policy checks and evidence for cloud teams.</p></div>
        ${column('Product', [...product, account, ['Sign up', '/signup']])}${column('Cloud guides', clouds)}${column('Resources', guides)}</div>`;
    }
  }
  const isPortal = () => /^\/(app|admin)(\/|\.html|$)/.test(window.GA_REL(location.pathname));
  const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Floating back-to-top button with a scroll-progress ring (public pages only)
  function addBackToTop() {
    if (isPortal() || document.querySelector('.to-top')) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'to-top';
    btn.setAttribute('aria-label', 'Back to top');
    btn.innerHTML = '<svg viewBox="0 0 48 48" aria-hidden="true" focusable="false"><defs><linearGradient id="toTopGrad" x1="0" y1="0" x2="1" y2="1">'
      + '<stop offset="0" stop-color="#f97316"/><stop offset="1" stop-color="#a855f7"/></linearGradient></defs>'
      + '<circle class="to-top-track" cx="24" cy="24" r="21"/><circle class="to-top-ring" cx="24" cy="24" r="21" pathLength="100"/>'
      + '<path class="to-top-arrow" d="M24 31V17M17.5 23.5 24 17l6.5 6.5"/></svg>';
    document.body.appendChild(btn);
    const ring = btn.querySelector('.to-top-ring');
    let queued = false;
    const update = () => {
      queued = false;
      const max = document.documentElement.scrollHeight - window.innerHeight;
      const y = window.scrollY || document.documentElement.scrollTop;
      ring.style.strokeDashoffset = String(100 - (max > 0 ? Math.min(1, y / max) : 0) * 100);
      btn.classList.toggle('is-visible', y > 400);
    };
    window.addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(update); } }, { passive: true });
    window.addEventListener('resize', update);
    btn.addEventListener('click', () => window.scrollTo({ top: 0, behavior: reducedMotion() ? 'auto' : 'smooth' }));
    update();
  }

  // Step lists reveal one by one on scroll; add class 'flow-steps' to any container to opt in
  const FLOW = '.flow-steps, .public-steps, .info-steps, .cg-steps, .pv-rail, .prov-stages, .sec-flow, .pr-steps, .steps, .steps-grid';
  function initFlowSteps() {
    if (isPortal() || reducedMotion() || !('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver((entries) => entries.forEach((e) => {
      if (!e.isIntersecting) return;
      e.target.classList.add('fs-active');
      [...e.target.children].forEach((el) => el.classList.add('fs-in'));
      io.unobserve(e.target);
    }), { threshold: 0, rootMargin: '0px 0px -8% 0px' });
    document.querySelectorAll(FLOW).forEach((list) => {
      if (list.classList.contains('fs-armed') || !list.children.length) return;
      [...list.children].forEach((el, i) => el.style.setProperty('--fs-i', i));
      list.classList.add('fs-armed');
      io.observe(list);
    });
  }

  // Open layout (body.open-ui): building blocks become tabs, scan records become bars,
  // and a label repeated on every row of a key/value list is dropped
  function initOpenLayout() {
    if (!document.body.classList.contains('open-ui')) return;
    const text = (el) => (el ? el.textContent.trim() : '');
    let uid = 0;

    document.querySelectorAll('.fx-cards').forEach((group) => {
      const cards = [...group.children].filter((c) => c.classList.contains('fx-card'));
      if (!cards.length) return;
      const pairs = (c) => [...c.children].filter((x) => x.tagName !== 'H3');
      cards.forEach((card) => {
        const field = (k) => pairs(card).find((x) => text(x.querySelector('.fx-k')) === k);
        const checks = parseInt(text(field('Checks') && field('Checks').querySelector('.fx-v')), 10);
        const passed = parseInt(text(field('Passed') && field('Passed').querySelector('.fx-v')), 10);
        if (!(checks > 0 && passed >= 0 && passed <= checks)) return;
        const type = field('Type'), failed = field('Failed policies') || field('Failed');
        let seg = '';
        for (let i = 0; i < checks; i++) seg += i < passed ? '<i class="p"></i>' : '<i></i>';
        const h = card.querySelector('h3');
        if (type) h.insertAdjacentHTML('beforeend', `<small>${text(type.querySelector('.fx-v'))}</small>`);
        card.innerHTML = h.outerHTML
          + `<div class="fx-bar" role="img" aria-label="${passed} of ${checks} checks passed">${seg}</div>`
          + `<div class="fx-score">${passed}<small>/${checks}</small></div>`
          + (failed ? `<div class="fx-failed">Failed: ${failed.querySelector('.fx-v').innerHTML}</div>` : '');
        card.classList.add('fx-scan');
      });
      const plain = cards.filter((c) => !c.classList.contains('fx-scan'));
      if (!plain.length) return;
      group.style.setProperty('--fx-n', String(Math.min(4, Math.max(1, ...plain.map((c) => pairs(c).length)))));
      const labels = plain.map((c) => pairs(c).map((x) => text(x.querySelector('.fx-k'))));
      const shared = labels[0];
      if (plain.length !== cards.length || !shared.every(Boolean) || !labels.every((l) => l.join('|') === shared.join('|'))) return;
      if (shared.length === 1) {
        // same single label on every row: say it once (dotted leaders for short values, plain rows for sentences)
        const long = plain.some((c) => text(c.querySelector('.fx-v')).length > 48);
        group.classList.add(long ? 'fx-plain' : 'fx-solo');
        return;
      }
      if (plain.length < 2) return;
      // same labels on every row = a comparison laid on its side: pick one option and read its rows
      const bar = document.createElement('div');
      bar.className = 'fx-switch-bar';
      bar.setAttribute('role', 'group');
      bar.setAttribute('aria-label', 'Choose an option to compare');
      const buttons = shared.map((name) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = name;
        bar.appendChild(b);
        return b;
      });
      const show = (i) => {
        buttons.forEach((b, j) => b.setAttribute('aria-pressed', String(i === j)));
        plain.forEach((c) => pairs(c).forEach((p, j) => { p.hidden = i !== j; }));
      };
      buttons.forEach((b, i) => b.addEventListener('click', () => show(i)));
      group.before(bar);
      group.classList.add('fx-switch');
      group.setAttribute('aria-live', 'polite');
      show(0);
    });

    document.querySelectorAll('.cg-mods').forEach((mods) => {
      const items = [...mods.children].filter((m) => m.classList.contains('cg-mod'));
      if (items.length < 2) return;
      const list = document.createElement('div');
      list.className = 'cg-ex-list';
      list.setAttribute('role', 'tablist');
      list.setAttribute('aria-label', 'Building blocks');
      const tabs = items.map((m, i) => {
        const n = ++uid;
        m.id = m.id || `cg-mod-${n}`;
        m.setAttribute('role', 'tabpanel');
        const b = document.createElement('button');
        b.type = 'button';
        b.id = `cg-tab-${n}`;
        b.setAttribute('role', 'tab');
        b.setAttribute('aria-controls', m.id);
        m.setAttribute('aria-labelledby', b.id);
        b.innerHTML = `<b>${text(m.querySelector('h3'))}</b><small>${text(m.querySelector(':scope > code'))}</small>`;
        list.appendChild(b);
        return b;
      });
      const pick = (i, focus) => tabs.forEach((b, j) => {
        b.setAttribute('aria-selected', String(i === j));
        b.tabIndex = i === j ? 0 : -1;
        items[j].hidden = i !== j;
        if (i === j && focus) b.focus();
      });
      tabs.forEach((b, i) => {
        b.addEventListener('click', () => pick(i));
        b.addEventListener('keydown', (e) => {
          const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
          if (!d) return;
          e.preventDefault();
          pick((i + d + tabs.length) % tabs.length, true);
        });
      });
      mods.prepend(list);
      mods.classList.add('is-explorer');
      pick(0);
    });
  }

  function initPublic() { renderPublicShell(); addBackToTop(); initOpenLayout(); initFlowSteps(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initPublic);
  else initPublic();

  // GitHub Pages deep links (/app/architect) arrive via 404.html, which stores the original path
  const saved = sessionStorage.getItem('ga_redirect');
  if (saved) { sessionStorage.removeItem('ga_redirect'); history.replaceState(null, '', saved); }
})();
