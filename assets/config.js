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
    banner.textContent = '⏳ Waking up the server… the first request can take up to a minute.';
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

  // GitHub Pages deep links (/app/architect) arrive via 404.html, which stores the original path
  const saved = sessionStorage.getItem('ga_redirect');
  if (saved) { sessionStorage.removeItem('ga_redirect'); history.replaceState(null, '', saved); }
})();
