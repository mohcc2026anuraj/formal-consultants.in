/* FCC Exam Centre – teacher side: results & marking, exam codes, students */
(function () {
  const { sb, ready, esc, $, toast, fmtDate, errText, notReady, DIS } = window.FCC;
  const app = $('app');
  $('dis').textContent = DIS;
  if (!ready) { notReady(app); return; }

  const PREFIX = { telc: 'TC', a1: 'A1', hoeren: 'HT', sprechen: 'SP' };
  const ALPH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let me = null, exams = [], students = [], tab = 'results';

  async function boot() {
    const { data } = await sb.auth.getSession();
    if (!data.session) { app.innerHTML = '<section class="panel"><h1>Teacher login</h1><p>Please <a href="index.html">log in</a> first with your teacher account, then come back to this page.</p></section>'; return; }
    const { data: p } = await sb.from('profiles').select('*').eq('id', data.session.user.id).maybeSingle();
    if (!p || p.role !== 'teacher') { app.innerHTML = '<section class="panel"><h1>No access</h1><p>This page is only for FCC Academy teachers.</p><p><a class="btn ghost" href="index.html">Go to my exams</a></p></section>'; return; }
    me = p;
    $('who').innerHTML = `<span class="small">${esc(p.name || p.email)}</span> <a class="btn sm ghost" href="index.html">Student view</a> <button class="btn sm ghost" id="out">Log out</button>`;
    $('out').onclick = async () => { await sb.auth.signOut(); location.href = 'index.html'; };
    const ex = await sb.from('exams').select('*').order('sort');
    exams = ex.data || [];
    await loadStudents();
    show(tab);
  }
  async function loadStudents() {
    const { data } = await sb.from('profiles').select('*').order('name');
    students = data || [];
  }
  const examTitle = (id) => (exams.find((e) => e.id === id) || {}).title || id;
  const studentName = (id) => { const s = students.find((x) => x.id === id); return s ? (s.name || s.email) : ''; };

  function show(t) {
    tab = t;
    app.innerHTML = `<nav class="tabs" aria-label="Sections">${[['results', 'Results & marking'], ['codes', 'Exam codes'], ['students', 'Students']].map(([k, l]) => `<button data-t="${k}" aria-current="${k === t}">${l}</button>`).join('')}</nav><div id="pane"><p class="muted">Loading…</p></div>`;
    app.querySelectorAll('[data-t]').forEach((b) => { b.onclick = () => show(b.dataset.t); });
    ({ results: viewResults, codes: viewCodes, students: viewStudents })[t]();
  }
  const num = (v) => (v == null || v === '' ? '' : +v);
  const total = (a) => ['hoeren', 'lesen', 'schreiben1', 'schreiben2', 'sprechen'].reduce((s, k) => s + (+a[k] || 0), 0);

  /* ---------------- results ---------------- */
  async function viewResults() {
    const pane = $('pane');
    const { data, error } = await sb.from('attempts').select('id,code,exam_id,user_id,status,started_at,submitted_at,auto_submitted,hoeren,lesen,schreiben1,schreiben2,sprechen,max_points,violations,evidence').order('started_at', { ascending: false }).limit(500);
    if (error) { pane.innerHTML = `<p class="err">${esc(errText(error))}</p>`; return; }
    pane.innerHTML = `<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:end"><div><label for="fs">Status</label><select id="fs"><option value="">All</option><option value="submitted">To mark</option><option value="marked">Marked</option><option value="in_progress">In progress</option></select></div>
      <div style="flex:1;min-width:200px"><label for="fq">Search name, exam or code</label><input id="fq"></div><button class="btn ghost" id="csv">Download CSV</button><button class="btn ghost" id="clr" title="Frees storage space. Scores, answers and warnings are kept.">Clear old recordings…</button></div>
      <div style="overflow:auto;margin-top:10px"><table><thead><tr><th>Student</th><th>Exam</th><th>Code</th><th>Submitted</th><th>Hören</th><th>Lesen</th><th>S1</th><th>S2</th><th>Sprechen</th><th>Total</th><th>Warnings</th><th>Status</th><th></th></tr></thead><tbody id="rb"></tbody></table></div>`;
    const draw = () => {
      const st = $('fs').value, q = $('fq').value.trim().toLowerCase();
      const rows = data.filter((a) => (!st || a.status === st) && (!q || (studentName(a.user_id) + ' ' + examTitle(a.exam_id) + ' ' + a.code).toLowerCase().includes(q)));
      $('rb').innerHTML = rows.map((a) => `<tr><td>${esc(studentName(a.user_id))}</td><td>${esc(examTitle(a.exam_id))}</td><td>${esc(a.code)}</td><td>${esc(fmtDate(a.submitted_at))}${a.auto_submitted ? ' <span class="badge b-blocked">auto</span>' : ''}</td>
        <td>${num(a.hoeren)}</td><td>${num(a.lesen)}</td><td>${num(a.schreiben1)}</td><td>${num(a.schreiben2)}</td><td>${num(a.sprechen)}</td><td><b>${total(a)}</b>${a.max_points ? ' / ' + (+a.max_points) : ''}</td>
        <td>${a.violations ? `<span class="badge b-blocked">${a.violations}</span>` : '0'}</td><td><span class="badge b-${a.status}">${a.status.replace('_', ' ')}</span></td><td><button class="btn sm" data-id="${a.id}">Open</button></td></tr>`).join('') || '<tr><td colspan="13" class="muted">No attempts.</td></tr>';
      $('rb').querySelectorAll('[data-id]').forEach((b) => { b.onclick = () => openAttempt(b.dataset.id); });
    };
    $('fs').onchange = draw; $('fq').oninput = draw; draw();
    $('clr').onclick = async () => {
      const d = prompt('Delete the video, audio and photos of exams submitted more than how many days ago?\nScores, answers and warnings are kept.', '30');
      if (d === null) return; const days = Math.max(0, parseInt(d, 10) || 0);
      const cut = Date.now() - days * 86400000;
      const old = data.filter((a) => a.status !== 'in_progress' && a.submitted_at && new Date(a.submitted_at).getTime() < cut && (a.evidence || []).length);
      if (!old.length) { toast('Nothing to clear.'); return; }
      if (!confirm(`Delete the recordings of ${old.length} exam(s)? This cannot be undone.`)) return;
      let n = 0;
      for (const a of old) {
        const paths = a.evidence.map((e) => e.path);
        for (let i = 0; i < paths.length; i += 100) await sb.storage.from('evidence').remove(paths.slice(i, i + 100));
        const { error } = await sb.from('attempts').update({ evidence: [] }).eq('id', a.id); if (!error) n++;
      }
      toast(`Recordings cleared for ${n} exam(s).`); viewResults();
    };
    $('csv').onclick = () => csv('fcc-results.csv', [['Student', 'Email', 'Exam', 'Code', 'Status', 'Submitted', 'Hoeren', 'Lesen', 'Schreiben1', 'Schreiben2', 'Sprechen', 'Total', 'Max', 'Warnings']].concat(
      data.map((a) => { const s = students.find((x) => x.id === a.user_id) || {}; return [s.name, s.email, examTitle(a.exam_id), a.code, a.status, a.submitted_at || '', num(a.hoeren), num(a.lesen), num(a.schreiben1), num(a.schreiben2), num(a.sprechen), total(a), num(a.max_points), a.violations]; })));
  }

  async function openAttempt(id) {
    const { data: a, error } = await sb.from('attempts').select('*').eq('id', id).single();
    if (error) { toast(errText(error)); return; }
    const s = students.find((x) => x.id === a.user_id) || {};
    const ev = a.evidence || [];
    const m = document.createElement('div'); m.className = 'modal';
    m.innerHTML = `<div class="box" style="max-width:980px" role="dialog" aria-modal="true" aria-labelledby="att"><div style="display:flex;justify-content:space-between;gap:10px"><h2 id="att" style="margin-top:0">${esc(s.name || s.email)} – ${esc(examTitle(a.exam_id))}</h2><button class="btn sm ghost" id="cl">Close</button></div>
      <p class="small muted">Code ${esc(a.code)} · started ${esc(fmtDate(a.started_at))} · submitted ${esc(fmtDate(a.submitted_at)) || '–'}${a.auto_submitted ? ' · <b class="err">auto-submitted</b>' : ''} · ${esc(s.email || '')}</p>
      <form id="mk" class="panel"><div style="display:grid;grid-template-columns:repeat(5,1fr);gap:8px">
        ${[['hoeren', 'Hören'], ['lesen', 'Lesen'], ['schreiben1', 'Schreiben 1'], ['schreiben2', 'Schreiben 2'], ['sprechen', 'Sprechen']].map(([k, l]) => `<div><label for="k_${k}">${l}</label><input id="k_${k}" type="number" step="0.5" min="0" value="${num(a[k])}"></div>`).join('')}</div>
        <label for="k_c">Comment for the student</label><textarea id="k_c" rows="2">${esc(a.teacher_comment)}</textarea>
        <p style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px"><button class="btn green" type="submit">Save & publish result</button><button class="btn ghost" type="button" id="sv">Save without publishing</button><span class="muted small" style="align-self:center">Total now: <b id="tot">${total(a)}</b>${a.max_points ? ' (written part max ' + (+a.max_points) + ')' : ''}</span></p></form>
      ${a.message ? `<h3>Writing / summary</h3><pre style="white-space:pre-wrap;background:#f7f7f2;border:1px solid var(--line);border-radius:10px;padding:12px;font:15px/1.5 Georgia,serif">${esc(a.message)}</pre>` : ''}
      ${a.form ? `<p class="small"><b>Form:</b> ${esc(a.form)}</p>` : ''}
      ${a.answers ? `<details><summary>Answers given</summary><pre style="white-space:pre-wrap" class="small">${esc(a.answers)}</pre></details>` : ''}
      <h3>Warnings (${a.violations})</h3>${(a.violation_log || []).length ? `<ul class="small">${a.violation_log.map((v) => `<li>${esc(fmtDate(v.t))} – ${esc(v.reason)}</li>`).join('')}</ul>` : '<p class="small muted">None.</p>'}
      <h3>Video recordings (${ev.filter((e) => e.kind === 'video').length}), audio (${ev.filter((e) => e.kind === 'audio').length}) and photos (${ev.filter((e) => e.kind === 'photo').length})</h3><div id="evd" class="small muted">Loading…</div>
      <p style="margin-top:18px;display:flex;gap:8px;flex-wrap:wrap"><button class="btn red sm" id="del">Delete this attempt</button></p></div>`;
    document.body.appendChild(m);
    $('cl').onclick = () => m.remove();
    const keys = ['hoeren', 'lesen', 'schreiben1', 'schreiben2', 'sprechen'];
    m.querySelectorAll('#mk input').forEach((i) => { i.oninput = () => { $('tot').textContent = keys.reduce((t, k) => t + (+$('k_' + k).value || 0), 0); }; });
    const save = async (publish) => {
      const upd = { teacher_comment: $('k_c').value.trim() };
      keys.forEach((k) => { const v = $('k_' + k).value; upd[k] = v === '' ? null : +v; });
      if (publish) { upd.status = 'marked'; upd.marked_at = new Date().toISOString(); }
      const { error } = await sb.from('attempts').update(upd).eq('id', a.id);
      if (error) { toast(errText(error)); return; }
      toast(publish ? 'Result published to the student.' : 'Saved.'); m.remove(); viewResults();
    };
    $('mk').onsubmit = (e) => { e.preventDefault(); save(true); };
    $('sv').onclick = () => save(false);
    $('del').onclick = async () => {
      if (!confirm('Delete this attempt with its photos and audio? This cannot be undone.')) return;
      const paths = ev.map((e) => e.path); if (paths.length) await sb.storage.from('evidence').remove(paths);
      const { error } = await sb.from('attempts').delete().eq('id', a.id);
      if (error) { toast(errText(error)); return; }
      toast('Attempt deleted.'); m.remove(); viewResults();
    };
    if (!ev.length) { $('evd').textContent = 'No recordings were saved (or they were cleared to free space).'; return; }
    const { data: urls } = await sb.storage.from('evidence').createSignedUrls(ev.map((e) => e.path), 3600);
    const u = {}; (urls || []).forEach((x) => { if (x.signedUrl) u[x.path] = x.signedUrl; });
    $('evd').className = '';
    $('evd').innerHTML = ev.filter((e) => e.kind === 'video').map((e, i) => `<div class="small" style="margin:6px 0"><b>Part ${i + 1}</b> · ${esc(fmtDate(e.t))} (each part is up to 5 minutes)<br><video controls preload="metadata" playsinline style="width:100%;max-width:480px;background:#000;border-radius:8px" src="${esc(u[e.path] || '')}"></video></div>`).join('') + ev.filter((e) => e.kind === 'audio').map((e) => `<div class="small">${esc(fmtDate(e.t))}<br><audio controls preload="none" src="${esc(u[e.path] || '')}"></audio></div>`).join('') +
      `<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:8px">${ev.filter((e) => e.kind === 'photo').map((e) => `<a href="${esc(u[e.path] || '#')}" target="_blank" rel="noopener"><img src="${esc(u[e.path] || '')}" alt="Camera photo ${esc(fmtDate(e.t))}" title="${esc(fmtDate(e.t))}" loading="lazy" style="width:150px;border-radius:8px"></a>`).join('')}</div>`;
  }

  /* ---------------- codes ---------------- */
  async function viewCodes() {
    const pane = $('pane');
    const { data, error } = await sb.from('exam_codes').select('*').order('created_at', { ascending: false }).limit(2000);
    if (error) { pane.innerHTML = `<p class="err">${esc(errText(error))}</p>`; return; }
    const stOpts = students.filter((s) => s.role === 'student' && s.active).map((s) => `<option value="${s.id}">${esc(s.name || s.email)} – ${esc(s.email)}</option>`).join('');
    pane.innerHTML = `<section class="panel"><h2 style="margin-top:0">Make new codes</h2><form id="gen" style="display:flex;gap:8px;flex-wrap:wrap;align-items:end">
        <div style="flex:2;min-width:220px"><label for="ge">Exam</label><select id="ge">${exams.map((e) => `<option value="${e.id}">${esc(e.title)}</option>`).join('')}</select></div>
        <div style="flex:2;min-width:220px"><label for="gs">Give to student (optional)</label><select id="gs"><option value="">– nobody yet –</option>${stOpts}</select></div>
        <div style="width:110px"><label for="gn">How many</label><input id="gn" type="number" min="1" max="50" value="1"></div><button class="btn">Make codes</button></form>
        <p class="small muted">Students must create their account first (on the student page) before you can give them a code.</p></section>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:end"><div><label for="cf">Status</label><select id="cf"><option value="">All</option><option>free</option><option>assigned</option><option>used</option><option>blocked</option></select></div>
        <div style="flex:1;min-width:200px"><label for="cq">Search</label><input id="cq"></div><button class="btn ghost" id="ccsv">Download CSV</button></div>
      <div style="overflow:auto;margin-top:10px"><table><thead><tr><th>Code</th><th>Exam</th><th>Status</th><th>Student</th><th>Given</th><th>Used</th><th>Actions</th></tr></thead><tbody id="cb"></tbody></table></div>`;
    $('gen').onsubmit = async (e) => {
      e.preventDefault();
      const ex = exams.find((x) => x.id === $('ge').value), who = $('gs').value, n = Math.min(50, Math.max(1, +$('gn').value || 1));
      const rows = [];
      for (let i = 0; i < n; i++) rows.push({ code: newCode(ex.kind), exam_id: ex.id, assigned_to: who || null, status: who ? 'assigned' : 'free', assigned_at: who ? new Date().toISOString() : null });
      const { error } = await sb.from('exam_codes').insert(rows);
      if (error) { toast(errText(error)); return; }
      toast(`${n} code(s) made: ${rows.map((r) => r.code).join(', ')}`, 8000); viewCodes();
    };
    const draw = () => {
      const st = $('cf').value, q = $('cq').value.trim().toLowerCase();
      const rows = data.filter((c) => (!st || c.status === st) && (!q || (c.code + ' ' + examTitle(c.exam_id) + ' ' + studentName(c.assigned_to)).toLowerCase().includes(q)));
      $('cb').innerHTML = rows.map((c) => `<tr><td><b>${esc(c.code)}</b></td><td>${esc(examTitle(c.exam_id))}</td><td><span class="badge b-${c.status}">${c.status}</span></td><td>${esc(studentName(c.assigned_to))}</td><td>${esc(fmtDate(c.assigned_at))}</td><td>${esc(fmtDate(c.used_at))}</td>
        <td style="white-space:nowrap">${c.status === 'free' ? `<button class="btn sm" data-a="give" data-c="${esc(c.code)}">Give</button> ` : ''}${c.status === 'assigned' ? `<button class="btn sm ghost" data-a="take" data-c="${esc(c.code)}">Take back</button> ` : ''}${c.status === 'used' ? `<button class="btn sm ghost" data-a="retake" data-c="${esc(c.code)}">Allow retake</button> ` : ''}${c.status !== 'blocked' ? `<button class="btn sm ghost" data-a="block" data-c="${esc(c.code)}">Block</button>` : `<button class="btn sm ghost" data-a="unblock" data-c="${esc(c.code)}">Unblock</button>`}</td></tr>`).join('') || '<tr><td colspan="7" class="muted">No codes.</td></tr>';
      $('cb').querySelectorAll('[data-a]').forEach((b) => { b.onclick = () => codeAction(b.dataset.a, data.find((c) => c.code === b.dataset.c), stOpts); });
    };
    $('cf').onchange = draw; $('cq').oninput = draw; draw();
    $('ccsv').onclick = () => csv('fcc-exam-codes.csv', [['Code', 'Exam', 'Status', 'Student', 'Email', 'Given', 'Used']].concat(data.map((c) => { const s = students.find((x) => x.id === c.assigned_to) || {}; return [c.code, examTitle(c.exam_id), c.status, s.name || '', s.email || '', c.assigned_at || '', c.used_at || '']; })));
  }
  function newCode(kind) {
    const r = new Uint32Array(5); crypto.getRandomValues(r);
    return (PREFIX[kind] || 'FC') + '-' + Array.from(r, (x) => ALPH[x % ALPH.length]).join('');
  }
  async function codeAction(act, c, stOpts) {
    let upd = null;
    if (act === 'give') {
      const m = document.createElement('div'); m.className = 'modal';
      m.innerHTML = `<div class="box" role="dialog" aria-modal="true"><h2 style="margin-top:0">Give ${esc(c.code)}</h2><p class="small">${esc(examTitle(c.exam_id))}</p><label for="gw">Student</label><select id="gw">${stOpts}</select>
        <p style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px"><button class="btn ghost" id="gx">Cancel</button><button class="btn" id="gok">Give code</button></p></div>`;
      document.body.appendChild(m);
      $('gx').onclick = () => m.remove();
      $('gok').onclick = async () => { m.remove(); await doUpd(c, { assigned_to: $('gw').value, status: 'assigned', assigned_at: new Date().toISOString() }); };
      return;
    }
    if (act === 'take') upd = { assigned_to: null, status: 'free', assigned_at: null };
    if (act === 'retake') { if (!confirm(`Allow ${studentName(c.assigned_to)} to take ${examTitle(c.exam_id)} again with code ${c.code}? The old attempt is kept.`)) return; upd = { status: 'assigned', used_at: null }; }
    if (act === 'block') upd = { status: 'blocked' };
    if (act === 'unblock') upd = { status: c.assigned_to ? (c.used_at ? 'used' : 'assigned') : 'free' };
    await doUpd(c, upd);
  }
  async function doUpd(c, upd) {
    const { error } = await sb.from('exam_codes').update(upd).eq('code', c.code);
    if (error) { toast(errText(error)); return; }
    toast('Saved.'); viewCodes();
  }

  /* ---------------- students ---------------- */
  async function viewStudents() {
    await loadStudents();
    const pane = $('pane');
    pane.innerHTML = `<p class="small muted">Students create their own account on the student page (formalconsultants.in/exam/). Turn off an account to stop that person from starting exams.</p>
      <input id="sq" placeholder="Search name or email" aria-label="Search students" style="max-width:360px">
      <div style="overflow:auto;margin-top:10px"><table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Joined</th><th>Active</th><th></th></tr></thead><tbody id="sb"></tbody></table></div>`;
    const draw = () => {
      const q = $('sq').value.trim().toLowerCase();
      $('sb').innerHTML = students.filter((s) => !q || (s.name + ' ' + s.email).toLowerCase().includes(q)).map((s) => `<tr><td>${esc(s.name)}</td><td>${esc(s.email)}</td><td>${s.role === 'teacher' ? '<span class="badge b-marked">teacher</span>' : 'student'}</td><td>${esc(fmtDate(s.created_at))}</td>
        <td>${s.active ? '<span class="ok">Yes</span>' : '<span class="err">No</span>'}</td><td style="white-space:nowrap"><button class="btn sm ghost" data-r="${s.id}">Rename</button> ${s.id === me.id ? '' : `<button class="btn sm ghost" data-t="${s.id}">${s.active ? 'Turn off' : 'Turn on'}</button>`}</td></tr>`).join('');
      $('sb').querySelectorAll('[data-r]').forEach((b) => { b.onclick = async () => { const s = students.find((x) => x.id === b.dataset.r); const n = prompt('Full name', s.name); if (n == null || !n.trim()) return; const { error } = await sb.from('profiles').update({ name: n.trim() }).eq('id', s.id); if (error) return toast(errText(error)); s.name = n.trim(); draw(); }; });
      $('sb').querySelectorAll('[data-t]').forEach((b) => { b.onclick = async () => { const s = students.find((x) => x.id === b.dataset.t); const { error } = await sb.from('profiles').update({ active: !s.active }).eq('id', s.id); if (error) return toast(errText(error)); s.active = !s.active; draw(); }; });
    };
    $('sq').oninput = draw; draw();
  }

  function csv(name, rows) {
    const body = rows.map((r) => r.map((v) => { const s = String(v == null ? '' : v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }).join(',')).join('\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + body], { type: 'text/csv' })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  boot();
})();
