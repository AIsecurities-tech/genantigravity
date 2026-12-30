/* Platform administration. The shared session and API helpers enforce the normal login flow. */
(function () {
  'use strict';
  const { api, esc, $, $$, statusPill } = GA;
  const titles = { overview: 'Platform overview', tenants: 'Tenant management', modules: 'Golden Module Registry', policies: 'Policy Manager', ai: 'AI Guardrails & RAG', runners: 'Runner queue', audit: 'Global audit log' };
  const views = {}, root = $('#view'), dialog = $('#review'), menu = $('#menu');
  const path = (p) => '/api/v1/admin/' + p, enc = encodeURIComponent;
  const get = (p) => api(path(p));
  const save = (p, body, method) => api(path(p), { body, method });
  const ts = (v) => v && Number.isFinite(Date.parse(v)) ? new Date(v).toLocaleString() : 'Unknown';
  const fields = (pairs) => `<dl>${pairs.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v ?? 'Unknown')}</dd>`).join('')}</dl>`;
  const id = (v) => `<span class="ident">${esc(v)}</span>`;
  const empty = (msg) => `<p class="empty">${esc(msg)}</p>`;
  const head = (msg) => `<div class="view-head"><p>${esc(msg)}</p></div>`;
  const stat = (label, value) => `<div class="card stat"><div class="k">${esc(label)}</div><div class="v">${esc(value ?? 'Unknown')}</div></div>`;
  const action = (key, label) => `<button type="button" class="btn-secondary btn-sm" data-key="${esc(key)}">${esc(label)}</button>`;
  const table = (cols, rows, none) => rows.length ? `<table class="t"><thead><tr>${cols.map((c) => `<th scope="col">${esc(c)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((v, i) => `<td data-label="${esc(cols[i])}"><div>${v}</div></td>`).join('')}</tr>`).join('')}</tbody></table>` : empty(none);
  const auditUrl = (target, q = '', seq = '') => GA_PATH('/admin/audit') + '?' + new URLSearchParams({ target, q, ...(seq ? { seq } : {}) });
  const receipt = (msg, url) => `<div class="notice" role="status">${esc(msg)} <a href="${esc(url)}">View audit log</a></div>`;
  const problem = (msg) => `<div class="notice error" role="alert">${esc(msg)}</div>`;
  let authorized = false, timer, tenantQuery = '', cloudFilter = '', user;
  function toggleMenu(open) { $('#platformNav').classList.toggle('open', open); menu.setAttribute('aria-expanded', String(open)); }
  menu.onclick = () => { const open = menu.getAttribute('aria-expanded') !== 'true'; toggleMenu(open); if (open) $('.side .active')?.focus(); };
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && menu.getAttribute('aria-expanded') === 'true') { toggleMenu(false); menu.focus(); } });
  function retry(el, message, cb) { el.innerHTML = problem(message) + action('retry', 'Retry'); $('button', el).onclick = cb; }
  async function route(note = '', key = '') {
    if (!authorized) return;
    clearTimeout(timer); toggleMenu(false); if (dialog.open) dialog.close();
    const name = GA_REL(location.pathname).replace(/^\/admin\/?/, '').split('/')[0] || 'overview';
    const view = Object.hasOwn(titles, name) ? name : 'overview';
    $('#viewTitle').textContent = titles[view];
    $$('.nav-item[data-view]').forEach((a) => { const active = a.dataset.view === view; a.classList.toggle('active', active); if (active) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    const el = document.createElement('section'); root.replaceChildren(el); el.innerHTML = '<div class="loading">Loading…</div>';
    try { await views[view](el); } catch (err) { retry(el, `Could not load ${titles[view]}: ${err.message}`, () => route(note, key)); }
    if (!el.isConnected) return;
    if (note) el.insertAdjacentHTML('afterbegin', note);
    if (key) ($$('[data-key]', el).find((b) => b.dataset.key === key) || $('#viewTitle')).focus();
  }
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href]');
    if (!authorized || !a || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || !GA_REL(a.getAttribute('href')).startsWith('/admin')) return;
    e.preventDefault(); history.pushState(null, '', GA_PATH(a.getAttribute('href'))); route(); $('#viewTitle').focus();
  });
  addEventListener('popstate', () => route());
  // Native dialog contains focus; dismissing or completing returns to the same control.
  dialog.addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    const controls = $$('input:enabled, select:enabled, textarea:enabled, button:enabled', dialog);
    const first = controls[0], last = controls[controls.length - 1];
    if (first && document.activeElement === (e.shiftKey ? first : last)) {
      e.preventDefault(); (e.shiftKey ? last : first).focus();
    }
  });
  function form(b, title, body, label, submit) {
    $('#reviewTitle').textContent = title; $('#reviewBody').innerHTML = body; $('#confirm').textContent = label;
    const buttons = [$('#cancel'), $('#confirm')]; buttons.forEach((n) => { n.disabled = false; });
    $('#cancel').onclick = () => dialog.close(); dialog.oncancel = (e) => { if ($('#confirm').disabled) e.preventDefault(); };
    dialog.onclose = () => { if (b.isConnected) b.focus(); };
    $('#reviewForm').onsubmit = (e) => { e.preventDefault(); submit(); };
    if (!dialog.open) dialog.showModal(); $('#cancel').focus();
  }
  function review(b, title, pairs, impact, label, write, extra = '') {
    const el = b.closest('section');
    form(b, title, fields(pairs) + `<p>${esc(impact)}</p>` + extra, label, async () => {
      if ($('#confirm').disabled) return;
      $('#confirm').disabled = $('#cancel').disabled = true;
      let note;
      try { note = await write(); } catch (err) { note = problem(`Change not confirmed: ${err.message}. Check the refreshed state before retrying.`); }
      if (!el.isConnected) return;
      dialog.close(); await route(note, b.dataset.key);
    });
  }
  function membership() {
    const own = user.orgId ? `${user.organization || 'Organization'} (${user.orgId})` : '';
    $('#membership').textContent = own ? `Your workspace: ${own}${user.suspended ? ' · suspended' : ''}` : 'No client workspace assigned';
    const a = $('#toPortal'); a.hidden = !own || !!user.suspended; a.textContent = 'Open ' + own; a.href = GA_PATH('/app');
  }
  views.overview = async (el) => {
    const d = await get('overview'), s = d.runners;
    el.innerHTML = head('Platform totals across client workspaces. Inventory counts reflect stored records.') + `<div class="grid g4">${[['Tenants', d.tenants], ['Users', d.users], ['Inventory records', d.resources], ['Deployments', d.deployments], ['Golden modules', d.modules], ['Policies', d.policies], ['Audit entries', d.auditEntries]].map(([k,v]) => stat(k,v)).join('')}</div><div class="card"><h3>Runner queue</h3>${fields([['Pending approval', s.pendingApproval], ['Queued / running', `${s.queued} / ${s.running}`], ['Succeeded / failed', `${s.succeeded} / ${s.failed}`], ['Configured mode', s.mode], ['Execution mode', s.executionMode], ['Worker health', s.workerHealth]])}<a href="${GA_PATH('/admin/runners')}">Inspect runner observations</a></div>`;
  };
  views.tenants = async (el) => {
    const { tenants } = await get('tenants');
    el.innerHTML = head('Find the organization by name or immutable ID before changing tenant access.') + `<label class="field">Find tenant<input class="input" type="search" value="${esc(tenantQuery)}" placeholder="Organization name or ID"></label><div class="card records"></div>`;
    const input = $('input', el), records = $('.records', el);
    function draw() {
      tenantQuery = input.value; const q = tenantQuery.trim().toLowerCase();
      records.innerHTML = tenants.filter((o) => [o.id,o.name].some((v) => v.toLowerCase().includes(q))).map((o) => `<article class="record"><div><strong>${esc(o.name)}</strong>${id(o.id)}<div class="meta">${esc(o.users)} members · ${esc(o.resources)} inventory records · ${esc(o.deployments)} deployments</div><div class="muted">${esc([o.mode,...(o.clouds || []),...(o.frameworks || [])].filter(Boolean).join(' · '))}</div></div><div class="row">${statusPill(o.suspended ? 'suspended' : 'active')} ${action(o.id, o.suspended ? 'Reactivate' : 'Suspend')} <a href="${esc(auditUrl(o.id))}">Audit</a></div></article>`).join('') || empty(tenants.length ? 'No matching tenants. Try the exact ID or a different name.' : 'No tenants registered.');
    }
    input.oninput = draw; draw();
    records.onclick = (e) => {
      const b = e.target.closest('[data-key]'); if (!b) return;
      const o = tenants.find((t) => t.id === b.dataset.key), suspend = !o.suspended, verb = suspend ? 'Suspend' : 'Reactivate';
      review(b, `${verb} ${o.name}?`, [['Scope','Selected tenant only'],['Organization',o.name],['Tenant ID',o.id],['Members',o.users],['Current',suspend ? 'Active' : 'Suspended'],['Proposed',suspend ? 'Suspended' : 'Active']], suspend ? 'Members lose access to protected tenant operations. Accounts and data remain. Platform administration stays available.' : 'Members regain tenant operations allowed by their existing roles. Their permissions do not change.', `${verb} ${o.id}`, async () => {
        const r = await save(`tenants/${enc(o.id)}`, { suspended: suspend, reason: $('#reason').value.trim() }, 'PATCH');
        if (user.orgId === r.id) { user.suspended = r.suspended; membership(); }
        return receipt(`${r.name} (${r.id}) ${r.suspended ? 'suspended' : 'reactivated'}. Audit event #${r.auditSeq}.`, auditUrl(r.id,'admin.tenant.updated',r.auditSeq));
      }, '<label class="field">Reason or ticket (optional, recorded in audit)<input class="input" id="reason" maxlength="500"></label>');
    };
  };
  const policyState = (p) => `${p.enabled ? 'Enabled' : 'Disabled'} · ${p.severity}`;
  views.policies = async (el) => {
    const { policies } = await get('policies');
    el.innerHTML = head('These overrides affect subsequent applicable checks across all tenants. They do not rewrite prior results.') + `<div class="card records">${policies.map((p) => `<article class="record"><div><strong>${esc(p.title)}</strong>${id(p.id)}<div class="meta">${esc(p.appliesTo.join(', '))} · ${esc(p.frameworks.join(', '))}</div><div class="muted">${esc(p.remediation)}</div></div><div>${esc(policyState(p))} ${action(p.id,'Edit policy')}</div></article>`).join('') || empty('No policies returned.')}</div>`;
    el.onclick = (e) => {
      const b = e.target.closest('[data-key]'); if (!b) return;
      const p = policies.find((v) => v.id === b.dataset.key);
      form(b,'Edit policy', fields([['Global policy',p.id],['Current',policyState(p)]]) + `<label class="field">Severity<select class="input" id="severity">${['critical','high','medium','low'].map((v) => `<option ${p.severity === v ? 'selected' : ''}>${v}</option>`).join('')}</select></label><label><input type="checkbox" id="enabled" ${p.enabled ? 'checked' : ''}> Enabled</label>`, 'Review change', () => {
        const proposed = { enabled: $('#enabled').checked, severity: $('#severity').value };
        review(b,'Review policy change',[['Scope','Global · all tenants'],['Policy ID',p.id],['Version',p.version ?? 'Not supplied'],['Current',policyState(p)],['Proposed',policyState(proposed)]],'Applies to subsequent evaluations of this policy, including pending work.', 'Confirm policy change', async () => {
          const r = await save(`policies/${enc(p.id)}`,proposed,'PATCH'); return receipt(`${r.id}: ${policyState(r)}.`,auditUrl(p.id,'admin.policy.updated'));
        });
      });
    };
  };
  const gate = (v) => v.securityTests ? `${v.securityTests.passed}/${v.securityTests.total} applicable catalog-default checks passed` : 'No check result recorded';
  views.modules = async (el) => {
    const { modules } = await get('modules');
    el.innerHTML = head('Version changes affect the shared module catalog. Checks evaluate catalog defaults against applicable policies, not a versioned artifact or provider deployment.') + `<label class="field">Cloud<select class="input"><option value="">All clouds</option>${[...new Set(modules.map((m) => m.cloud))].map((c) => `<option ${c === cloudFilter ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label><div class="card records"></div>`;
    const select = $('select', el), records = $('.records', el);
    function draw() {
      cloudFilter = select.value;
      records.innerHTML = modules.filter((m) => !cloudFilter || m.cloud === cloudFilter).map((m) => `<article class="record"><div><strong>${esc(m.id)}</strong><div>${esc(m.description)}</div><div class="muted">${esc(m.cloud)} · ${esc(m.status)} · ${esc(m.resources)} · latest ${esc(m.latestVersion)}</div>${m.versions.map((v) => `<div class="version" data-version="${esc(v.version)}">${esc(v.version)} ${statusPill(v.status)} <span class="meta">${esc(gate(v))}</span> ${v.publishedBy && ['published','draft'].includes(v.status) ? action(m.id+'@'+v.version,v.status === 'draft' ? 'Publish' : 'Deprecate') : ''}</div>`).join('')}</div>${action(m.id,'Add version')}</article>`).join('') || empty('No modules for this selection.');
    }
    select.onchange = draw; draw();
    records.onclick = (e) => {
      const b = e.target.closest('[data-key]'); if (!b) return;
      const [mid,ver] = b.dataset.key.split('@'), m = modules.find((x) => x.id === mid), endpoint = `modules/${enc(mid)}/versions`;
      const scope = [['Scope','Global · shared catalog'],['Module ID',mid],['Current latest',m.latestVersion]];
      if (ver) {
        const v = m.versions.find((x) => x.version === ver), publish = v.status === 'draft', cmd = publish ? 'publish' : 'deprecate';
        review(b,`Review ${cmd}`, [...scope,['Version',ver],['Current',v.status],['Proposed',publish ? 'published' : 'deprecated'],['Release notes',v.notes || 'None'],['Recorded check',gate(v)]], publish ? 'The server rechecks catalog defaults under current policies before publishing. This can change the latest version; it does not deploy resources.' : 'Marks this version deprecated in the catalog. Existing resources are unchanged.', `Confirm ${cmd}`, async () => {
          const r = await save(`${endpoint}/${enc(ver)}/${cmd}`,{}); return receipt(`${mid}@${r.version}: ${r.status}. Recorded result: ${gate(r)}.`,auditUrl(mid+'@'+ver));
        }); return;
      }
      const parts = m.latestVersion.split('.').map(Number); parts[2]++;
      form(b,'Add module version',fields(scope) + `<label class="field">Version<input class="input" id="version" required pattern="[0-9]+[.][0-9]+[.][0-9]+" value="${esc(parts.join('.'))}"></label><label class="field">Release notes<textarea class="input" id="notes"></textarea></label><label><input type="checkbox" id="publish"> Publish if applicable checks pass (otherwise draft)</label>`, 'Review version', () => {
        const body = { version: $('#version').value.trim(), notes: $('#notes').value, publish: $('#publish').checked };
        review(b,'Review new version',[...scope,['Version',body.version],['Current',m.versions.find((v) => v.version === body.version)?.status || 'Not in catalog'],['Proposed',body.publish ? 'Publish if checks pass; otherwise draft' : 'Draft'],['Release notes',body.notes || 'None'],['New check','Not run yet']], 'Saving evaluates the catalog defaults. A draft does not promote the shared latest version.', 'Confirm version', async () => {
          const r = await save(endpoint,body); return receipt(`${mid}@${r.version}: ${r.status}. ${gate(r)}.`,auditUrl(mid,r.version));
        });
      });
    };
  };
  views.ai = async (el) => {
    const [g,r] = await Promise.all([get('ai/guardrails'),get('ai/rag')]);
    el.innerHTML = head('Platform settings for the infrastructure architect and its shared knowledge index.') + `<div class="grid g2"><article class="card"><h3>Guardrails</h3>${fields([['Out-of-scope refusal',g.outOfScopeRefusal],['Catalog modules only',g.neverGenerateRawHcl],['Secret detection',g.secretDetection],['Upload limit',g.maxUploadKb+' KB'],['Prompt',g.systemPrompt],['Blocked topics',g.blockedTopics.join('\n') || 'None']])}${action('topics','Edit blocked topics')}</article><article class="card"><h3>Knowledge index</h3>${fields([['Documents',r.documents],['Engine',r.engine],['Last indexed',r.lastIndexedAt ? ts(r.lastIndexedAt) : 'Not recorded'],['Indexed by',r.indexedBy || 'Not recorded']])}${action('reindex','Re-index')}<form id="searchIndex"><label class="field">Test retrieval<input class="input" type="search" required></label><button class="btn-secondary">Search index</button></form><div id="results" role="status"></div></article></div>`;
    const edit = $('[data-key="topics"]',el), index = $('[data-key="reindex"]',el);
    edit.onclick = () => form(edit,'Edit blocked topics',`<label class="field">Blocked topics (one per line, up to 50)<textarea class="input" id="topics">${esc(g.blockedTopics.join('\n'))}</textarea></label>`, 'Review topics', () => {
      const topics = $('#topics').value.split('\n').map((s) => s.trim()).filter(Boolean); if (topics.length > 50) { const t = $('#topics'); t.setCustomValidity('Enter at most 50 topics.'); t.reportValidity(); t.oninput = () => t.setCustomValidity(''); return; }
      review(edit,'Review guardrails',[['Scope','Global · architect'],['Current',g.blockedTopics.join('\n') || 'None'],['Proposed',topics.join('\n') || 'None']], 'Replaces the shared blocked-topic list.', 'Confirm topics', async () => { const x = await save('ai/guardrails',{blockedTopics: topics},'PATCH'); return receipt(`Guardrails saved: ${x.blockedTopics.length} blocked topics.`,auditUrl('','admin.guardrails.updated')); });
    });
    index.onclick = () => review(index,'Review index refresh',[['Scope','Global · knowledge index'],['Last indexed',r.lastIndexedAt ? ts(r.lastIndexedAt) : 'Not recorded'],['Proposed','Rebuild keyword index']], 'Re-indexes the shared catalog documents.', 'Confirm re-index', async () => { const x = await save('ai/rag/reindex',{}); return receipt(`Indexed ${x.documents} documents and ${x.terms} terms.`,auditUrl('','admin.rag.reindex')); });
    const search = $('#searchIndex',el), results = $('#results',el); search.onsubmit = async (e) => { e.preventDefault(); $('button',search).disabled = true; results.textContent = 'Searching…'; try { const x = await get('ai/rag/search?q='+enc($('input',search).value)); results.innerHTML = x.results.map((v) => `<div class="version"><strong>${esc(v.title)}</strong><div class="meta">Score ${esc(v.score)} · ${esc(v.text.slice(0,160))}</div></div>`).join('') || empty('No matching documents.'); } catch (err) { results.innerHTML = problem(err.message+' · Search again to retry.'); } finally { $('button',search).disabled = false; } };
  };
  const age = (sec) => sec == null ? 'Unknown' : sec < 60 ? `${sec}s` : sec < 3600 ? `${Math.floor(sec/60)}m` : `${Math.floor(sec/3600)}h`;
  views.runners = async (el) => {
    el.innerHTML = head('Configured mode and recorded execution are separate. A simulated run does not establish provider execution or worker health.') + `<div class="row">${action('refresh','Refresh now')}<span class="meta">Polls every 3 seconds</span></div><div id="pollState" role="status"></div><div id="queue"></div>`;
    const state = $('#pollState',el), queue = $('#queue',el), refresh = $('button',el); let last;
    async function poll() {
      if (refresh.disabled || !el.isConnected) return; clearTimeout(timer); refresh.disabled = true;
      try {
        const d = await get('runners'); if (!el.isConnected) return;
        const s = d.stats; last = ts(new Date().toISOString());
        state.textContent = `Last successful refresh: ${last}. Server observation: ${ts(s.observedAt)}.`;
        const job = (j) => [esc(j.title || 'Untitled')+id(j.id), esc(j.orgId || 'Unknown'), statusPill(j.status), esc(j.executionMode || 'Unknown')];
        if (!queue.firstElementChild) queue.innerHTML = '<div class="card"></div><div class="card table-wrap" role="region" aria-label="All active jobs" tabindex="0"></div><div class="card table-wrap" role="region" aria-label="Recent run records" tabindex="0"></div>';
        const [observation, active, recent] = queue.children;
        observation.innerHTML = `<h3>Queue observation</h3>${fields([['Configured mode',s.mode],['Execution mode',s.executionMode],['Worker health',s.workerHealth || 'Unknown'],['Queue',s.running || s.queued ? `${s.queued} queued · ${s.running} running` : 'Idle · no queued or running jobs'],['Pending approval',s.pendingApproval],['Succeeded / failed',`${s.succeeded} / ${s.failed}`]])}`;
        active.innerHTML = `<h3>All active jobs</h3><p class="meta">States at least 15 minutes old are marked for review. Age alone does not establish a stalled worker.</p>${table(['Job','Tenant ID','Status','Execution','State age','Last progress'],d.active.map((j) => [...job(j),esc(age(j.stateAgeSeconds))+(j.stateAgeSeconds >= 900 ? ' · stale state' : ''),esc(ts(j.lastProgressAt))]),'No queued or running jobs at this observation.')}`;
        recent.innerHTML = `<h3>Recent records (latest 20)</h3>${table(['Job','Tenant ID','Status','Execution','Runner','Started','Finished'],d.recent.map((j) => [...job(j),esc(j.runner || 'Not recorded'),esc(ts(j.startedAt)),esc(ts(j.finishedAt))]),'No recent run records.')}`;
      } catch (err) { if (el.isConnected) state.innerHTML = problem(`Polling failed: ${err.message}. ${last ? 'Displayed observations are stale. Last successful refresh: '+last : 'No successful refresh. Queue state unknown.'} Use Refresh now or wait for the next poll.`); }
      finally { refresh.disabled = false; if (el.isConnected) timer = setTimeout(poll,3000); }
    }
    refresh.onclick = poll; await poll();
  };
  function auditDetail(e) {
    const d = e.details || {}, before = d.before || {}, after = d.after || {};
    if (e.action === 'admin.tenant.updated') {
      const known = typeof before.suspended === 'boolean' && typeof after.suspended === 'boolean';
      const transition = known ? before.suspended === after.suspended ? 'No state change' : after.suspended ? 'Suspended' : 'Reactivated' : 'Transition not recorded';
      const state = (x) => x ? 'Suspended' : 'Active';
      return `<strong>${transition}</strong><details><summary>Event details</summary>${fields([['Affected tenant ID',e.targetTenantId || e.target],['Before',typeof before.suspended === 'boolean' ? state(before.suspended) : 'Not recorded'],['After',typeof after.suspended === 'boolean' ? state(after.suspended) : 'Not recorded'],['Reason',typeof d.reason === 'string' && d.reason || 'Not recorded']])}</details>`;
    }
    if (e.action === 'admin.policy.updated' && d.before && d.after) return `${esc(policyState(before))} → ${esc(policyState(after))}`;
    if (e.action === 'admin.module.version') return `${esc(d.version)} ${esc(d.status)}`;
    return '—';
  }
  views.audit = async (el) => {
    const params = new URLSearchParams(location.search), limit = 50;
    const offset = Math.max(0,parseInt(params.get('offset'),10) || 0), q = params.get('q') || '', target = params.get('target') || '', seq = params.get('seq');
    el.innerHTML = head('Search recorded fields across the full log, newest first. Target matches an immutable ID exactly. Text matches stored fields, not derived transition labels.') + `<form class="row toolbar"><label class="field">Exact target ID<input class="input" name="target" value="${esc(target)}"></label><label class="field">Recorded text<input class="input" name="q" value="${esc(q)}" placeholder="Actor, action, reason or ticket"></label><button class="btn-primary">Search audit</button></form><div id="events">Loading audit entries…</div>`;
    const formEl = $('form',el), events = $('#events',el);
    formEl.onsubmit = (e) => { e.preventDefault(); history.pushState(null,'',auditUrl(formEl.elements.target.value.trim(),formEl.elements.q.value.trim())); route(); };
    try {
      const d = await get('audit-logs?' + new URLSearchParams({q,target,offset,limit}));
      const pg = (off,label) => `<a href="${esc(auditUrl(target,q,seq)+'&offset='+off)}">${label}</a>`;
      events.innerHTML = `<p class="meta">Full-log chain: ${d.chain.valid ? 'valid' : 'broken at #'+esc(d.chain.brokenAt)} · ${esc(d.chain.entries)} entries.</p>${seq ? `<p>Receipt event: #${esc(seq)}</p>` : ''}<div class="card table-wrap" role="region" aria-label="Audit events" tabindex="0">${table(['Event','Time','Actor / scope','Action','Target','Recorded change','Hash prefix'],d.entries.map((e) => [e.seq === Number(seq) ? `<mark>#${esc(e.seq)}</mark>` : '#'+esc(e.seq),esc(ts(e.ts)),esc(e.actor || 'Unknown')+id(e.actorScope === 'platform' ? 'Platform' : `Tenant: ${e.orgId}`),esc(e.action),id(e.targetTenantId || e.target || '—'),auditDetail(e),esc((e.hash || '').slice(0,10))]),'No matching events on this page. Change the search or go to a previous page.')}</div><div class="row">${offset ? pg(Math.max(0,offset-limit),'Previous page') : ''}<span>${d.entries.length ? `${offset+1}–${offset+d.entries.length} of ` : ''}${esc(d.total)} matches · ${limit} per page</span>${offset+limit < d.total ? pg(offset+limit,'Next page') : ''}</div>`;
    } catch (err) { retry(events,`Audit lookup failed: ${err.message}`,() => route()); }
  };
  async function boot() {
    const me = await GA.session();
    if (!me) { retry(root,'Session unavailable. Retry to check platform access.',boot); return; }
    if (me.scope !== 'full' || !me.permissions?.includes('admin') || me.user.role !== 'super_admin') { location.replace(GA_PATH('/app')); return; }
    user = me.user; authorized = true; $('#userName').textContent = user.email; membership();
    $('#scope').hidden = $('#platformNav').hidden = menu.hidden = false; route();
  }
  $('#logoutBtn').onclick = GA.logout; boot();
})();
