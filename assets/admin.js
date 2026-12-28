/* Super Admin panel (/admin/*). Depends on portal-common.js */
(function () {
  'use strict';
  const { api, toast, modal, closeModal, esc, $, $$, ago, statusPill, sevPill } = GA;
  const V = $('#view');
  const TITLES = { overview: 'Platform Overview', tenants: 'Tenant Management', modules: 'Golden Module Registry', policies: 'OPA / Checkov Policy Manager',
    ai: 'AI Guardrails & RAG Vector Index', runners: 'Ephemeral Runner Queue Health', audit: 'Global Admin Audit Log' };
  const VIEWS = {};
  let timer = null;

  const viewName = () => { const p = GA_REL(location.pathname).replace(/^\/admin\/?/, '').split('/')[0]; return TITLES[p] ? p : 'overview'; };
  async function route() {
    clearInterval(timer);
    const v = viewName();
    $$('.nav-item[data-view]').forEach((a) => a.classList.toggle('active', a.dataset.view === v));
    $('#viewTitle').textContent = TITLES[v];
    V.onclick = null; V.onchange = null;
    V.innerHTML = '<div class="loading">Loading…</div>';
    try { await VIEWS[v](); } catch (e) { V.innerHTML = `<div class="card empty">⚠️ ${esc(e.message)}</div>`; }
  }
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href]');
    if (!a || a.dataset.ext || !GA_REL(a.getAttribute('href')).startsWith('/admin')) return;
    e.preventDefault(); history.pushState(null, '', a.getAttribute('href')); route();
  });
  addEventListener('popstate', route);
  const stat = (k, v, cls = '') => `<div class="card stat"><div class="k">${k}</div><div class="v ${cls}">${v}</div></div>`;

  VIEWS.overview = async () => {
    const d = await api('/api/v1/admin/overview');
    V.innerHTML = `<div class="view-head"><div><h2>Platform overview</h2><p>All tenants, modules, policies and runners.</p></div></div>
      <div class="grid g4">${stat('Tenants', d.tenants)}${stat('Users', d.users)}${stat('Live resources', d.resources)}${stat('Deployments', d.deployments)}
        ${stat('Golden Modules', d.modules, 'purple')}${stat('Policies', d.policies, 'purple')}${stat('Audit entries', d.auditEntries)}${stat('Runner health', d.runners.healthy ? 'Healthy' : 'Degraded', d.runners.healthy ? 'green' : 'red')}</div>
      <div class="card" style="margin-top:18px"><h3>⚙️ Runner queue</h3><div class="grid g6">${stat('Pending approval', d.runners.pendingApproval, 'orange')}${stat('Queued', d.runners.queued)}${stat('Running', d.runners.running, 'purple')}${stat('Succeeded', d.runners.succeeded, 'green')}${stat('Failed', d.runners.failed, d.runners.failed ? 'red' : '')}${stat('Mode', esc(d.runners.mode))}</div></div>`;
  };

  VIEWS.tenants = async () => {
    const d = await api('/api/v1/admin/tenants');
    V.innerHTML = `<div class="view-head"><div><h2>Tenants</h2><p>Suspend a tenant to block all portal access for its users.</p></div></div>
      <div class="card table-wrap"><table class="t"><thead><tr><th>Organization</th><th>Mode</th><th>Clouds</th><th>Frameworks</th><th>Users</th><th>Resources</th><th>Deployments</th><th>Status</th><th></th></tr></thead><tbody>
      ${d.tenants.map((o) => `<tr><td><b>${esc(o.name)}</b><div class="small muted">${esc(o.id)} · ${ago(o.createdAt)}</div></td><td>${esc(o.mode || '—')}</td><td>${esc((o.clouds || []).join(', '))}</td><td class="small">${esc((o.frameworks || []).join(', '))}</td>
        <td>${o.users}</td><td>${o.resources}</td><td>${o.deployments}</td><td>${o.suspended ? '<span class="pill red">suspended</span>' : '<span class="pill green">active</span>'}</td>
        <td><button class="btn-secondary btn-sm ${o.suspended ? '' : 'btn-danger'}" data-t="${esc(o.id)}" data-s="${!o.suspended}">${o.suspended ? 'Reactivate' : 'Suspend'}</button></td></tr>`).join('')}</tbody></table></div>`;
    V.onclick = async (e) => {
      const b = e.target.closest('[data-t]');
      if (!b) return;
      if (b.dataset.s === 'true' && !confirm('Suspend this tenant?')) return;
      try { await api(`/api/v1/admin/tenants/${b.dataset.t}`, { method: 'PATCH', body: { suspended: b.dataset.s === 'true' } }); toast('Tenant updated'); VIEWS.tenants(); } catch (err) { toast(err.message, 'err'); }
    };
  };

  VIEWS.modules = async () => {
    const d = await api('/api/v1/admin/modules');
    const clouds = [...new Set(d.modules.map((m) => m.cloud))];
    V.innerHTML = `<div class="view-head"><div><h2>Golden Module Registry</h2><p>Versioned, pre-audited OpenTofu modules. New versions must pass the security test gate before they publish.</p></div>
      <select class="input" id="mc" style="width:180px"><option value="">All clouds</option>${clouds.map((c) => `<option>${c}</option>`).join('')}</select></div>
      <div class="card table-wrap" id="mt"></div>`;
    const draw = () => {
      const list = d.modules.filter((m) => !$('#mc').value || m.cloud === $('#mc').value);
      $('#mt').innerHTML = `<table class="t"><thead><tr><th>Module</th><th>Cloud resources</th><th>Status</th><th>Versions</th><th>Security tests</th><th></th></tr></thead><tbody>
        ${list.map((m) => `<tr><td><b class="mono">${esc(m.id)}</b><div class="small muted">${esc(m.description)}</div></td><td class="small">${esc(m.resources)}</td><td>${m.status === 'ga' ? '<span class="pill green">GA</span>' : '<span class="pill purple">preview</span>'}</td>
          <td class="small">${m.versions.map((v) => `<div><span class="mono">${esc(v.version)}</span> ${statusPill(v.status)} ${v.status !== 'published' && v.publishedBy ? `<a href="#" data-pub="${esc(m.id)}|${esc(v.version)}" style="color:#4ade80">publish</a>` : ''} ${v.publishedBy && v.status === 'published' ? `<a href="#" data-dep="${esc(m.id)}|${esc(v.version)}" style="color:#fb7185">deprecate</a>` : ''}</div>`).join('')}</td>
          <td class="small">${esc(m.securityTests.join(', '))}</td><td><button class="btn-primary btn-sm" data-new="${esc(m.id)}" data-latest="${esc(m.latestVersion)}">+ Version</button></td></tr>`).join('')}</tbody></table>`;
    };
    $('#mc').onchange = draw; draw();
    V.onclick = async (e) => {
      const a = e.target.closest('[data-pub],[data-dep]');
      if (a) {
        e.preventDefault();
        const [id, ver] = (a.dataset.pub || a.dataset.dep).split('|');
        try { await api(`/api/v1/admin/modules/${id}/versions/${ver}/${a.dataset.pub ? 'publish' : 'deprecate'}`, { body: {} }); toast('Version updated'); VIEWS.modules(); } catch (err) { toast(err.message, 'err'); }
        return;
      }
      const b = e.target.closest('[data-new]');
      if (!b) return;
      const p = b.dataset.latest.split('.').map(Number); p[2]++;
      modal(`Publish new version of ${b.dataset.new}`, `<div class="field"><label>Version (semver)</label><input class="input" id="nv" value="${p.join('.')}"></div>
        <div class="field"><label>Release notes</label><textarea class="input" id="nn" style="font-family:inherit;min-height:80px" placeholder="What changed, security fixes…"></textarea></div>
        <label class="small row" style="margin-bottom:12px"><input type="checkbox" id="np" checked> Publish immediately if security tests pass (otherwise save as draft)</label>
        <button class="btn-primary" id="ns">Run security tests &amp; save</button>`, () => {
        $('#ns').onclick = async () => {
          try { const r = await api(`/api/v1/admin/modules/${b.dataset.new}/versions`, { body: { version: $('#nv').value.trim(), notes: $('#nn').value, publish: $('#np').checked } });
            closeModal(); toast(`v${r.version} ${r.status} · security tests ${r.securityTests.passed}/${r.securityTests.total}`); VIEWS.modules(); } catch (err) { toast(err.message, 'err'); }
        };
      });
    };
  };

  VIEWS.policies = async () => {
    const d = await api('/api/v1/admin/policies');
    V.innerHTML = `<div class="view-head"><div><h2>Policy Manager</h2><p>Global hard gates evaluated for every spec, proposal, apply, scan and evidence pack.</p></div></div>
      <div class="card table-wrap"><table class="t"><thead><tr><th>ID</th><th>Policy</th><th>Applies to</th><th>Frameworks</th><th>Severity</th><th>Enforced</th></tr></thead><tbody>
      ${d.policies.map((p) => `<tr><td class="mono">${esc(p.id)}</td><td>${esc(p.title)}<div class="small muted">${esc(p.remediation)}</div></td><td class="small">${esc(p.appliesTo.join(', '))}</td><td class="small">${esc(p.frameworks.join(', '))}</td>
        <td><select class="input" data-sev="${esc(p.id)}" style="padding:6px">${['critical', 'high', 'medium', 'low'].map((s) => `<option ${p.severity === s ? 'selected' : ''}>${s}</option>`).join('')}</select></td>
        <td><label class="row small"><input type="checkbox" data-en="${esc(p.id)}" ${p.enabled ? 'checked' : ''}> ${p.enabled ? 'on' : 'off'}</label></td></tr>`).join('')}</tbody></table></div>`;
    V.onchange = async (e) => {
      const s = e.target.closest('[data-sev]'), en = e.target.closest('[data-en]');
      try {
        if (s) { await api(`/api/v1/admin/policies/${s.dataset.sev}`, { method: 'PATCH', body: { severity: s.value } }); toast('Severity updated'); }
        if (en) { if (!en.checked && !confirm('Disabling a policy removes a hard gate for every tenant. Continue?')) { en.checked = true; return; }
          await api(`/api/v1/admin/policies/${en.dataset.en}`, { method: 'PATCH', body: { enabled: en.checked } }); toast('Policy updated'); VIEWS.policies(); }
      } catch (err) { toast(err.message, 'err'); }
    };
  };

  VIEWS.ai = async () => {
    const [g, r] = await Promise.all([api('/api/v1/admin/ai/guardrails'), api('/api/v1/admin/ai/rag')]);
    V.innerHTML = `<div class="view-head"><div><h2>AI Guardrails &amp; RAG</h2><p>Controls for the AI Infrastructure Architect.</p></div></div>
      <div class="grid g2">
        <div class="card"><h3>🧱 Guardrails</h3>
          <div class="check-row"><span class="ok">✓</span><div>Out-of-scope topics are declined <span class="pill gray">locked</span></div></div>
          <div class="check-row"><span class="ok">✓</span><div>Never generate raw HCL, Golden Modules only <span class="pill gray">locked</span></div></div>
          <div class="check-row"><span class="ok">✓</span><div>Secret / credential detection in chat <span class="pill gray">locked</span></div></div>
          <div class="check-row"><span class="ok">✓</span><div>Upload limit ${g.maxUploadKb} KB · ${esc(g.systemPrompt)}</div></div>
          <div class="field" style="margin-top:14px"><label>Blocked topics (one per line)</label><textarea class="input" id="bt" style="font-family:inherit">${esc(g.blockedTopics.join('\n'))}</textarea></div>
          <button class="btn-primary btn-sm" id="btSave">Save guardrails</button></div>
        <div class="card"><h3>📚 RAG knowledge index</h3>
          <div class="kv"><div>Documents</div><div>${r.documents}</div><div>Engine</div><div>${esc(r.engine)}</div><div>Last indexed</div><div>${r.lastIndexedAt ? new Date(r.lastIndexedAt).toLocaleString() : 'never'}</div><div>By</div><div>${esc(r.indexedBy || '—')}</div></div>
          <button class="btn-secondary btn-sm" id="reidx">↻ Re-index</button>
          <div class="field" style="margin-top:16px"><label>Test retrieval</label><div class="row"><input class="input" id="rq" placeholder="encryption for databases" style="flex:1"><button class="btn-primary btn-sm" id="rs">Search</button></div></div>
          <div id="rres"></div></div>
      </div>`;
    $('#btSave').onclick = async () => { try { await api('/api/v1/admin/ai/guardrails', { method: 'PATCH', body: { blockedTopics: $('#bt').value.split('\n') } }); toast('Guardrails saved'); } catch (e) { toast(e.message, 'err'); } };
    $('#reidx').onclick = async () => { const x = await api('/api/v1/admin/ai/rag/reindex', { body: {} }); toast(`Indexed ${x.documents} documents, ${x.terms} terms`); VIEWS.ai(); };
    $('#rs').onclick = async () => {
      const x = await api('/api/v1/admin/ai/rag/search?q=' + encodeURIComponent($('#rq').value));
      $('#rres').innerHTML = x.results.map((d) => `<div class="check-row"><span class="mono small" style="color:#fdba74">${d.score}</span><div><b>${esc(d.title)}</b><div class="small muted">${esc(d.text.slice(0, 160))}</div></div></div>`).join('') || '<div class="empty">No matches</div>';
    };
  };

  VIEWS.runners = async () => {
    const draw = async () => {
      const d = await api('/api/v1/admin/runners');
      const s = d.stats;
      V.innerHTML = `<div class="view-head"><div><h2>Ephemeral runner queue</h2><p>Each apply runs in a fresh, short-lived workspace that is wiped afterwards. Mode: <b>${esc(s.mode)}</b>. Auto-refresh every 3s.</p></div></div>
        <div class="grid g6">${stat('Pending approval', s.pendingApproval, 'orange')}${stat('Queued', s.queued)}${stat('Running', s.running, 'purple')}${stat('Succeeded', s.succeeded, 'green')}${stat('Failed', s.failed, s.failed ? 'red' : '')}${stat('Health', s.healthy ? 'OK' : 'Busy', s.healthy ? 'green' : 'red')}</div>
        <div class="card table-wrap" style="margin-top:18px"><h3>Recent runs</h3><table class="t"><thead><tr><th>Runner</th><th>Tenant</th><th>Change</th><th>Status</th><th>Started</th><th>Finished</th></tr></thead><tbody>
        ${d.recent.map((x) => `<tr><td class="mono">${esc(x.runner)}</td><td class="small">${esc(x.orgId)}</td><td>${esc(x.title)}<div class="small muted">${esc(x.action)} · ${esc(x.environment)}</div></td><td>${statusPill(x.status)}</td><td class="small">${ago(x.startedAt)}</td><td class="small">${ago(x.finishedAt)}</td></tr>`).join('')}</tbody></table></div>`;
    };
    await draw();
    timer = setInterval(draw, 3000);
  };

  VIEWS.audit = async () => {
    V.innerHTML = `<div class="view-head"><div><h2>Global audit log</h2><p>Every tenant and admin action, hash-chained.</p></div><div class="row"><span id="chain"></span><input class="input" id="aq" placeholder="Search…" style="width:260px"></div></div><div class="card table-wrap" id="at"></div>`;
    const load = async () => {
      const d = await api('/api/v1/admin/audit-logs?q=' + encodeURIComponent($('#aq').value));
      $('#chain').innerHTML = d.chain.valid ? `<span class="pill green">⛓️ chain valid · ${d.chain.entries}</span>` : `<span class="pill red">broken at #${d.chain.brokenAt}</span>`;
      $('#at').innerHTML = `<table class="t"><thead><tr><th>#</th><th>Time</th><th>Tenant</th><th>Actor</th><th>Action</th><th>Target</th><th>Hash</th></tr></thead><tbody>${d.entries.map((e) => `<tr><td class="muted">${e.seq}</td><td class="small">${new Date(e.ts).toLocaleString()}</td><td class="small">${esc(e.orgId || '—')}</td><td>${esc(e.actor)}</td><td class="mono">${esc(e.action)}</td><td class="small">${esc(e.target)}</td><td class="mono small muted">${esc(e.hash.slice(0, 10))}…</td></tr>`).join('')}</tbody></table>`;
    };
    let t; $('#aq').oninput = () => { clearTimeout(t); t = setTimeout(load, 300); };
    load();
  };

  (async function boot() {
    const me = await GA.session();
    if (!me) return;
    if (me.user.role !== 'super_admin') { location.href = GA_PATH('/app'); return; }
    $('#userName').textContent = me.user.email;
    $('#avatar').textContent = (me.user.firstName || 'A')[0].toUpperCase();
    $('#toPortal').hidden = !me.user.orgId;
    $('#logoutBtn').onclick = GA.logout;
    route();
  })();
})();
