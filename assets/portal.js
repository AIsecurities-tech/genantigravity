/* Client portal views (/app/*). Depends on portal-common.js */
(function () {
  'use strict';
  const { api, download, toast, modal, closeModal, esc, md, $, $$, ago, statusPill, sevPill, roleLabel } = GA;
  let ME = null, META = null;
  const can = (p) => ME && ME.permissions.includes(p);
  const V = $('#view');
  const TITLES = { overview: 'Overview', architect: 'AI Infrastructure Architect', scanner: 'Brownfield Scanner', resources: 'Workspace inventory',
    compliance: 'Compliance & Evidence Center', drift: 'Drift & Day-2 Upgrades', deployments: 'Deployments, Approvals & Rollback',
    integrations: 'Integrations', 'audit-logs': 'Immutable Audit Logs', settings: 'Settings & RBAC' };
  let timers = [];
  let routeSeq = 0;
  const clearTimers = () => { timers.forEach(clearInterval); timers = []; };

  const viewPermission = {architect:'architect','audit-logs':'audit'};
  const allowed = v => can(viewPermission[v] || 'read');
  const percent = value => value == null ? 'Not assessed' : `${esc(value)}%`;
  let connections = [];
  const eligible = (cloud,id) => ME.user.mode === 'scoped_deploy' && connections.some(c => c.cloud === cloud && (!id || c.id === id) && c.mode === 'scoped_deploy' && c.status === 'verified');
  const mayPropose = cloud => can('propose') && eligible(cloud);
  const link = (path,label,primary=false) => `<a class="btn-${primary ? 'primary':'secondary'}" href="${esc(GA_PATH(path))}">${esc(label)}</a>`;
  function notice(title,message,actions='') { V.innerHTML = `<section class="card role-entry"><h2>${esc(title)}</h2><p>${esc(message)}</p><div class="row">${actions}</div></section>`; }
  function menu(open,focus=false) {
    document.body.classList.toggle('nav-open',open); $('#navToggle').setAttribute('aria-expanded',String(open));
    if (focus) (open ? $('#tenantNav .active:not([hidden])') || $('#tenantNav a') : $('#navToggle')).focus();
  }
  $('#navToggle').onclick = () => menu(!document.body.classList.contains('nav-open'),true);
  // WebKit does not focus buttons on pointer activation. Give dialogs a return target.
  V.addEventListener('click', e => {
    e.target.closest('#addConn, #addInt, [data-trust], #invBtn, #mfaBtn, #viewSrc, [data-pr]')?.focus({ preventScroll: true });
  }, true);
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    if (document.body.classList.contains('nav-open')) menu(false,true);
    else if ($('#drawer.open')) $('#dClose').click();
  });
  function viewName() { return GA_REL(location.pathname).replace(/^\/app(?:\.html)?(?:\/|$)/,'').replace(/\/$/,'') || 'overview'; }
  async function route() {
    if (document.body.dataset.session !== 'ready') return;
    clearTimers(); menu(false);
    const v = viewName(), token = ++routeSeq;
    $$('.nav-item[data-view]').forEach(a => { a.classList.toggle('active',a.dataset.view === v); if (a.dataset.view === v) a.setAttribute('aria-current','page'); else a.removeAttribute('aria-current'); });
    $('#viewTitle').textContent = Object.hasOwn(TITLES,v) ? TITLES[v] : 'Workspace';
    document.title = `${$('#viewTitle').textContent} - GenAntiGravity`;
    V.onclick = null; V.onchange = null;
    if (!Object.hasOwn(TITLES,v) || !allowed(v)) { notice('View unavailable','This destination is not available in your workspace.',link('/app','Workspace overview')); return; }
    V.innerHTML = '<div class="loading" role="status">Loading workspace records…</div>';
    try {
      if (['architect','resources','drift','deployments'].includes(v)) connections = (await api('/api/v1/app/connections')).connections;
      if (token !== routeSeq) return;
      await VIEWS[v]();
      if (v !== 'overview' && token === routeSeq) refreshCounts();
    } catch (e) { if (token === routeSeq) { notice('Workspace view unavailable',e.message,'<button class="btn-secondary" id="retry">Try again</button>'); $('#retry').onclick = route; } }
  }
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href]');
    if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target) return;
    const url = new URL(a.href);
    if (url.origin !== location.origin || !/^\/app(?:\/|$)/.test(GA_REL(url.pathname))) return;
    e.preventDefault(); history.pushState(null,'',url); route(); $('#viewTitle').focus();
  });
  addEventListener('popstate', route);
  const go = (path) => { history.pushState(null, '', GA_PATH(path)); route(); };

  async function refreshCounts() {
    try {
      const d = await api('/api/v1/app/dashboard');
      const set = (id, n) => { const el = $(id); el.hidden = !n; el.textContent = n; };
      set('#cDrift', d.stats.openDrift); set('#cApprovals', d.stats.pendingApprovals);
    } catch (e) { /* ignore */ }
  }

  // ------------------------------------------------------------------ overview
  const VIEWS = {};
  VIEWS.overview = async () => {
    const seq = routeSeq, d = await api('/api/v1/app/dashboard'); if (seq !== routeSeq) return;
    const s = d.stats;
    for (const [id,n] of [['#cDrift',s.openDrift],['#cApprovals',s.pendingApprovals]]) { $(id).hidden = !n; $(id).textContent = n; }
    let title, text, actions;
    if (can('admin')) {
      title = 'Your tenant workspace'; text = 'Workspace records belong only to your organization. Tenant administration, platform runners and global policies are in platform operations.';
      actions = link('/admin','Platform operations',true) + link('/app/deployments','Review workspace proposals');
    } else if (can('approve')) {
      title = 'Change review'; text = `${s.pendingApprovals} pending proposals in ${d.org.name}. Review the request, environment and approval history before deciding. Runner execution is simulated.`;
      actions = link('/app/deployments?status=pending_approval','Review pending proposals',true) + link('/app/drift','Review drift');
    } else if (can('evidence') && !can('architect')) {
      title = 'Evidence review'; text = 'Review stored controls and download evidence for a selected framework. Reviewing scans and drift does not run new checks.';
      actions = link('/app/compliance','Review and export evidence',true) + (can('audit') ? link('/app/audit-logs','Review tenant audit log') : '');
    } else {
      title = 'Design workspace'; text = 'Design a stack and validate its module settings.' + (can('export') ? ' Export generated code for your own review.' : '') + (ME.user.mode === 'scoped_deploy' ? ' Proposals require a matching locally verified scoped connection.' : ' Proposals are unavailable in this access mode.');
      actions = (can('architect') ? link('/app/architect','Design a stack',true) : '') + link('/app/deployments','View workspace proposals');
    }
    const cards = Object.entries(d.scorecards).filter(([k]) => !d.org.frameworks.length || d.org.frameworks.includes(k));
    V.innerHTML = `
      <section class="card role-entry"><div class="small muted">${esc(roleLabel(ME.user.role))} · ${esc(d.org.name)} · ${esc(d.org.modeLabel)}</div><h2>${esc(title)}</h2><p>${esc(text)}</p><div class="row">${actions}</div></section>
      <div class="grid g6">
        ${stat('Active environments', `${s.activeEnvironments}<span class="small muted">/${s.environments}</span>`, '')}
        ${stat('Inventory records', s.liveResources, '', `${s.managedResources} managed`)}
        ${stat('Compliance posture', percent(s.compliancePosture), s.compliancePosture == null ? '' : s.compliancePosture >= 90 ? 'green' : 'orange')}
        ${stat('Open drift alerts', s.openDrift, s.openDrift ? 'red' : 'green')}
        ${stat('Pending approvals', s.pendingApprovals, s.pendingApprovals ? 'orange' : '')}
        ${stat('Module upgrades', s.upgradesAvailable, s.upgradesAvailable ? 'purple' : '')}
      </div>
      <div class="grid g2" style="margin-top:18px">
        <div class="card"><h3>🧾 Framework scorecards</h3>
          ${cards.map(([k, c]) => `<div class="score-row"><span>${esc(c.name)}</span><div class="bar"><i class="${c.score >= 90 ? 'good' : ''}" style="width:${Number(c.score)||0}%"></i></div><b>${percent(c.score)}</b></div>`).join('')}
          <a href="/app/compliance" class="small" style="color:#f97316">Open Evidence Center →</a></div>
        <div class="card"><h3>✅ Recent deployments</h3>
          ${d.recentDeployments.length ? `<table class="t"><tbody>${d.recentDeployments.map((x) => `<tr><td><a class="proposal-link" href="${GA_PATH('/app/deployments?id='+encodeURIComponent(x.id))}">${esc(x.title)}</a><div class="small muted">${esc(x.environment)} · ${ago(x.createdAt)}</div></td><td>${statusPill(x.status)}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">No deployments yet</div>'}
        </div>
      </div>
      ${can('audit') ? `<div class="card" style="margin-top:18px"><h3>⛓️ Recent tenant activity</h3>
        <table class="t"><tbody>${d.recentActivity.map((e) => `<tr><td class="mono">${esc(e.action)}</td><td>${esc(e.actor)}</td><td class="muted">${esc(e.target)}</td><td class="muted small">${ago(e.ts)}</td></tr>`).join('') || '<tr><td class="empty">No activity</td></tr>'}</tbody></table></div>` : ''}`;
  };
  const stat = (k, v, cls, sub = '') => `<div class="card stat"><div class="k">${k}</div><div class="v ${cls}">${v}</div>${sub ? `<div class="small muted">${sub}</div>` : ''}</div>`;

  // ------------------------------------------------------------------ AI architect
  const A = { msgs: [], context: {}, sessionId: null, plan: null, graph: null, upload: null, sel: null, offset: { x: 30, y: 30 } };
  VIEWS.architect = async () => {
    if (!can('architect')) { V.innerHTML = '<div class="card empty">Your role cannot use the AI Architect.</div>'; return; }
    V.innerHTML = `
      <div class="arch">
        <div class="card chat">
          <div class="chat-head"><div style="color:#f9fafb;font-weight:600">🤖 Architect chat</div>
            <div class="small muted">Golden Modules only · never asks for secrets</div><div class="ctx" id="ctx"></div></div>
          <div class="msgs" id="msgs"></div>
          <div class="chips" id="chips"></div>
          <div class="composer">
            <textarea class="input" id="prompt" aria-label="Message to Architect" placeholder="Describe your app: stack, cloud, environment, compliance…"></textarea>
            <div class="row"><div class="row"><button type="button" class="btn-secondary btn-sm" id="uploadBtn">📎 Upload</button><input type="file" id="file" hidden accept=".json,.yml,.yaml,.txt,Dockerfile,*">
              <span class="upload-name" id="uploadName"></span></div>
              <div class="row"><button class="btn-secondary btn-sm" id="resetChat">New</button><button class="btn-primary btn-sm" id="send">Send ➤</button></div></div>
          </div>
        </div>
        <div class="card canvas-card">
          <div class="canvas-toolbar">
            <strong style="color:#f9fafb">🗺️ Live topology</strong><span class="small muted" id="topoMeta">Describe your app to generate a diagram</span>
            <span class="spacer" style="flex:1"></span>
            <button class="btn-secondary btn-sm" id="revalidate" disabled>Re-validate</button>
            ${can('export') ? '<button class="btn-secondary btn-sm" id="export" disabled>⬇ Export Code (.zip)</button>' : ''}
            ${can('propose') && ME.user.mode === 'scoped_deploy' ? '<button class="btn-primary btn-sm" id="propose" disabled>Create Proposal →</button>' : ''}<span class="small muted" id="proposalHint"></span>
          </div>
          <div class="flow" id="flow"><svg id="edges"></svg></div>
          <div class="drawer" id="drawer" role="region" aria-labelledby="dTitle" hidden><div class="drawer-head"><strong id="dTitle" style="color:#f9fafb"></strong><button class="x" id="dClose" aria-label="Close topology inspector">×</button></div><div class="drawer-body" id="dBody"></div></div>
        </div>
      </div>`;
    const chips = ['Node API with Postgres and Redis on AWS prod for HIPAA', 'Django app with file uploads for Indian users on GCP, DPDP', 'Kubernetes + Postgres on Azure staging for GDPR'];
    $('#chips').innerHTML = chips.map((c) => `<button class="chip">${esc(c)}</button>`).join('');
    $('#chips').onclick = (e) => { const b = e.target.closest('.chip'); if (b) { $('#prompt').value = b.textContent; send(); } };
    $('#send').onclick = send;
    $('#prompt').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } });
    $('#uploadBtn').onclick = () => $('#file').click();
    $('#file').onchange = async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      if (f.size > 200000) { toast('File too large (200 KB max)', 'err'); return; }
      A.upload = { filename: f.name, content: await f.text() };
      $('#uploadName').textContent = `📄 ${f.name}`;
    };
    $('#resetChat').onclick = () => { Object.assign(A, { msgs: [], context: {}, sessionId: null, plan: null, graph: null, upload: null }); VIEWS.architect(); };
    $('#dClose').onclick = () => {
      const node = $('.fnode.sel');
      $('#drawer').classList.remove('open'); $('#drawer').hidden = true;
      A.sel = null;
      if (node) { node.classList.remove('sel'); node.setAttribute('aria-expanded', 'false'); node.focus(); }
    };
    $('#revalidate').onclick = revalidate;
    if ($('#export')) $('#export').onclick = async () => {
      try { await download('/api/v1/app/architect/export', 'genantigravity.zip', { spec: A.plan.spec }); toast('Code bundle downloaded'); } catch (e) { toast(e.message, 'err'); }
    };
    if ($('#propose')) $('#propose').onclick = async () => {
      try {
        const d = await api('/api/v1/app/deployments', { body: { spec: A.plan.spec, title: `${A.plan.spec.environment} stack on ${A.plan.spec.cloud}` } });
        toast('Proposal created, waiting for approval'); go('/app/deployments?id=' + d.id);
      } catch (e) { toast(e.message, 'err'); }
    };
    if (!A.msgs.length) A.msgs.push({ role: 'ai', text: `${ME.user.firstName ? `Hi ${ME.user.firstName}` : 'Hello'}! Tell me about the application you want to run: **cloud**, **environment**, **stack** (or upload package.json / Dockerfile / docker-compose.yml) and **compliance frameworks**. Review the proposed modules, configuration and policy results before exporting or proposing a change.` });
    A.sel = null; renderChat(); renderCtx(); panZoom(); drawFlow();
  };

  async function send() {
    const text = $('#prompt').value.trim();
    if (!text && !A.upload) return;
    A.msgs.push({ role: 'user', text: text || '(uploaded file)', file: A.upload && A.upload.filename });
    $('#prompt').value = '';
    renderChat();
    $('#send').disabled = true;
    try {
      const r = await api('/api/v1/app/architect/chat', { body: { message: text, context: A.context, sessionId: A.sessionId, upload: A.upload } });
      A.sessionId = r.sessionId; A.context = r.context || A.context;
      A.msgs.push({ role: 'ai', text: r.reply, tools: (r.toolCalls || []).map((t) => t.tool) });
      if (r.ready) { A.plan = r.plan; A.graph = r.graph; layout(); }
      A.upload = null; $('#uploadName').textContent = '';
    } catch (e) { A.msgs.push({ role: 'ai', text: '⚠️ ' + e.message }); }
    if (!$('#send')) return;
    $('#send').disabled = false;
    renderChat(); renderCtx(); drawFlow();
  }
  function renderChat() {
    const m = $('#msgs');
    if (!m) return;
    m.innerHTML = A.msgs.map((x) => `<div class="msg ${x.role}">${md(x.text)}${x.file ? `<div class="file">📄 ${esc(x.file)}</div>` : ''}${x.tools && x.tools.length ? `<div class="trace">${x.tools.map((t) => `<span>✓ ${esc(t)}()</span>`).join('')}</div>` : ''}</div>`).join('');
    m.scrollTop = m.scrollHeight;
  }
  function renderCtx() {
    const c = A.context, el = $('#ctx');
    if (!el) return;
    const items = [];
    if (c.cloud) items.push(`<span class="pill orange">☁️ ${esc(c.cloud.toUpperCase())}</span>`);
    if (c.region) items.push(`<span class="pill">📍 ${esc(c.region)}</span>`);
    if (c.environment) items.push(`<span class="pill purple">${esc(c.environment)}</span>`);
    (c.frameworks || []).forEach((f) => items.push(`<span class="pill green">${esc(f.toUpperCase())}</span>`));
    (c.components || []).forEach((f) => items.push(`<span class="pill gray">${esc(f)}</span>`));
    el.innerHTML = items.join('') || '<span class="small muted">No requirements collected yet</span>';
    const has = !!A.plan;
    ['#revalidate', '#export', '#propose'].forEach((s) => { if ($(s)) $(s).disabled = !has; });
    if ($('#propose')) $('#propose').disabled = !has || !mayPropose(A.plan?.spec.cloud) || A.plan.summary.checksPassed !== A.plan.summary.checksTotal;
    $('#proposalHint').textContent = ME.user.mode !== 'scoped_deploy' ? 'Proposals are unavailable in this access mode.' : !has ? 'Proposals require a validated design and matching scoped connection.' : !mayPropose(A.plan.spec.cloud) ? 'No locally verified scoped connection for this cloud.' : 'Approved runs use the simulated runner.';
    if (has) $('#topoMeta').textContent = `${A.plan.spec.cloud.toUpperCase()} · ${A.plan.spec.region} · ${A.plan.spec.environment} · ${A.plan.summary.checksPassed}/${A.plan.summary.checksTotal} checks passed`;
  }
  function layout() {
    A.graph.nodes.forEach((n) => { n.position = { x: n.position.x * 0.95, y: n.position.y * 1.1 + 20 }; });
  }
  async function revalidate() {
    try {
      const r = await api('/api/v1/app/architect/validate', { body: { spec: A.plan.spec } });
      const pos = Object.fromEntries(A.graph.nodes.map((n) => [n.id, n.position]));
      A.graph = r.graph; A.graph.nodes.forEach((n) => { if (pos[n.id]) n.position = pos[n.id]; });
      drawFlow();
      toast(r.validation.valid && r.compliance.compliant ? `Valid · ${r.compliance.passed}/${r.compliance.total} checks passed` : 'Issues found: ' + (r.validation.errors.join('; ') || `${r.compliance.failed} failed checks`), r.compliance.compliant ? 'ok' : 'err');
    } catch (e) { toast(e.message, 'err'); }
  }
  function drawFlow() {
    const flow = $('#flow');
    if (!flow) return;
    $$('.fnode', flow).forEach((n) => n.remove());
    const pc = $('.plan-card-mini', flow); if (pc) pc.remove();
    if (!A.graph) { $('#edges').innerHTML = ''; return; }
    const o = A.offset;
    for (const n of A.graph.nodes) {
      const el = document.createElement('button');
      el.type = 'button'; el.setAttribute('aria-controls', 'drawer'); el.setAttribute('aria-expanded', String(A.sel === n.id));
      el.className = 'fnode' + (n.type === 'external' ? ' ext' : '') + (A.sel === n.id ? ' sel' : '');
      el.dataset.id = n.id;
      el.style.left = (n.position.x + o.x) + 'px'; el.style.top = (n.position.y + o.y) + 'px';
      const d = n.data;
      el.innerHTML = `<span class="t">${d.icon || '🔹'} ${esc(d.label)}</span><span class="s">${d.module ? esc(d.module + '@' + d.version) : esc(d.kind)}</span>
        ${n.type === 'external' ? '' : `<span class="b ${d.compliant ? '' : 'bad'}" title="${d.checksPassed}/${d.checksTotal} checks">${d.compliant ? '✓' : d.checksTotal - d.checksPassed}</span>`}`;
      flow.appendChild(el);
      dragNode(el, n);
    }
    drawEdges();
    if (A.plan) {
      const s = A.plan.summary;
      const card = document.createElement('div');
      card.className = 'plan-card-mini';
      card.classList.toggle('collapsed', !A.planOpen);
      card.tabIndex = 0; card.setAttribute('role', 'button'); card.setAttribute('aria-label', 'Deployment plan');
      card.setAttribute('aria-expanded', String(A.planOpen));
      card.onclick = () => { A.planOpen = !A.planOpen; card.classList.toggle('collapsed', !A.planOpen); card.setAttribute('aria-expanded', String(A.planOpen)); };
      card.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); card.click(); } };
      card.innerHTML = `<h4>📋 Deployment Plan · ${s.checksPassed}/${s.checksTotal} ✓ <span class="tog"></span></h4><div>🧱 ${s.resources} Golden Module resources</div><div>🛡️ ${esc(s.network)}</div>
        <div>🔐 ${esc(s.encryption)}</div><div>🗝️ ${esc(s.secrets)}</div><div>📍 Residency: ${esc(s.residency)}</div>
        <div style="color:#4ade80">✓ ${s.checksPassed}/${s.checksTotal} policy checks passed${s.frameworks.length ? ' · ' + esc(s.frameworks.join(', ').toUpperCase()) : ''}</div>
        <div class="small muted" style="margin-top:6px">Requires explicit human approval before apply.</div>`;
      flow.appendChild(card);
    }
  }
  function drawEdges() {
    const flow = $('#flow'), svg = $('#edges');
    if (!flow || !A.graph) return;
    const box = flow.getBoundingClientRect();
    const center = (id) => { const el = $(`.fnode[data-id="${CSS.escape(id)}"]`, flow); if (!el) return null; const r = el.getBoundingClientRect(); return [r.left - box.left + r.width / 2, r.top - box.top + r.height / 2, r.width / 2]; };
    svg.innerHTML = A.graph.edges.map((e) => {
      const a = center(e.source), b = center(e.target);
      if (!a || !b) return '';
      const x1 = a[0] + a[2], y1 = a[1], x2 = b[0] - b[2], y2 = b[1], mx = (x1 + x2) / 2;
      return `<path class="edge ${e.animated ? 'anim' : ''}" d="M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}"/>${e.label ? `<text class="elabel" x="${mx}" y="${(y1 + y2) / 2 - 6}" text-anchor="middle">${esc(e.label)}</text>` : ''}`;
    }).join('');
  }
  function dragNode(el, n) {
    let sx, sy, ox, oy, moved;
    el.onclick = e => { if (!e.detail || !moved) inspect(n); };
    el.addEventListener('pointerdown', (e) => {
      e.stopPropagation(); el.setPointerCapture(e.pointerId);
      sx = e.clientX; sy = e.clientY; ox = n.position.x; oy = n.position.y; moved = false;
      el.onpointermove = (ev) => {
        const dx = ev.clientX - sx, dy = ev.clientY - sy;
        if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
        n.position = { x: ox + dx, y: oy + dy };
        el.style.left = (n.position.x + A.offset.x) + 'px'; el.style.top = (n.position.y + A.offset.y) + 'px';
        drawEdges();
      };
      el.onpointerup = el.onpointercancel = () => { el.onpointermove = null; };
    });
  }
  function panZoom() {
    const flow = $('#flow');
    let sx, sy, ox, oy, down = false;
    flow.addEventListener('pointerdown', (e) => { if (e.target.closest('.fnode,.plan-card-mini')) return; down = true; sx = e.clientX; sy = e.clientY; ox = A.offset.x; oy = A.offset.y; flow.style.cursor = 'grabbing'; });
    addEventListener('pointermove', (e) => { if (!down || !$('#flow')) return; A.offset = { x: ox + e.clientX - sx, y: oy + e.clientY - sy }; $$('.fnode').forEach((el) => { const n = A.graph.nodes.find((x) => x.id === el.dataset.id); el.style.left = (n.position.x + A.offset.x) + 'px'; el.style.top = (n.position.y + A.offset.y) + 'px'; }); drawEdges(); });
    addEventListener('pointerup', () => { down = false; if ($('#flow')) $('#flow').style.cursor = 'grab'; });
    addEventListener('resize', drawEdges);
  }
  function inspect(n) {
    A.sel = n.id;
    $$('.fnode').forEach((el) => { const selected = el.dataset.id === n.id; el.classList.toggle('sel', selected); el.setAttribute('aria-expanded', String(selected)); });
    const d = n.data;
    $('#dTitle').textContent = `${d.icon || ''} ${d.label}`;
    if (n.type === 'external') { $('#dBody').innerHTML = '<p class="muted">External traffic enters only through HTTPS 443 on the network edge.</p>'; }
    else {
      const cfg = d.config || {};
      const checks = (d.failed || []);
      $('#dBody').innerHTML = `
        <div class="kv"><div>Kind</div><div>${esc(d.kind)}</div><div>Golden Module</div><div>${esc(d.module)}</div><div>Version</div><div>${esc(d.version)}</div><div>Zone</div><div>${esc(d.zone)}</div>
          <div>Policy checks</div><div style="color:${d.compliant ? '#4ade80' : '#fb7185'}">${d.checksPassed}/${d.checksTotal} passed</div></div>
        ${checks.length ? `<h3 style="font-size:.95em">Failing checks</h3>${checks.map((c) => `<div class="check-row"><span class="no">✗</span><div><b>${esc(c.policyId)}</b> ${esc(c.title)}<div class="small muted">${esc(c.remediation)}</div></div></div>`).join('')}` : '<div class="check-row"><span class="ok">✓</span><div>All applicable policies pass</div></div>'}
        <h3 style="font-size:.95em;margin-top:14px">Settings</h3>
        <div class="kv">${Object.entries(cfg).map(([k, v]) => `<div>${esc(k)}</div><div>${esc(typeof v === 'object' ? JSON.stringify(v) : v)}</div>`).join('')}</div>
        <button class="btn-secondary btn-sm" id="viewSrc">View module source</button>`;
      $('#viewSrc').onclick = async () => { const s = await api(`/api/v1/app/modules/${d.module}/source`); modal(`${d.module} (OpenTofu)`, `<pre class="code">${esc(s.hcl)}</pre>`); };
    }
    $('#drawer').hidden = false; $('#drawer').classList.add('open');
    $('#drawer').scrollIntoView({ block: 'start', behavior: 'instant' });
    $('#dClose').focus({ preventScroll: true });
  }

  // ------------------------------------------------------------------ brownfield scanner
  VIEWS.scanner = async () => {
    const seq = routeSeq;
    const [conns, scans] = await Promise.all([api('/api/v1/app/connections'), api('/api/v1/app/scans')]);
    if (seq !== routeSeq) return;
    V.innerHTML = `
      <div class="view-head"><div><h2>Brownfield Scanner</h2><p>Review workspace scan records. New scans save results from an uploaded inventory or sample data; they do not contact your cloud.</p></div></div>
      <div class="grid g2">
        ${can('scan') ? `<div class="card"><h3>Analyze inventory</h3>
          <div class="grid g2"><div class="field"><label>Cloud</label><select class="input" id="scCloud">${Object.keys(META.clouds).map((c) => `<option value="${c}">${esc(META.clouds[c].name)}</option>`).join('')}</select></div>
          <div class="field"><label>Region</label><select class="input" id="scRegion"></select></div></div>
          <div class="field"><label>Connection</label><select class="input" id="scConn"><option value="">Sample inventory (no connection)</option>${conns.connections.map((c) => `<option value="${c.id}">${esc(c.name)} · ${esc(c.cloud)} · ${esc(c.mode)}</option>`).join('')}</select></div>
          <div class="field"><label>Or paste an inventory export (JSON array, optional)</label><textarea class="input" id="scInv" placeholder='[{"id":"db1","type":"postgres","name":"orders","config":{"public":true,"encryption_at_rest":false}}]'></textarea></div>
          <button class="btn-primary" id="scRun">Run inventory scan</button></div>` : ''}
        <div class="card"><h3>🕘 Previous scans</h3>
          ${scans.scans.length ? `<table class="t"><thead><tr><th>When</th><th>Cloud</th><th>Findings</th><th>Score</th><th></th></tr></thead><tbody>${scans.scans.slice(0, 8).map((s) => `<tr><td>${ago(s.createdAt)}</td><td>${esc(s.cloud)}<div class="small muted">${esc(s.provenance || 'unknown')}</div></td><td>${s.summary.findings} <span class="small muted">(${s.summary.bySeverity.critical} critical)</span></td><td>${percent(s.summary.score)}</td><td><button class="btn-secondary btn-sm" data-open="${s.id}">Open</button></td></tr>`).join('')}</tbody></table>` : '<div class="empty">No scans yet</div>'}</div>
      </div>
      <div id="scanResult" style="margin-top:18px"></div>`;
    const fillRegions = () => { $('#scRegion').innerHTML = META.regions[$('#scCloud').value].map((r) => `<option>${r}</option>`).join(''); };
    if ($('#scCloud')) { $('#scCloud').onchange = fillRegions; fillRegions(); }
    if ($('#scRun')) $('#scRun').onclick = async () => {
      let inventory;
      const raw = $('#scInv').value.trim();
      if (raw) { try { inventory = JSON.parse(raw); } catch (e) { toast('Inventory is not valid JSON', 'err'); return; } }
      try {
        const s = await api('/api/v1/app/scans', { body: { cloud: $('#scCloud').value, region: $('#scRegion').value, connectionId: $('#scConn').value || null, inventory } });
        showScan(s);
      } catch (e) { toast(e.message, 'err'); }
    };
    V.onclick = async (e) => { const b = e.target.closest('[data-open]'); if (b) showScan(await api('/api/v1/app/scans/' + b.dataset.open)); };
    const q = new URLSearchParams(location.search).get('id');
    if (q) showScan(await api('/api/v1/app/scans/' + encodeURIComponent(q))); 
  };
  function showScan(s) {
    if (!$('#scanResult')) return;
    const sm = s.summary;
    $('#scanResult').innerHTML = `
      <div class="card"><div class="row" style="justify-content:space-between"><h3>Scan results · ${esc(s.cloud.toUpperCase())} ${esc(s.region)} <span class="pill gray">${esc(s.mode)}</span></h3>
        ${can('remediate') ? `<button class="btn-primary btn-sm" id="impBtn">Import into inventory</button>` : ''}</div>
        <p class="small muted" style="margin-bottom:12px">Source: ${esc(s.provenance || 'unknown')} · ${esc(s.source)} · ${ago(s.createdAt)}</p>
        <div class="grid g4" style="margin-bottom:16px">${stat('Score', percent(sm.score), sm.score >= 90 ? 'green' : 'orange')}${stat('Critical', sm.bySeverity.critical, sm.bySeverity.critical ? 'red' : 'green')}${stat('High', sm.bySeverity.high, sm.bySeverity.high ? 'orange' : '')}${stat('Medium', sm.bySeverity.medium, '')}</div>
        <table class="t"><thead><tr><th>Resource</th><th>Type</th><th>Checks</th><th>Findings</th></tr></thead><tbody>
        ${s.resources.map((r) => `<tr><td><b>${esc(r.name)}</b><div class="small muted">${esc(r.region)}</div></td><td>${esc(r.type)}</td><td>${r.passed}/${r.checks}</td>
          <td>${r.findings.length ? r.findings.map((f) => `<div style="margin-bottom:6px">${sevPill(f.severity)} <b class="mono">${esc(f.policyId)}</b> ${esc(f.title)}<div class="small muted">${esc(f.remediation)}</div></div>`).join('') : '<span class="pill green">✓ compliant</span>'}</td></tr>`).join('')}
        </tbody></table></div>`;
    if ($('#impBtn')) $('#impBtn').onclick = async () => {
      try { const r = await api(`/api/v1/app/scans/${s.id}/import`, { body: {} }); toast(`${r.added} resource(s) imported as unmanaged`); go('/app/resources?managed=false'); } catch (e) { toast(e.message, 'err'); }
    };
  }

  // ------------------------------------------------------------------ resources
  VIEWS.resources = async () => {
    const qs = new URLSearchParams(location.search);
    V.innerHTML = `
      <div class="view-head"><div><h2>Workspace inventory</h2><p>Stored resource records for this organization. Source labels distinguish uploaded, sample and simulated inventory.</p></div>
        <div class="row"><input class="input" id="rq" placeholder="Search name, type, region…" style="width:240px">
        <select class="input" id="rc" style="width:140px"><option value="">All clouds</option>${Object.keys(META.clouds).map((c) => `<option>${c}</option>`).join('')}</select>
        <select class="input" id="rm" style="width:150px"><option value="">Managed + unmanaged</option><option value="true">Managed</option><option value="false">Unmanaged</option></select>
        <select class="input" id="rk" style="width:150px"><option value="">Any compliance</option><option value="true">Compliant</option><option value="false">Non-compliant</option></select></div></div>
      <div class="card table-wrap" id="rtable"><div class="loading">Loading…</div></div>`;
    $('#rm').value = qs.get('managed') || '';
    const load = async () => {
      const p = new URLSearchParams({ q: $('#rq').value, cloud: $('#rc').value, managed: $('#rm').value, compliant: $('#rk').value });
      const table = $('#rtable'); if (!table) return;
      let d; try { d = await api('/api/v1/app/resources?' + p); }
      catch (err) { if (table.isConnected) table.textContent = 'Inventory unavailable: ' + err.message; return; }
      if (!table.isConnected) return;
      $('#rtable').innerHTML = d.resources.length ? `<table class="t"><thead><tr><th>Resource</th><th>Cloud / region</th><th>Env</th><th>Module</th><th>Status</th><th>Compliance</th><th></th></tr></thead><tbody>
        ${d.resources.map((r) => `<tr><td><b>${esc(r.name)}</b><div class="small muted">${esc(r.type)} · ${esc(r.provenance || 'unknown')}</div></td><td>${esc(r.cloud.toUpperCase())}<div class="small muted">${esc(r.region)}</div></td><td>${esc(r.environment || '—')}</td>
          <td class="mono">${esc(r.module)}${r.version ? '@' + esc(r.version) : ''}${r.upgradeAvailable ? ` <span class="pill purple">→ ${esc(r.latestVersion)}</span>` : ''}</td>
          <td>${r.managed ? '<span class="pill green">managed</span>' : '<span class="pill amber">unmanaged</span>'} ${r.drifted ? '<span class="pill red">drift</span>' : ''}<div class="small muted">${esc(r.health)}</div></td>
          <td>${r.compliant == null ? 'Not assessed' : r.compliant ? `<span class="pill green">✓ ${r.checksPassed}/${r.checksTotal}</span>` : `<span class="pill red" title="${esc(r.failed.map((f) => f.policyId + ' ' + f.title).join('\n'))}">✗ ${r.checksPassed}/${r.checksTotal}</span>`}</td>
          <td><div class="row"><a class="btn-secondary btn-sm" href="${esc(r.consoleUrl)}" target="_blank" rel="noopener">Console ↗</a>
            ${!r.managed && mayPropose(r.cloud) ? `<button class="btn-primary btn-sm" data-adopt="${esc(r.id)}">Adopt &amp; fix</button>` : ''}
            ${r.upgradeAvailable && mayPropose(r.cloud) ? `<button class="btn-secondary btn-sm" data-up="${esc(r.id)}">Upgrade</button>` : ''}
            ${r.managed && can('remediate') ? `<button class="btn-secondary btn-sm btn-danger" data-sim="${esc(r.id)}" title="Demo: simulate a risky console change">Simulate drift</button>` : ''}</div></td></tr>`).join('')}</tbody></table>` : '<div class="empty">No inventory records match these filters.</div>';
    };
    ['#rq', '#rc', '#rm', '#rk'].forEach((s) => $(s).addEventListener('input', load));
    $('#rtable').onclick = async (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      try {
        if (b.dataset.adopt) { const d = await api(`/api/v1/app/resources/${b.dataset.adopt}/adopt`, { body: {} }); toast(`Remediation proposal created (${(d.fixes || []).length} fixes)`); go('/app/deployments?id=' + d.id); }
        if (b.dataset.up) { const d = await api('/api/v1/app/upgrades', { body: { resourceId: b.dataset.up } }); toast('Upgrade proposal created'); go('/app/deployments?id=' + d.id); }
        if (b.dataset.sim) { await api(`/api/v1/app/resources/${b.dataset.sim}/simulate-drift`, { body: {} }); toast('Drift injected. Open Drift & Upgrades and run detection.'); load(); }
      } catch (err) { toast(err.message, 'err'); }
    };
    load();
  };

  // ------------------------------------------------------------------ compliance
  VIEWS.compliance = async () => {
    const seq = routeSeq;
    const d = await api('/api/v1/app/compliance');
    const fws = Object.entries(d.scorecards);
    if (seq !== routeSeq) return;
    V.innerHTML = `
      <div class="view-head"><div><h2>Compliance &amp; Evidence Center</h2><p>Scores use stored tenant inventory. Downloads include the selected framework’s records; audit-chain metadata describes the platform, not a tenant certification.</p></div>
        <div class="row">${can('evidence') ? `<select class="input" aria-label="Evidence framework" id="evFw" style="width:180px"><option value="">All frameworks</option>${fws.map(([k, c]) => `<option value="${k}">${esc(c.name)}</option>`).join('')}</select>
          <button class="btn-primary btn-sm" data-ev="pdf">⬇ PDF evidence pack</button><button class="btn-secondary btn-sm" data-ev="csv">⬇ CSV</button><button class="btn-secondary btn-sm" data-ev="json">⬇ JSON</button>` : '<span class="small muted">Evidence export: Tech Lead or Security Auditor</span>'}</div></div>
      <div class="grid g3">${fws.map(([k, c]) => `<div class="card"><h3>${esc(c.name)} ${d.frameworks.includes(k) ? '<span class="pill green">in scope</span>' : ''}</h3>
        <div class="stat" style="padding:0"><div class="v ${c.score >= 90 ? 'green' : 'orange'}">${percent(c.score)}</div></div><div class="bar" style="margin:8px 0"><i class="${c.score >= 90 ? 'good' : ''}" style="width:${Number(c.score)||0}%"></i></div>
        <div class="small muted">${c.passed}/${c.total} control checks passing</div>
        ${c.failing.length ? `<details style="margin-top:10px"><summary class="small" style="cursor:pointer;color:#fdba74">${c.failing.length} failing</summary>${c.failing.slice(0, 10).map((f) => `<div class="small" style="margin-top:6px">${sevPill(f.severity)} <b class="mono">${esc(f.policyId)}</b> ${esc(f.resource)}</div>`).join('')}</details>` : ''}
        <div class="small muted" style="margin-top:10px">${c.controls.map(esc).join(' · ')}</div></div>`).join('')}</div>
      <div class="card" style="margin-top:18px"><h3>🛡️ Configured policy checks</h3><div class="table-wrap"><table class="t"><thead><tr><th>ID</th><th>Policy</th><th>Severity</th><th>Applies to</th><th>Frameworks</th><th>Status</th></tr></thead><tbody>
        ${d.policies.map((p) => `<tr><td class="mono">${esc(p.id)}</td><td>${esc(p.title)}<div class="small muted">${esc(p.remediation)}</div></td><td>${sevPill(p.severity)}</td><td class="small">${esc(p.appliesTo.join(', '))}</td><td class="small">${esc(p.frameworks.join(', '))}</td><td>${p.enabled ? '<span class="pill green">enforced</span>' : '<span class="pill gray">disabled</span>'}</td></tr>`).join('')}</tbody></table></div></div>`;
    $$('[data-ev]').forEach((b) => b.onclick = async () => {
      try { const r = await download(`/api/v1/app/compliance/evidence?format=${b.dataset.ev}&framework=${$('#evFw').value}`, `evidence.${b.dataset.ev}`); toast('Evidence pack downloaded · SHA-256 ' + (r.headers.get('X-Evidence-SHA256') || '').slice(0, 16) + '…'); } catch (e) { toast(e.message, 'err'); }
    });
  };

  // ------------------------------------------------------------------ drift & upgrades
  VIEWS.drift = async () => {
    const seq = routeSeq;
    const [d,inventory,tools] = await Promise.all([api('/api/v1/app/drift'), api('/api/v1/app/resources'), api('/api/v1/app/integrations')]);
    const git = tools.integrations.some(i => i.kind === 'github' && i.enabled !== false);
    if (seq !== routeSeq) return;
    V.innerHTML = `
      <div class="view-head"><div><h2>Drift &amp; Day-2 Upgrades</h2><p>Expected configuration versus stored workspace state. Configured schedule: <b>${esc(d.schedule)}</b>.</p></div>
        ${can('scan') ? '<button class="btn-primary" id="detect">Detect drift now</button>' : '<span class="pill gray">Read-only review</span>'}</div>
      <div class="card"><h3>🧭 Drift events</h3>${d.drift.length ? d.drift.map((x) => `
        <div class="card" style="margin-bottom:12px;background:#020617"><div class="row" style="justify-content:space-between"><div><b>${esc(x.resource)}</b> <span class="small muted">${esc(x.cloud)} · ${ago(x.detectedAt)}</span></div>${statusPill(x.status)}</div>
          <table class="t diff" style="margin:10px 0"><thead><tr><th>Field</th><th>Expected</th><th>Live</th></tr></thead><tbody>${x.diff.map((f) => `<tr><td class="mono">${esc(f.field)}</td><td class="exp mono">${esc(JSON.stringify(f.expected))}</td><td class="live mono">${esc(JSON.stringify(f.live))}</td></tr>`).join('')}</tbody></table>
          ${x.pr ? `<div class="small muted">PR: ${esc(x.pr.status)} ${x.pr.url ? `<a href="${esc(x.pr.url)}" target="_blank" style="color:#f97316">${esc(x.pr.url)}</a>` : esc(x.pr.message || '')}</div>` : ''}
          ${x.status === 'open' && can('remediate') ? `<div class="row" style="margin-top:8px"><button class="btn-primary btn-sm" data-revert="${x.id}">↩ Revert to expected</button><button class="btn-secondary btn-sm" data-pr="${x.id}" ${git ? '' : 'disabled'}>${git ? 'Request GitHub PR' : 'GitHub not configured'}</button></div>` : ''}</div>`).join('') : '<div class="empty">No drift events recorded.</div>'}</div>
      <div class="card" style="margin-top:18px"><h3>⬆️ Golden Module upgrades</h3>${d.upgrades.length ? `<table class="t"><thead><tr><th>Resource</th><th>Module</th><th>Upgrade</th><th>Release notes</th><th></th></tr></thead><tbody>${d.upgrades.map((u) => `<tr><td>${esc(u.resource)}</td><td class="mono">${esc(u.module)}</td><td><span class="mono">${esc(u.from)} → ${esc(u.to)}</span></td><td class="small">${u.releaseNotes.map((n) => `<div><b>${esc(n.version)}</b> ${esc(n.notes)}</div>`).join('')}</td><td>${mayPropose(inventory.resources.find(r => r.id === u.resourceId)?.cloud) ? `<button class="btn-primary btn-sm" data-up="${esc(u.resourceId)}">Create upgrade plan</button>` : ''}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">No available upgrades recorded.</div>'}</div>`;
    if ($('#detect')) $('#detect').onclick = async () => { try { const r = await api('/api/v1/app/drift/detect', { body: {} }); toast(`${r.newDrift} new drift event(s)`); route(); } catch (err) { toast(err.message, 'err'); } };
    V.onclick = async (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      try {
        if (b.dataset.revert) { await api(`/api/v1/app/drift/${b.dataset.revert}/revert`, { body: {} }); toast('Workspace record reverted to expected'); VIEWS.drift(); refreshCounts(); }
        if (b.dataset.pr) { const r = await api(`/api/v1/app/drift/${b.dataset.pr}/pr`, { body: {} }); toast(r.result.message || `PR ${r.result.status}`, r.result.status === 'blocked' ? 'err' : 'ok'); modal('Drift patch', `<p class="small muted" style="margin-bottom:8px">${esc(r.result.message || r.result.status)}</p><pre class="code">${esc(r.patch)}</pre>`); VIEWS.drift(); }
        if (b.dataset.up) { const d2 = await api('/api/v1/app/upgrades', { body: { resourceId: b.dataset.up } }); toast('Upgrade proposal created'); go('/app/deployments?id=' + d2.id); }
      } catch (err) { toast(err.message, 'err'); }
    };
  };

  // ------------------------------------------------------------------ deployments
  VIEWS.deployments = async () => {
    const seq = routeSeq;
    const [deps, envs] = await Promise.all([api('/api/v1/app/deployments'), api('/api/v1/app/environments')]);
    const params = new URLSearchParams(location.search), ids = params.getAll('id');
    const sel = ids.length === 1 && deps.deployments.some(x => x.id === ids[0]) ? ids[0] : null;
    const pendingOnly = !ids.length && params.get('status') === 'pending_approval';
    const rows = deps.deployments.filter(x => !pendingOnly || x.status === 'pending_approval');
    if (seq !== routeSeq) return;
    V.innerHTML = `
      <div class="view-head"><div><h2>Deployments, Approvals &amp; Rollback</h2><p>Runs are simulated. Decisions and inventory changes are recorded in this workspace; no provider resources change.</p></div>${link(pendingOnly ? '/app/deployments' : '/app/deployments?status=pending_approval',pendingOnly ? 'View all runs' : 'Pending only')}</div>
      <div class="grid g2">
        <div class="card table-wrap"><h3>${pendingOnly ? 'Pending proposals' : 'Proposals &amp; runs'}</h3>${rows.length ? `<table class="t"><thead><tr><th>Change</th><th>Env</th><th>Approvals</th><th>Status</th></tr></thead><tbody>
          ${rows.map((x) => `<tr style="${x.id === sel ? 'background:rgba(249,115,22,.06)' : ''}"><td><a class="proposal-link" href="${GA_PATH('/app/deployments?id=' + encodeURIComponent(x.id))}">${esc(x.title)}</a><div class="small mono">${esc(x.id)}</div><div class="small muted">${esc(x.action)} · ${esc(x.requestedBy)} · ${ago(x.createdAt)}</div></td><td>${esc(x.environment)}</td><td>${x.approvals.length}/${x.requiredApprovals}</td><td>${statusPill(x.status)}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">No matching proposals.</div>'}</div>
        <div class="card" id="depDetail"><div class="empty" role="status">${sel ? 'Loading selected proposal…' : ids.length ? 'Requested proposal unavailable in this workspace.' : 'Select a proposal to review it.'}</div></div>
      </div>
      <div class="card" style="margin-top:18px"><h3>🌐 Environments &amp; state versions</h3><table class="t"><thead><tr><th>Environment</th><th>Cloud</th><th>Status</th><th>Resources</th><th>State versions</th><th></th></tr></thead><tbody>
        ${envs.environments.map((e) => `<tr><td><b>${esc(e.name)}</b></td><td>${esc(e.cloud)}</td><td>${statusPill(e.status)}</td><td>${e.resources}</td><td>${e.stateVersions}</td>
          <td><div class="row">${mayPropose(e.cloud) && e.stateVersions > 1 ? `<button class="btn-secondary btn-sm" data-rb="${e.id}">↩ Rollback</button>` : ''}${mayPropose(e.cloud) && e.status === 'active' ? `<button class="btn-secondary btn-sm btn-danger" data-destroy="${e.id}" data-stage="${e.stage}">Destroy</button>` : ''}</div></td></tr>`).join('')}</tbody></table></div>`;
    V.onclick = async (e) => {

      const b = e.target.closest('button');
      try {
        if (b && b.dataset.rb) { const d = await api(`/api/v1/app/environments/${b.dataset.rb}/rollback`, { body: {} }); toast('Rollback proposal created'); go('/app/deployments?id=' + d.id); return; }
        if (b && b.dataset.destroy) {
          if (!confirm(`Request destroy of this environment?${b.dataset.stage === 'prod' ? '\nProduction destroy requires TWO approvers.' : ''}`)) return;
          const d = await api(`/api/v1/app/environments/${b.dataset.destroy}/destroy`, { body: {} }); toast('Destroy request created'); go('/app/deployments?id=' + d.id); return;
        }
        if (b && (b.dataset.approve || b.dataset.reject)) {
          const id = b.dataset.approve || b.dataset.reject;
          const reason = $('#apReason') ? $('#apReason').value : '';
          await api(`/api/v1/app/deployments/${id}/${b.dataset.approve ? 'approve' : 'reject'}`, { body: { reason } });
          toast(b.dataset.approve ? 'Approved' : 'Rejected'); go('/app/deployments?id=' + id); return;
        }
      } catch (err) { toast(err.message, 'err'); return; }
    };
    if (sel) await detail(sel, seq);
  };
  function changeSummary(x, inventory) {
    if (x.status !== 'pending_approval') return `<pre class="code">${esc(JSON.stringify(x.spec.resources,null,2))}</pre>`;
    const current = inventory.filter(r => r.environmentId === x.environmentId && r.source === 'portal');
    const proposed = x.action === 'destroy' ? [] : x.spec.resources;
    const paired = new Set();
    const row = (label,name,before,after) => `<details><summary>${esc(label)} · ${esc(name)}</summary><div class="grid g2"><div>Workspace record<pre class="code">${esc(before ? JSON.stringify(before,null,2) : 'No record')}</pre></div><div>Proposed<pre class="code">${esc(after ? JSON.stringify(after,null,2) : 'Remove record')}</pre></div></div></details>`;
    const snapshot = (r,config) => ({name:r.name,module:r.module,version:r.version,config});
    const lines = proposed.map(r => {
      const old = current.find(item => item.id === `${x.environmentId}-${r.id}`) || (x.adoptResourceId && inventory.find(item => item.id === x.adoptResourceId && r.id === item.id));
      if (old) paired.add(old.id);
      return row(old ? 'Compare' : 'Add', r.name, old && snapshot(old,old.live), snapshot(r,r.config));
    });
    if (x.action !== 'remediate') current.filter(r => !paired.has(r.id)).forEach(r => lines.push(row('Remove',r.name,snapshot(r,r.live),null)));
    return '<p class="small muted">Compared with current stored inventory, not a live provider plan.</p>' + (lines.join('') || '<p>No matching records.</p>');
  }
  async function detail(id, seq) {
    clearTimers();
    const [x, inv] = await Promise.all([api('/api/v1/app/deployments/' + encodeURIComponent(id)), api('/api/v1/app/resources')]);
    if (seq !== routeSeq || x.id !== id || !$('#depDetail')) return;
    const mine = x.requestedBy === ME.user.email;
    const already = x.approvals.some((a) => a.by === ME.user.email);
    const canAct = can('approve') && x.status === 'pending_approval' && eligible(x.spec.cloud,x.connectionId) && !already && !(x.stage === 'prod' && mine);
    $('#depDetail').innerHTML = `
      <div class="row" style="justify-content:space-between"><h3>${esc(x.title)}</h3>${statusPill(x.status)}</div>
      <div class="kv small"><div>Proposal ID</div><div>${esc(x.id)}</div><div>Action</div><div>${esc(x.action)}</div><div>Environment</div><div>${esc(x.environment)} (${esc(x.stage)})</div><div>Cloud / region</div><div>${esc(x.spec.cloud)} · ${esc(x.spec.region)}</div>
        <div>Policy gate</div><div>${x.checks.passed}/${x.checks.total} passed</div><div>Runner</div><div>${esc(x.runner)} · simulated</div><div>Requested by</div><div>${esc(x.requestedBy)}</div>
        <div>Approvals</div><div>${x.approvals.length}/${x.requiredApprovals} ${x.approvals.map((a) => esc(a.by)).join(', ')}</div></div>
      <details style="margin-bottom:10px" open><summary>Requested resource changes</summary>${changeSummary(x,inv.resources)}</details>
      ${canAct ? `<div class="field"><input class="input" id="apReason" placeholder="Approval note (optional)"></div><div class="row" style="margin-bottom:12px"><button class="btn-primary btn-sm btn-green" data-approve="${x.id}">✓ Approve${x.requiredApprovals > 1 ? ` (${x.approvals.length + 1}/${x.requiredApprovals})` : ''}</button><button class="btn-secondary btn-sm btn-danger" data-reject="${x.id}">✗ Reject</button></div>` : ''}
      ${x.status === 'pending_approval' && !canAct ? `<p class="small muted" style="margin-bottom:10px">${!can('approve') ? 'Waiting for a Tech Lead to approve.' : !eligible(x.spec.cloud,x.connectionId) ? 'Approval unavailable: check the workspace mode and original scoped connection.' : already ? 'You already approved. Waiting for another approver.' : 'Production changes must be approved by someone other than the requester.'}</p>` : ''}
      <div class="small muted" style="margin-bottom:6px">Runner logs ${['queued', 'running'].includes(x.status) ? '<span class="pill purple">streaming</span>' : ''}</div>
      <div class="logbox" id="logbox">${x.logs.map(logLine).join('') || '<span class="muted">Logs appear after approval.</span>'}</div>`;
    if (['queued', 'running'].includes(x.status)) {
      let next = x.logs.length;
      timers.push(setInterval(async () => {
        let l;
        try { l = await api(`/api/v1/app/deployments/${encodeURIComponent(id)}/logs?offset=${next}`); }
        catch (err) { if (seq === routeSeq) { clearTimers(); toast('Log updates stopped: ' + err.message,'err'); } return; }
        if (seq !== routeSeq) return;
        const box = $('#logbox'); if (!box) return;
        if (l.lines.length) { box.insertAdjacentHTML('beforeend', l.lines.map(logLine).join('')); box.scrollTop = box.scrollHeight; next = l.next; }
        if (!['queued', 'running'].includes(l.status)) { clearTimers(); toast(`Deployment ${l.status}`, l.status === 'succeeded' ? 'ok' : 'err'); VIEWS.deployments(); refreshCounts(); }
      }, 800));
    }
  }
  const logLine = (l) => `<div><span class="ts">${new Date(l.ts).toLocaleTimeString()}</span>${esc(l.line)}</div>`;

  // ------------------------------------------------------------------ integrations
  const CONN_FIELDS = {
    aws: [['roleArn', 'IAM Role ARN', 'arn:aws:iam::123456789012:role/GenAntiGravityAudit']],
    gcp: [['workloadIdentityProvider', 'Workload Identity Provider', 'projects/123/locations/global/workloadIdentityPools/ga/providers/ga'], ['serviceAccount', 'Service account', 'ga-audit@project.iam.gserviceaccount.com']],
    azure: [['tenantId', 'Tenant ID', '00000000-0000-0000-0000-000000000000'], ['clientId', 'Managed Identity client ID', '00000000-0000-0000-0000-000000000000'], ['subscriptionId', 'Subscription ID', '']],
    oci: [['tenancyOcid', 'Tenancy OCID', 'ocid1.tenancy.oc1..'], ['dynamicGroup', 'Dynamic group', 'genantigravity-runners']],
    digitalocean: [['tokenSecretRef', 'Scoped token secret reference', 'secret-ref:digitalocean/readonly']],
  };
  const INT_FIELDS = {
    slack: [['webhookEnvRef', 'Webhook env var name', 'SLACK_WEBHOOK_URL'], ['channel', 'Channel', '#infra-approvals']],
    teams: [['webhookEnvRef', 'Webhook env var name', 'TEAMS_WEBHOOK_URL']],
    github: [['repo', 'Repository (owner/name)', 'acme/infrastructure'], ['tokenEnvRef', 'Token env var name', 'GITHUB_TOKEN'], ['baseBranch', 'Base branch', 'main']],
    gitlab: [['project', 'Project path', 'acme/infrastructure'], ['tokenEnvRef', 'Token env var name', 'GITLAB_TOKEN']],
    jira: [['siteUrl', 'Site URL', 'https://acme.atlassian.net'], ['project', 'Project key', 'SEC'], ['webhookEnvRef', 'Automation webhook env var', 'JIRA_WEBHOOK_URL']],
    pagerduty: [['webhookEnvRef', 'Events API webhook env var', 'PAGERDUTY_WEBHOOK_URL'], ['service', 'Service', 'cloud-security']],
    secrets_ref: [['provider', 'Provider', 'aws-secrets-manager'], ['secretRef', 'Secret reference', 'arn:aws:secretsmanager:ap-south-1:123:secret:db']],
    aws_role: [['roleArn', 'Role ARN', 'arn:aws:iam::123456789012:role/Deploy']], gcp_wif: [['provider', 'WIF provider', 'projects/…']], azure_mi: [['clientId', 'Client ID', '']],
  };
  VIEWS.integrations = async () => {
    const seq = routeSeq;
    const [c, i] = await Promise.all([api('/api/v1/app/connections'), api('/api/v1/app/integrations')]);
    const edit = can('integrations');
    if (seq !== routeSeq) return;
    V.innerHTML = `
      <div class="view-head"><div><h2>Integrations</h2><p>Connection verification checks local configuration only. Provider access and external delivery are not confirmed.</p></div></div>
      <div class="card"><div class="row" style="justify-content:space-between"><h3>☁️ Cloud connections</h3>${edit ? '<button class="btn-primary btn-sm" id="addConn">+ Connect cloud</button>' : ''}</div>
        ${c.connections.length ? `<table class="t"><thead><tr><th>Name</th><th>Cloud</th><th>Mode</th><th>Identity</th><th>Status</th><th></th></tr></thead><tbody>${c.connections.map((x) => `<tr><td><b>${esc(x.name)}</b><div class="small muted">${ago(x.createdAt)}</div></td><td>${esc(x.cloud)}</td><td>${x.mode === 'read_only' ? '<span class="pill green">read-only</span>' : '<span class="pill orange">scoped deploy</span>'}</td>
          <td class="mono small">${Object.entries(x.identity).filter(([k]) => !['trustPolicy'].includes(k)).map(([k, v]) => `${esc(k)}: ${esc(typeof v === 'object' ? JSON.stringify(v) : v)}`).join('<br>')}${x.identity.trustPolicy ? `<br><a href="#" data-trust="${x.id}" style="color:#f97316">View trust policy</a>` : ''}</td>
          <td>${statusPill(x.status)}</td><td><div class="row">${edit && x.status !== 'verified' ? `<button class="btn-primary btn-sm" data-verify="${x.id}">Verify locally</button>` : ''}${edit ? `<button class="btn-secondary btn-sm btn-danger" data-delconn="${x.id}">Remove</button>` : ''}</div></td></tr>`).join('')}</tbody></table>` : '<div class="empty">No cloud connected yet. Start with a read-only role.</div>'}</div>
      <div class="card" style="margin-top:18px"><div class="row" style="justify-content:space-between"><h3>🔌 Tools &amp; notifications</h3>${edit ? '<button class="btn-primary btn-sm" id="addInt">+ Add integration</button>' : ''}</div>
        ${i.integrations.length ? `<table class="t"><thead><tr><th>Name</th><th>Type</th><th>Config (references only)</th><th>Last event</th><th></th></tr></thead><tbody>${i.integrations.map((x) => `<tr><td><b>${esc(x.name)}</b></td><td>${esc(i.kinds[x.kind])}</td><td class="mono small">${Object.entries(x.config).map(([k, v]) => `${esc(k)}: ${esc(Array.isArray(v) ? v.join(', ') : v)}`).join('<br>')}</td>
          <td class="small">${x.lastEvent ? `${esc(x.lastEvent.event)}<div class="muted">${esc(x.lastEvent.status)} · ${ago(x.lastEvent.ts)}</div>` : '<span class="muted">—</span>'}</td>
          <td><div class="row">${edit ? `${['slack','teams','jira','pagerduty'].includes(x.kind) && x.enabled !== false ? `<button class="btn-secondary btn-sm" data-test="${x.id}">Queue test</button>` : '<span class="small muted">Test unavailable</span>'}<button class="btn-secondary btn-sm btn-danger" data-delint="${x.id}">Remove</button>` : ''}</div></td></tr>`).join('')}</tbody></table>` : '<div class="empty">No integrations yet</div>'}</div>`;
    if ($('#addConn')) $('#addConn').onclick = () => connModal();
    if ($('#addInt')) $('#addInt').onclick = () => intModal(i.kinds);
    V.onclick = async (e) => {
      const t = e.target.closest('[data-trust]');
      if (t) { e.preventDefault(); const x = c.connections.find((y) => y.id === t.dataset.trust); modal('IAM trust policy', `<p class="small muted" style="margin-bottom:8px">Create the role in your AWS account with this trust policy and attach <b>${esc(x.identity.managedPolicy)}</b>.</p><pre class="code">${esc(JSON.stringify(x.identity.trustPolicy, null, 2))}</pre>`); return; }
      const b = e.target.closest('button');
      if (!b) return;
      try {
        if (b.dataset.verify) { await api(`/api/v1/app/connections/${b.dataset.verify}/verify`, { body: {} }); toast('Local configuration verified; provider access not tested'); }
        else if (b.dataset.delconn) { if (!confirm('Remove this connection?')) return; await api(`/api/v1/app/connections/${b.dataset.delconn}`, { method: 'DELETE' }); toast('Removed'); }
        else if (b.dataset.test) { await api(`/api/v1/app/integrations/${b.dataset.test}/test`, { body: {} }); toast('Test queued. Check Last event for the delivery result.'); route(); return; }
        else if (b.dataset.delint) { if (!confirm('Remove this integration?')) return; await api(`/api/v1/app/integrations/${b.dataset.delint}`, { method: 'DELETE' }); toast('Removed'); }
        else return;
        VIEWS.integrations();
      } catch (err) { toast(err.message, 'err'); }
    };
  };
  function fieldsHtml(list) { return list.map(([k, l, ph]) => `<div class="field"><label>${esc(l)}</label><input class="input" data-k="${k}" placeholder="${esc(ph)}"></div>`).join(''); }
  function connModal() {
    modal('Connect a cloud (no static keys)', `
      <div class="grid g2"><div class="field"><label>Cloud</label><select class="input" id="cnCloud">${Object.keys(META.clouds).map((c) => `<option value="${c}">${esc(META.clouds[c].name)}</option>`).join('')}</select></div>
      <div class="field"><label>Mode</label><select class="input" id="cnMode"><option value="read_only">Read-only audit</option><option value="scoped_deploy">Scoped deploy</option></select></div></div>
      <div class="field"><label>Name</label><input class="input" id="cnName" placeholder="prod-account"></div>
      <div id="cnFields"></div><p class="small muted" id="cnHint"></p>
      <button class="btn-primary" id="cnSave" style="margin-top:8px">Create connection</button>`, (root) => {
      const fill = () => { const c = $('#cnCloud').value; $('#cnFields').innerHTML = fieldsHtml(CONN_FIELDS[c]); $('#cnHint').textContent = `Identity: ${META.clouds[c].identity}. We generate an External ID for AWS roles.`; };
      $('#cnCloud').onchange = fill; fill();
      $('#cnSave').onclick = async () => {
        const identity = {}; $$('#cnFields [data-k]').forEach((i) => { if (i.value.trim()) identity[i.dataset.k] = i.value.trim(); });
        try { await api('/api/v1/app/connections', { body: { cloud: $('#cnCloud').value, mode: $('#cnMode').value, name: $('#cnName').value || 'connection', identity } }); closeModal(); toast('Connection created, verify it next'); VIEWS.integrations(); } catch (e) { toast(e.message, 'err'); }
      };
    });
  }
  function intModal(kinds) {
    modal('Add integration', `
      <div class="field"><label>Type</label><select class="input" id="inKind">${Object.entries(kinds).filter(([k]) => INT_FIELDS[k]).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select></div>
      <div class="field"><label>Name</label><input class="input" id="inName" placeholder="#infra-approvals"></div>
      <div id="inFields"></div>
      <div class="field"><label>Events (comma separated, empty = all)</label><input class="input" id="inEvents" placeholder="approval.requested, drift.detected, scan.critical, deployment.failed"></div>
      <p class="small muted">Secrets are never stored: reference an environment variable or secrets-manager entry on the server.</p>
      <button class="btn-primary" id="inSave" style="margin-top:8px">Add</button>`, () => {
      const fill = () => { $('#inFields').innerHTML = fieldsHtml(INT_FIELDS[$('#inKind').value]); };
      $('#inKind').onchange = fill; fill();
      $('#inSave').onclick = async () => {
        const config = {}; $$('#inFields [data-k]').forEach((i) => { if (i.value.trim()) config[i.dataset.k] = i.value.trim(); });
        const ev = $('#inEvents').value.split(',').map((s) => s.trim()).filter(Boolean); if (ev.length) config.events = ev;
        try { await api('/api/v1/app/integrations', { body: { kind: $('#inKind').value, name: $('#inName').value || $('#inKind').value, config } }); closeModal(); toast('Integration added'); VIEWS.integrations(); } catch (e) { toast(e.message, 'err'); }
      };
    });
  }

  // ------------------------------------------------------------------ audit logs
  VIEWS['audit-logs'] = async () => {
    if (!can('audit')) { V.innerHTML = '<div class="card empty">The audit log is available to Tech Leads and Security Auditors.</div>'; return; }
    V.innerHTML = `<div class="view-head"><div><h2>Immutable Audit Logs</h2><p>Tenant activity only. Chain verification covers the platform log.</p></div>
      <div class="row"><span id="chain"></span><input class="input" id="aq" placeholder="Search actions, users, targets…" style="width:280px"></div></div>
      <div class="card table-wrap" id="atable"><div class="loading">Loading…</div></div>`;
    const load = async () => {
      const table = $('#atable'); if (!table) return;
      let d; try { d = await api('/api/v1/app/audit-logs?limit=500&q=' + encodeURIComponent($('#aq').value)); }
      catch (err) { if (table.isConnected) { $('#chain').textContent = ''; table.textContent = 'Audit records unavailable: ' + err.message; } return; }
      if (!table.isConnected) return;
      $('#chain').innerHTML = d.chain.valid ? `<span class="pill green">⛓️ platform chain valid · ${d.chain.entries} entries</span>` : `<span class="pill red">chain broken at #${d.chain.brokenAt}</span>`;
      $('#atable').innerHTML = d.entries.length ? `<table class="t"><thead><tr><th>#</th><th>Time</th><th>Actor</th><th>Action</th><th>Target</th><th>Details</th><th>Hash</th></tr></thead><tbody>${d.entries.map((e) => `<tr><td class="muted">${e.seq}</td><td class="small">${new Date(e.ts).toLocaleString()}</td><td>${esc(e.actor)}</td><td class="mono">${esc(e.action)}</td><td class="small">${esc(e.target)}</td><td class="mono small" style="max-width:280px">${esc(JSON.stringify(e.details))}</td><td class="mono small muted" title="${esc(e.hash)}">${esc(e.hash.slice(0, 10))}…</td></tr>`).join('')}</tbody></table>` : '<div class="empty">No entries</div>';
    };
    let t; $('#aq').oninput = () => { clearTimeout(t); t = setTimeout(load, 300); };
    load();
  };

  // ------------------------------------------------------------------ settings & RBAC
  VIEWS.settings = async () => {
    const seq = routeSeq;
    const [s, u] = await Promise.all([api('/api/v1/app/settings'), api('/api/v1/app/users')]);
    const o = s.org, edit = can('settings'), mu = can('manage_users');
    const sso = o.sso || {};
    if (seq !== routeSeq) return;
    V.innerHTML = `
      <div class="view-head"><div><h2>Settings &amp; RBAC</h2><p>Organization, access mode, SSO, users and roles.</p></div></div>
      <div class="grid g2">
        <div class="card"><h3>🏢 Organization</h3>
          <div class="field"><label>Name</label><input class="input" id="stName" value="${esc(o.name)}" ${edit ? '' : 'disabled'}></div>
          <div class="field"><label>Access mode</label><select class="input" id="stMode" ${edit ? '' : 'disabled'}>${Object.entries(s.modes).map(([k, v]) => `<option value="${k}" ${o.mode === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></div>
          <div class="field"><label>Compliance frameworks in scope</label><div class="row">${Object.entries(META.frameworks).map(([k, f]) => `<label class="pill" style="cursor:pointer"><input type="checkbox" data-fw="${k}" ${(o.frameworks || []).includes(k) ? 'checked' : ''} ${edit ? '' : 'disabled'}> ${esc(f.name)}</label>`).join('')}</div></div>
          <div class="field"><label>Scheduled drift detection</label><select class="input" id="stDrift" ${edit ? '' : 'disabled'}>${['hourly', 'daily', 'weekly', 'off'].map((x) => `<option ${o.driftSchedule === x ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
          ${edit ? '<button class="btn-primary btn-sm" id="stSave">Save organization</button>' : ''}</div>
        <div class="card"><h3>🔑 Enterprise SAML SSO</h3>
          <div class="field"><label class="row"><input type="checkbox" id="ssoOn" ${sso.enabled ? 'checked' : ''} ${edit ? '' : 'disabled'}> Enable SSO for this organization</label></div>
          <div class="field"><label>Email domains (comma separated)</label><input class="input" id="ssoDomains" value="${esc((sso.domains || []).join(', '))}" placeholder="acme.com" ${edit ? '' : 'disabled'}></div>
          <div class="field"><label>IdP SSO URL</label><input class="input" id="ssoUrl" value="${esc(sso.idpSsoUrl || '')}" placeholder="https://acme.okta.com/app/…/sso/saml" ${edit ? '' : 'disabled'}></div>
          <div class="field"><label>IdP Entity ID</label><input class="input" id="ssoEntity" value="${esc(sso.idpEntityId || '')}" ${edit ? '' : 'disabled'}></div>
          <div class="field"><label>Signing certificate secret reference</label><input class="input" id="ssoCert" value="${esc(sso.certificateRef || '')}" placeholder="secret-ref:sso/idp-cert" ${edit ? '' : 'disabled'}></div>
          <p class="small muted">ACS URL: <span class="mono">${esc((GA_CONFIG.api || location.origin) + '/api/auth/sso/' + o.id + '/acs')}</span></p>
          ${edit ? '<button class="btn-primary btn-sm" id="ssoSave" style="margin-top:8px">Save SSO</button>' : ''}</div>
      </div>
      <div class="grid g2" style="margin-top:18px">
        <div class="card"><div class="row" style="justify-content:space-between"><h3>👥 Users &amp; roles</h3>${mu ? '<button class="btn-primary btn-sm" id="invBtn">+ Invite</button>' : ''}</div>
          <table class="t"><thead><tr><th>User</th><th>Role</th><th>MFA</th><th></th></tr></thead><tbody>${u.users.map((x) => `<tr><td><b>${esc(x.firstName)} ${esc(x.lastName)}</b><div class="small muted">${esc(x.email)}</div></td>
            <td>${mu && x.email !== ME.user.email && x.role !== 'super_admin' ? `<select class="input" data-role="${esc(x.email)}" style="padding:6px">${['developer', 'tech_lead', 'security_auditor'].map((r) => `<option value="${r}" ${x.role === r ? 'selected' : ''}>${roleLabel(r)}</option>`).join('')}</select>` : esc(roleLabel(x.role))}</td>
            <td>${x.mfaEnabled ? '<span class="pill green">on</span>' : '<span class="pill gray">off</span>'}</td>
            <td>${mu && x.email !== ME.user.email && x.role !== 'super_admin' ? `<button class="btn-secondary btn-sm ${x.disabled ? '' : 'btn-danger'}" data-dis="${esc(x.email)}" data-v="${!x.disabled}">${x.disabled ? 'Enable' : 'Disable'}</button>` : ''}</td></tr>`).join('')}</tbody></table>
          ${u.invites.length ? `<h3 style="margin-top:16px;font-size:.9em">Pending invites</h3>${u.invites.map((i) => `<div class="small">${esc(i.email)} · ${esc(roleLabel(i.role))} · <span class="mono">${esc(i.code)}</span></div>`).join('')}` : ''}</div>
        <div class="card"><h3>🔐 Role permissions</h3><table class="t"><thead><tr><th>Permission</th>${Object.keys(s.permissions).map((r) => `<th>${esc(roleLabel(r))}</th>`).join('')}</tr></thead><tbody>
          ${[...new Set(Object.values(s.permissions).flat())].sort().map((p) => `<tr><td class="mono">${esc(p)}</td>${Object.values(s.permissions).map((ps) => `<td>${ps.includes(p) ? '<span style="color:#4ade80">✓</span>' : '<span class="muted">—</span>'}</td>`).join('')}</tr>`).join('')}</tbody></table>
          <h3 style="margin-top:18px">🛡️ My security</h3><p class="small">Signed in as <b>${esc(ME.user.email)}</b> (${esc(roleLabel(ME.user.role))}). MFA: ${ME.user.mfaEnabled ? '<span class="pill green">enabled</span>' : '<span class="pill amber">not enabled</span>'}</p>
          ${!ME.user.mfaEnabled ? '<button class="btn-secondary btn-sm" id="mfaBtn" style="margin-top:8px">Enable MFA</button>' : ''}</div>
      </div>`;
    if ($('#stSave')) $('#stSave').onclick = async () => {
      try { await api('/api/v1/app/settings', { method: 'PATCH', body: { name: $('#stName').value, mode: $('#stMode').value, driftSchedule: $('#stDrift').value, frameworks: $$('[data-fw]').filter((i) => i.checked).map((i) => i.dataset.fw) } }); toast('Organization saved'); boot(true); } catch (e) { toast(e.message, 'err'); }
    };
    if ($('#ssoSave')) $('#ssoSave').onclick = async () => {
      try { await api('/api/v1/app/settings', { method: 'PATCH', body: { sso: { enabled: $('#ssoOn').checked, domains: $('#ssoDomains').value.split(','), idpSsoUrl: $('#ssoUrl').value.trim(), idpEntityId: $('#ssoEntity').value.trim(), certificateRef: $('#ssoCert').value.trim() } } }); toast('SSO saved'); } catch (e) { toast(e.message, 'err'); }
    };
    if ($('#invBtn')) $('#invBtn').onclick = () => modal('Invite a teammate', `<div class="field"><label>Email</label><input class="input" id="ivEmail"></div>
      <div class="field"><label>Role</label><select class="input" id="ivRole">${['developer', 'tech_lead', 'security_auditor'].map((r) => `<option value="${r}">${roleLabel(r)}</option>`).join('')}</select></div>
      <button class="btn-primary" id="ivSend">Create invite</button><div id="ivOut" style="margin-top:12px"></div>`, () => {
      $('#ivSend').onclick = async () => {
        try { const r = await api('/api/v1/app/users/invite', { body: { email: $('#ivEmail').value, role: $('#ivRole').value } }); $('#ivOut').innerHTML = `<p class="small">Share this sign-up link:</p><pre class="code">${esc(location.origin + GA_PATH(r.signupUrl))}</pre>`; } catch (e) { toast(e.message, 'err'); }
      };
    });
    V.onchange = async (e) => {
      const sel = e.target.closest('[data-role]');
      if (sel) { try { await api(`/api/v1/app/users/${encodeURIComponent(sel.dataset.role)}`, { method: 'PATCH', body: { role: sel.value } }); toast('Role updated'); } catch (err) { toast(err.message, 'err'); } }
    };
    V.onclick = async (e) => {
      const b = e.target.closest('[data-dis]');
      if (b) { try { await api(`/api/v1/app/users/${encodeURIComponent(b.dataset.dis)}`, { method: 'PATCH', body: { disabled: b.dataset.v === 'true' } }); toast('User updated'); VIEWS.settings(); } catch (err) { toast(err.message, 'err'); } }
      if (e.target.id === 'mfaBtn') mfaSetup();
    };
  };
  async function mfaSetup() {
    try {
      const s = await api('/api/auth/mfa/setup', { body: {} });
      modal('Enable MFA', `<p class="small muted">Add this key to your authenticator app, then enter the 6-digit code.</p><pre class="code" style="text-align:center;font-size:1em">${esc(s.secret)}</pre>
        <p class="small"><a href="${esc(s.otpauthUrl)}" style="color:#f97316">Open in authenticator app</a></p><div class="field"><input class="input" id="mfaC" placeholder="123456" maxlength="6"></div><button class="btn-primary" id="mfaOk">Verify &amp; enable</button>`, () => {
        $('#mfaOk').onclick = async () => {
          try { const r = await api('/api/auth/mfa/enable', { body: { code: $('#mfaC').value } }); localStorage.setItem('authToken', r.token); closeModal(); toast('MFA enabled'); boot(true); } catch (e) { toast(e.message, 'err'); }
        };
      });
    } catch (e) { toast(e.message, 'err'); }
  }

  // ------------------------------------------------------------------ boot
  async function boot() {
    document.body.dataset.session = 'loading'; $('#logoutBtn').onclick = GA.logout;
    try {
      ME = await GA.session({reportErrors:true}); if (!ME) return;
      const u = ME.user;
      $('#userName').textContent = `${u.firstName || ''} ${u.lastName || ''}`.trim() || u.email;
      $('#userRole').textContent = roleLabel(u.role);
      $('#avatar').textContent = (u.firstName || u.email)[0].toUpperCase();
      $('#orgName').textContent = u.organization || 'No tenant workspace';
      $('#adminLink').hidden = !can('admin');
      if (u.suspended || (!u.orgId && can('admin'))) {
        notice(u.suspended ? 'Tenant workspace suspended' : 'No tenant workspace assigned', can('admin') ? 'Platform operations remain separate from a tenant workspace. Selecting a tenant there does not switch your membership.' : 'Contact your organization administrator for access.', can('admin') ? link('/admin','Open platform operations',true) : ''); return;
      }
      if (!u.orgId || !u.onboarded) { location.replace(GA_PATH('/onboarding') + '?next=' + encodeURIComponent(GA_REL(location.pathname) + location.search + location.hash)); return; }
      META = await api('/api/v1/app/meta');
      $('#orgMode').textContent = META.modes[u.mode] || 'Unknown access mode';
      $('#modePill').textContent = $('#orgMode').textContent; $('#modePill').hidden = false;
      $$('.nav-item[data-view]').forEach(a => { a.hidden = !allowed(a.dataset.view); });
      document.body.dataset.session = 'ready'; await route();
    } catch (e) { notice('Workspace access unavailable',e.message,'<button class="btn-secondary" id="retrySession">Check access again</button>'); $('#retrySession').onclick = boot; }
  }
  boot();
})();
