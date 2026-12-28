/* Home page: live AI Architect demo, compliance tabs, plan cards (INR/USD, monthly/annual), auth-aware nav. */
(function () {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const md = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/`(.+?)`/g, '<code>$1</code>');
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // signed-in users go straight to the portal
  const navBtn = $('#navLoginBtn');
  if (navBtn && localStorage.getItem('authToken')) { navBtn.textContent = 'Open Portal'; navBtn.href = GA_PATH('/app'); }

  // ------------------------------------------------------------------ live demo
  const PRESETS = [
    { label: '🩺 Node API + Postgres + Redis · HIPAA · AWS', text: 'Node.js API with Postgres and Redis for a HIPAA healthcare app on AWS production' },
    { label: '🇮🇳 Django + uploads · India DPDP · GCP', text: 'Django web app with Redis sessions and file uploads for Indian users on GCP prod, DPDP' },
    { label: '🇪🇺 Kubernetes + Postgres · GDPR · Azure', text: 'Kubernetes microservices with Postgres for EU customers on Azure prod, GDPR and ISO 27001' },
    { label: '📄 Upload docker-compose.yml · SOC 2', text: 'Here is my docker-compose for AWS prod with SOC2',
      upload: { filename: 'docker-compose.yml', content: 'services:\n  web:\n    build: .\n  db:\n    image: postgres:16\n  cache:\n    image: redis:7\n  minio:\n    image: minio/minio\n' } },
  ];
  const list = $('#presetList');
  if (list) {
    list.innerHTML = PRESETS.map((p, i) => `<button class="preset" data-i="${i}">${esc(p.label)}</button>`).join('');
    list.addEventListener('click', (e) => {
      const b = e.target.closest('.preset');
      if (!b) return;
      list.querySelectorAll('.preset').forEach((x) => x.classList.toggle('active', x === b));
      const p = PRESETS[+b.dataset.i];
      $('#demoInput').value = p.text;
      run(p.text, p.upload);
    });
    $('#demoForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const v = $('#demoInput').value.trim();
      if (v) run(v);
    });
    const io = new IntersectionObserver((en) => { if (en[0].isIntersecting) { io.disconnect(); list.querySelector('.preset').click(); } }, { threshold: 0.3 });
    io.observe($('#demoWidget'));
  }

  let busy = false;
  async function run(text, upload) {
    if (busy) return;
    busy = true;
    const reply = $('#demoReply'), tools = $('#toolRow'), topo = $('#topo');
    reply.innerHTML = `Reading requirements${upload ? ` and <code>${esc(upload.filename)}</code>` : ''}…`;
    tools.innerHTML = '';
    topo.querySelectorAll('.topo-node').forEach((n) => n.remove());
    $('#topoEdges').innerHTML = '';
    $('#topoScore').textContent = ''; $('#topoMeta').textContent = '—';
    try {
      const r = await fetch('/api/v1/public/demo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: text, upload }) });
      const data = await r.json();
      if (!r.ok) throw new Error(data.detail || 'Demo unavailable');
      if (data.blocked) { reply.innerHTML = md(data.reply); return; }
      const calls = (data.toolCalls || []).map((t) => t.tool);
      tools.innerHTML = calls.map((t) => `<span class="tool-pill">${esc(t)}()</span>`).join('');
      for (const pill of tools.querySelectorAll('.tool-pill')) { await sleep(250); pill.classList.add('on'); }
      reply.innerHTML = md((data.reply || '').split('\n\n').slice(0, 1).join(''));
      await draw(data.graph);
      const m = (data.reply || '').match(/(\d+)\/(\d+) checks passed/);
      $('#topoScore').textContent = m ? `${m[1]}/${m[2]} policy checks passed ✓` : '';
      if (data.graph) $('#topoMeta').textContent = `${data.graph.cloud.toUpperCase()} · ${data.graph.region} · ${data.graph.environment}`;
    } catch (e) {
      reply.textContent = 'The live demo needs the backend running. ' + e.message;
    } finally { busy = false; }
  }

  async function draw(graph) {
    if (!graph) return;
    const topo = $('#topo'), svg = $('#topoEdges');
    const W = topo.clientWidth, H = topo.clientHeight;
    const xs = graph.nodes.map((n) => n.position.x), ys = graph.nodes.map((n) => n.position.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const pos = {};
    graph.nodes.forEach((n) => {
      pos[n.id] = [75 + ((n.position.x - minX) / Math.max(1, maxX - minX)) * (W - 150),
                   50 + ((n.position.y - minY) / Math.max(1, maxY - minY)) * (H - 100)];
    });
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = graph.edges.map((e) => {
      const [x1, y1] = pos[e.source] || [0, 0], [x2, y2] = pos[e.target] || [0, 0], mx = (x1 + x2) / 2;
      return `<path class="edge" d="M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}"/>`;
    }).join('');
    for (const n of graph.nodes) {
      const el = document.createElement('div');
      el.className = 'topo-node';
      el.style.left = pos[n.id][0] + 'px'; el.style.top = pos[n.id][1] + 'px';
      el.innerHTML = `<div class="t">${n.data.icon || '🔹'} ${esc(n.data.label)}</div>
        <div class="s">${n.data.module ? esc(n.data.module + '@' + n.data.version) : 'external'}</div>
        ${n.type === 'external' ? '' : `<span class="ok" style="${n.data.compliant ? '' : 'background:#f43f5e'}">${n.data.compliant ? '✓' : '!'}</span>`}`;
      topo.appendChild(el);
      await sleep(40); el.classList.add('on'); await sleep(170);
    }
  }

  // ------------------------------------------------------------------ compliance tabs
  const FW = {
    soc2: ['SOC 2', 'SOC 2 Type II', 'Trust criteria for security, availability and confidentiality, enforced as hard gates before any apply.',
      ['CC6.1 Least-privilege logical access', 'CC6.7 TLS 1.2+ on every data path', 'CC7.2 Flow logs and audit logs on by default', 'A1.2 Automated backups ≥ 7 days']],
    iso27001: ['ISO 27001', 'ISO/IEC 27001:2022', 'Annex A technical controls mapped to Golden Module defaults and continuous drift checks.',
      ['A.8.20 Network segmentation with private subnets', 'A.8.24 KMS / CMEK encryption at rest', 'A.8.15 Centralised logging', 'A.8.13 Backups and versioning']],
    hipaa: ['HIPAA', 'HIPAA Security Rule', 'Technical safeguards for ePHI: access control, audit controls and transmission security.',
      ['164.312(a) Unique access, no shared root keys', '164.312(b) Immutable audit trail', '164.312(e) Encryption in transit', '164.308(a)(7) Backups + deletion protection']],
    gdpr: ['GDPR', 'GDPR', 'Security of processing plus EU data residency: personal-data stores are pinned to EU regions automatically.',
      ['Art. 32 Encryption and access controls', 'Art. 44 No transfers outside the EU', 'Art. 30 Records of processing via evidence packs']],
    dpdp: ['India DPDP', 'India DPDP Act 2023', 'Reasonable security safeguards and data localisation: data stores are placed in Indian regions.',
      ['Sec. 8(5) Reasonable security safeguards', 'Sec. 16 Cross-border transfer restrictions', 'Sec. 8(7) Erasure-ready storage with versioning']],
  };
  const tabs = $('#fwTabs');
  if (tabs) {
    let policies = [];
    fetch('/api/v1/public/catalog').then((r) => r.json()).then((d) => { policies = d.policies || []; show(current); }).catch(() => {});
    let current = 'soc2';
    tabs.innerHTML = Object.entries(FW).map(([k, v]) => `<button class="fw-tab ${k === current ? 'active' : ''}" data-k="${k}">${esc(v[0])}</button>`).join('');
    tabs.addEventListener('click', (e) => {
      const b = e.target.closest('.fw-tab');
      if (!b) return;
      tabs.querySelectorAll('.fw-tab').forEach((x) => x.classList.toggle('active', x === b));
      current = b.dataset.k; show(current);
    });
    function show(k) {
      const [short, name, blurb, controls] = FW[k];
      const rows = policies.filter((p) => p.frameworks.includes(k));
      $('#fwPanel').innerHTML = `
        <div class="l"><h3>${esc(name)}</h3><p>${esc(blurb)}</p>
          ${controls.map((c) => `<div class="ctl"><span>✓</span><span>${esc(c)}</span></div>`).join('')}
          <a href="${GA_PATH('/signup')}" class="btn-primary" style="margin-top:18px;display:inline-block">Get a ${esc(short)} evidence pack</a></div>
        <div class="r"><div style="color:#9ca3af;font-size:.88em">${rows.length || 'Policy'} gates enforced before every apply</div>
          ${rows.slice(0, 8).map((p) => `<div class="pol"><code>${esc(p.id)}</code><span>${esc(p.title)}</span><span class="sev ${esc(p.severity)}">${esc(p.severity)}</span></div>`).join('')}</div>`;
    }
    show(current);
  }

  // ------------------------------------------------------------------ plans (home + pricing page)
  // Owner-set prices. Annual = monthly equivalent, billed yearly (20% lower). No free plan, no free trial.
  const PLANS = [
    { id: 'starter', name: 'Starter', blurb: 'For a startup securing its first cloud account.', inr: [1999, 1599], usd: [24, 19],
      features: ['3 users · 1 cloud account', 'AI Architect + Export Code (.zip)', 'Read-only Brownfield Scanner', 'SOC 2 policy pack', '30-day audit log'] },
    { id: 'growth', name: 'Growth', blurb: 'For growing teams shipping to production.', inr: [4999, 3999], usd: [59, 47], popular: true,
      features: ['10 users · 5 cloud accounts', 'Scoped Role Deployment + approvals', 'All 5 compliance frameworks', 'Daily drift detection + evidence packs', 'Slack, Teams, GitHub PRs'] },
    { id: 'business', name: 'Business', blurb: 'For companies with auditors to answer.', inr: [7999, 6399], usd: [99, 79],
      features: ['25 users · 15 cloud accounts', 'Hourly drift + Day-2 module upgrades', 'Dual-approval production destroy', 'GitLab, Jira, PagerDuty', '3-year audit log'] },
    { id: 'enterprise', name: 'Enterprise', blurb: 'For regulated organisations and partners.', inr: [11999, 9599], usd: [149, 119],
      features: ['Unlimited users and accounts', 'All 5 clouds incl. OCI, DigitalOcean', 'Enterprise SAML SSO', 'Custom Golden Modules & policies', 'Dedicated runners, 7-year audit log'] },
  ];
  const money = (n, cur) => (cur === 'inr' ? '₹' + n.toLocaleString('en-IN') : '$' + n.toLocaleString('en-US'));
  const planState = { cur: 'inr', cycle: 'm' };
  function renderPlans() {
    document.querySelectorAll('[data-plans]').forEach((grid) => {
      grid.innerHTML = PLANS.map((p) => {
        const price = p[planState.cur][planState.cycle === 'm' ? 0 : 1];
        const note = planState.cycle === 'm' ? 'Billed monthly' : `Billed yearly · ${money(price * 12, planState.cur)} / year`;
        return `<div class="plan-card ${p.popular ? 'featured' : ''}">
          ${p.popular ? '<span class="plan-ribbon">MOST POPULAR</span>' : ''}
          <h3>${esc(p.name)}</h3><p class="for">${esc(p.blurb)}</p>
          <div class="plan-price">${money(price, planState.cur)} <small>/ month</small></div><div class="plan-note">${note}</div>
          <a href="${GA_PATH('/signup')}?plan=${p.id}&currency=${planState.cur}&billing=${planState.cycle}" class="${p.popular ? 'btn-primary' : 'btn-secondary'}">Choose ${esc(p.name)}</a>
          <ul>${p.features.map((f) => `<li>${esc(f)}</li>`).join('')}</ul></div>`;
      }).join('');
    });
  }
  document.querySelectorAll('[data-switch]').forEach((sw) => {
    sw.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      sw.querySelectorAll('button').forEach((x) => x.classList.toggle('active', x === b));
      if (b.dataset.currency) planState.cur = b.dataset.currency;
      if (b.dataset.cycle) planState.cycle = b.dataset.cycle;
      renderPlans();
    });
  });
  renderPlans();
})();
