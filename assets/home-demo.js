/* Home page: live AI Architect demo, compliance tabs, plan cards (INR/USD, monthly/annual), auth-aware nav. */
(function () {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const md = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/`(.+?)`/g, '<code>$1</code>');
  const sleep = (ms) => window.matchMedia('(prefers-reduced-motion: reduce)').matches ? Promise.resolve() : new Promise((r) => setTimeout(r, ms));

  // signed-in users go straight to the portal
  const navBtn = $('#navLoginBtn');
  if (navBtn && localStorage.getItem('authToken')) { navBtn.textContent = 'Open Portal'; navBtn.href = GA_PATH('/app'); }

  // ------------------------------------------------------------------ footer copy
  // config.js renders the shared nav/footer (all five clouds); the home page uses its own footer tagline.
  function extendShell() {
    const about = document.querySelector('[data-public-footer] .pub-foot-about p');
    if (about) about.textContent = 'Secure, guided, policy-checked cloud infrastructure provisioning.';
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', extendShell); else extendShell();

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
      if (!b || busy) return;
      list.querySelectorAll('.preset').forEach((x) => { x.classList.toggle('active', x === b); x.setAttribute('aria-pressed', String(x === b)); });
      const p = PRESETS[+b.dataset.i];
      $('#demoInput').value = p.text;
      run(p.text, p.upload);
    });
    $('#demoForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const v = $('#demoInput').value.trim();
      if (v) run(v);
    });
    $('#demoReply').setAttribute('role', 'status');
    $('#demoReply').textContent = 'Choose a sample or describe an app. This simulation does not connect to a cloud account.';
  }

  // plain labels for the demo's progress steps
  const STEP_LABELS = [[/module/, 'Approved building blocks'], [/validate/, 'Plan validated'], [/compliance/, 'Policy checks'],
    [/topology/, 'Topology'], [/proposal/, 'Approval request']];
  const stepLabel = (name) => (STEP_LABELS.find(([re]) => re.test(name || '')) || [, 'Step complete'])[1];
  let busy = false, topologyObserver;
  async function run(text, upload) {
    if (busy) return;
    busy = true;
    const controls = document.querySelectorAll('#demoForm button, #presetList button');
    controls.forEach((b) => { b.disabled = true; });
    const reply = $('#demoReply'), tools = $('#toolRow'), topo = $('#topo');
    reply.innerHTML = `Reading requirements${upload ? ` and <code>${esc(upload.filename)}</code>` : ''}…`;
    tools.innerHTML = '';
    topologyObserver?.disconnect();
    topo.querySelectorAll('.topo-node').forEach((n) => n.remove());
    $('#topoEdges').innerHTML = '';
    $('#topoScore').textContent = ''; $('#topoMeta').textContent = '—';
    try {
      let data;
      try {
        const r = await fetch('/api/v1/public/demo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: text, upload }) });
        data = await r.json();
        if (!r.ok) throw new Error(data.detail || 'Demo unavailable');
      } catch (apiErr) {
        data = sampleResult(text || (upload && upload.content) || '');
      }
      if (data.blocked) { reply.innerHTML = md(data.reply); return; }
      const calls = (data.toolCalls || []).map((t) => stepLabel(t.tool));
      tools.innerHTML = calls.map((t) => `<span class="tool-pill">${esc(t)}</span>`).join('');
      for (const pill of tools.querySelectorAll('.tool-pill')) { await sleep(250); pill.classList.add('on'); }
      reply.innerHTML = md((data.reply || '').split('\n\n').slice(0, 1).join(''));
      await draw(data.graph);
      const m = (data.reply || '').match(/(\d+)\/(\d+) checks passed/);
      $('#topoScore').textContent = m ? `${m[1]}/${m[2]} policy checks passed ✓` : '';
      if (data.graph) $('#topoMeta').textContent = `${data.graph.cloud.toUpperCase()} · ${data.graph.region} · ${data.graph.environment}`;
    } catch (e) {
      reply.textContent = 'The simulation service is unavailable. No cloud resources were accessed. Try again or explore the feature guide.';
    } finally { busy = false; controls.forEach((b) => { b.disabled = false; }); }
  }

  // Built-in sample plan, used when the planning service can't be reached
  function sampleResult(text) {
    const t = String(text).toLowerCase();
    const cloud = /azure/.test(t) ? 'azure' : /gcp|google/.test(t) ? 'gcp' : /oracle|oci/.test(t) ? 'oci' : /alibaba/.test(t) ? 'alibaba' : 'aws';
    const region = { aws: 'us-east-1', azure: 'eastus', gcp: 'us-central1', oci: 'us-ashburn-1', alibaba: 'ap-southeast-1' }[cloud];
    const k8s = /kubernetes|k8s|cluster/.test(t);
    const nodes = [
      { id: 'internet', type: 'external', position: { x: 40, y: 160 }, data: { label: 'Users / Internet', icon: '🌐', compliant: true } },
      { id: 'vpc', position: { x: 240, y: 160 }, data: { label: 'vpc-main', icon: '🛡️', module: `${cloud}-network`, version: '1.1.0', compliant: true } },
      { id: 'app', position: { x: 460, y: 160 }, data: { label: k8s ? 'app-cluster' : 'app-service', icon: k8s ? '☸️' : '📦', module: `${cloud}-${k8s ? 'kubernetes' : 'container'}`, version: '1.2.0', compliant: true } },
    ];
    const edges = [{ source: 'internet', target: 'vpc' }, { source: 'vpc', target: 'app' }];
    const data = [];
    if (/postgres|database|\bdb\b|sql/.test(t) || !/redis|cache|bucket|storage|upload/.test(t)) data.push(['db', 'app-postgres', '🐘', 'postgres']);
    if (/redis|cache|session/.test(t)) data.push(['cache', 'app-redis', '⚡', 'redis']);
    if (/bucket|storage|upload|files|media/.test(t)) data.push(['store', 'app-storage', '🗄️', 'storage']);
    data.forEach(([id, label, icon, type], i) => {
      nodes.push({ id, position: { x: 700, y: 60 + i * 110 }, data: { label, icon, module: `${cloud}-${type}`, version: '1.1.0', compliant: true } });
      edges.push({ source: 'app', target: id });
    });
    const checks = 8 + data.length * 7;
    return {
      reply: `Here is a secure **production** plan on **${cloud.toUpperCase()}** in **${region}**, built from approved building blocks.\n\nPolicy gate: **${checks}/${checks} checks passed**.`,
      toolCalls: [{ tool: 'list_approved_modules' }, { tool: 'validate_architecture_spec' }, { tool: 'run_compliance_check' }, { tool: 'generate_topology_graph' }],
      graph: { nodes, edges, cloud, region, environment: 'prod' },
    };
  }

  async function draw(graph) {
    if (!graph) return;
    const topo = $('#topo'), svg = $('#topoEdges');
    const xs = graph.nodes.map((n) => n.position.x), ys = graph.nodes.map((n) => n.position.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const pos = new Map(), elements = new Map();
    svg.innerHTML = graph.edges.map(() => '<path class="edge"/>').join('');
    function layout() {
      const W = topo.clientWidth, H = topo.clientHeight;
      graph.nodes.forEach((n) => {
        const x = 75 + ((n.position.x - minX) / Math.max(1, maxX - minX)) * (W - 150);
        const y = 50 + ((n.position.y - minY) / Math.max(1, maxY - minY)) * (H - 100);
        pos.set(n.id, [x, y]);
        const el = elements.get(n.id);
        if (el) { el.style.left = x + 'px'; el.style.top = y + 'px'; }
      });
      graph.edges.forEach((e, i) => {
        const [x1, y1] = pos.get(e.source) || [0, 0], [x2, y2] = pos.get(e.target) || [0, 0], mx = (x1 + x2) / 2;
        svg.children[i].setAttribute('d', `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`);
      });
    }
    layout();
    topologyObserver = new ResizeObserver(layout);
    topologyObserver.observe(topo);
    for (const n of graph.nodes) {
      const el = document.createElement('div');
      el.className = 'topo-node';
      elements.set(n.id, el);
      const [x, y] = pos.get(n.id);
      el.style.left = x + 'px'; el.style.top = y + 'px';
      el.innerHTML = `<div class="t">${esc(n.data.icon || '🔹')} ${esc(n.data.label)}</div>
        <div class="s">${n.data.module ? esc(n.data.module + '@' + n.data.version) : 'external'}</div>
        ${n.type === 'external' ? '' : `<span class="ok" style="${n.data.compliant ? '' : 'background:#f43f5e'}">${n.data.compliant ? '✓' : '!'}</span>`}`;
      topo.appendChild(el);
      await sleep(40); el.classList.add('on'); await sleep(170);
    }
  }

  // ------------------------------------------------------------------ compliance tabs
  const FW = {
    soc2: ['SOC 2', 'SOC 2 trust criteria', 'Example review: trace who can access a workload and where that access is recorded.', ['Identify privileged roles', 'Review access logs', 'Document backup settings']],
    iso27001: ['ISO 27001', 'ISO/IEC 27001', 'Example review: compare the network and storage design with your security controls.', ['Review network boundaries', 'Inspect encryption settings', 'Record backup ownership']],
    hipaa: ['HIPAA', 'HIPAA Security Rule', 'Example review: identify where a design handles health information and what protects it.', ['Trace sensitive data flows', 'Review access controls', 'Identify audit records']],
    gdpr: ['GDPR', 'GDPR', 'Example review: document where personal data is processed before assessing regional requirements.', ['Locate personal data stores', 'Review access and encryption', 'Record processing regions']],
    dpdp: ['India DPDP', 'India DPDP Act', 'Example review: identify the data stores and safeguards that need a privacy review.', ['Map personal data flows', 'Review storage safeguards', 'Document retention settings']],
  };
  const tabs = $('#fwTabs');
  if (tabs) {
    let policies = null;
    tabs.setAttribute('role', 'group');
    tabs.setAttribute('aria-label', 'Compliance framework');
    fetch('/api/v1/public/catalog').then((r) => r.ok ? r.json() : null).then((d) => { if (d && Array.isArray(d.policies)) { policies = d.policies; show(current); } }).catch(() => {});
    let current = 'soc2';
    tabs.innerHTML = Object.entries(FW).map(([k, v]) => `<button class="fw-tab ${k === current ? 'active' : ''}" aria-pressed="${k === current}" data-k="${k}">${esc(v[0])}</button>`).join('');
    tabs.addEventListener('click', (e) => {
      const b = e.target.closest('.fw-tab');
      if (!b) return;
      tabs.querySelectorAll('.fw-tab').forEach((x) => { x.classList.toggle('active', x === b); x.setAttribute('aria-pressed', String(x === b)); });
      current = b.dataset.k; show(current);
    });
    function show(k) {
      const [short, name, blurb, controls] = FW[k];
      const rows = (policies || []).filter((p) => p.frameworks.includes(k));
      $('#fwPanel').innerHTML = `
        <div class="l"><h3>${esc(name)}</h3><p>${esc(blurb)}</p>
          ${controls.map((c) => `<div class="ctl"><span>✓</span><span>${esc(c)}</span></div>`).join('')}
          <a href="${GA_PATH('/security.html')}" class="btn-primary" style="margin-top:18px;display:inline-block">Explore security checks</a></div>
        <div class="r"><div style="color:#9ca3af;font-size:.88em">${policies ? rows.length + ' catalog checks for ' + esc(short) : 'Showing examples. Live policy catalog not loaded.'}</div>
          ${rows.slice(0, 8).map((p) => `<div class="pol"><code>${esc(p.id)}</code><span>${esc(p.title)}</span><span class="sev ${esc(p.severity)}">${esc(p.severity)}</span></div>`).join('')}</div>`;
    }
    show(current);
  }

  // ------------------------------------------------------------------ plans (home + pricing page)
  // Owner-set prices. Annual = monthly equivalent, billed yearly (20% lower). No free plan, no free trial.
  const PLANS = [
    { id: 'starter', name: 'Starter', blurb: 'For a team reviewing its first account.', inr: [1999, 1599], usd: [24, 19], features: ['3 users', '1 cloud account'] },
    { id: 'growth', name: 'Growth', blurb: 'For a team separating its environments.', inr: [4999, 3999], usd: [59, 47], features: ['10 users', '5 cloud accounts'] },
    { id: 'business', name: 'Business', blurb: 'For reviewers working across teams.', inr: [7999, 6399], usd: [99, 79], features: ['25 users', '15 cloud accounts'] },
    { id: 'enterprise', name: 'Enterprise', blurb: 'For an organisation with many accounts.', inr: [11999, 9599], usd: [149, 119], features: ['Unlimited users', 'Unlimited cloud accounts'] },
  ];
  const money = (n, cur) => (cur === 'inr' ? '₹' + n.toLocaleString('en-IN') : '$' + n.toLocaleString('en-US'));
  const planState = { cur: 'inr', cycle: 'm' };
  function renderPlans() {
    document.querySelectorAll('[data-plans]').forEach((grid) => {
      grid.innerHTML = PLANS.map((p) => {
        const price = p[planState.cur][planState.cycle === 'm' ? 0 : 1];
        const note = planState.cycle === 'm' ? 'Monthly rate' : `Annual total · ${money(price * 12, planState.cur)} / year`;
        return `<div class="plan-card">
          <h3>${esc(p.name)}</h3><p class="for">${esc(p.blurb)}</p>
          <div class="plan-price">${money(price, planState.cur)} <small>/ month</small></div><div class="plan-note">${note}</div>
          <a href="${GA_PATH(window.GA_CONFIG.base ? '/signup/' : '/signup')}?plan=${p.id}&currency=${planState.cur}&billing=${planState.cycle}" class="btn-secondary">Choose ${esc(p.name)}</a>
          <ul>${p.features.map((f) => `<li>${esc(f)}</li>`).join('')}</ul></div>`;
      }).join('');
    });
  }
  document.querySelectorAll('[data-switch]').forEach((sw) => {
    sw.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x.classList.contains('active'))));
    sw.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      sw.querySelectorAll('button').forEach((x) => { x.classList.toggle('active', x === b); x.setAttribute('aria-pressed', String(x === b)); });
      if (b.dataset.currency) planState.cur = b.dataset.currency;
      if (b.dataset.cycle) planState.cycle = b.dataset.cycle;
      renderPlans();
    });
  });
  renderPlans();
})();
