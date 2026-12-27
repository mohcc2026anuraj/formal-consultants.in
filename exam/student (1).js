/* FCC Exam Centre – student side: login, my exams, secure exam runner */
(function () {
  const { sb, ready, esc, $, toast, fmtDate, errText, notReady, DIS, config } = window.FCC;
  const app = $('app');
  $('dis').textContent = DIS;
  if (!ready) { notReady(app); return; }

  const MAX_VIOLATIONS = 3;
  const AUDIO_SEGMENT_MS = 5 * 60000;
  // 'video' = camera video + voice for the whole exam (default) | 'sprechen' = voice only in Sprechen | 'all' = voice only | 'off'
  const audioMode = config.recordAudio || 'video';
  const PHOTO_EVERY_MS = audioMode === 'video' ? 120000 : 30000;

  const PAGE_KEYS = {
    'telcmock.html': ['a1telc-history', 'a1telc-standalone'],
    'a1mock.html': ['a1mock-history', 'a1mock-standalone'],
    'hoerenmock.html': ['a1hoeren-history', 'a1hoeren-standalone'],
    'sprechen.html': ['fcc-sprechen-history', 'fcc-sprechen-v2']
  };
  let user = null, profile = null, recovering = false;

  /* ---------------- auth ---------------- */
  sb.auth.onAuthStateChange((ev, session) => {
    if (ev === 'PASSWORD_RECOVERY') { recovering = true; viewNewPassword(); return; }
    if (ev === 'SIGNED_OUT') { user = null; profile = null; if (!R) viewLogin(); }
  });

  async function boot() {
    const { data } = await sb.auth.getSession();
    if (recovering) return;
    if (!data.session) return viewLogin();
    user = data.session.user;
    const { data: p } = await sb.from('profiles').select('*').eq('id', user.id).maybeSingle();
    profile = p || { name: '', email: user.email, role: 'student', active: true };
    $('who').innerHTML = `<span class="small">${esc(profile.name || user.email)}</span> ` +
      (profile.role === 'teacher' ? '<a class="btn sm ghost" href="admin.html">Teacher</a> ' : '') +
      '<button class="btn sm ghost" id="out">Log out</button>';
    $('out').onclick = async () => { await sb.auth.signOut(); location.reload(); };
    if (!profile.name) return viewName();
    viewHome();
  }

  function viewLogin(mode) {
    $('who').innerHTML = '';
    const signup = mode === 'signup';
    app.innerHTML = `<div class="grid2"><section class="panel">
      <h1>${signup ? 'Create your account' : 'Student login'}</h1>
      <form id="f">
        ${signup ? '<label for="nm">Full name (as on your passport)</label><input id="nm" required autocomplete="name">' : ''}
        <label for="em">Email</label><input id="em" type="email" required autocomplete="email">
        <label for="pw">Password</label><input id="pw" type="password" required minlength="8" autocomplete="${signup ? 'new-password' : 'current-password'}">
        <p id="msg" class="err" role="alert"></p>
        <button class="btn" type="submit">${signup ? 'Create account' : 'Log in'}</button>
      </form>
      <p class="small">${signup ? 'Already registered? <a href="#" id="sw">Log in</a>' : 'New student? <a href="#" id="sw">Create an account</a> · <a href="#" id="fg">Forgot password?</a>'}</p>
    </section><section class="panel"><h2>How it works</h2><ol>
      <li>Log in with the email you gave FCC Academy.</li>
      <li>Your teacher gives you an exam code. It appears under <b>My exams</b>.</li>
      <li>Use a laptop, or a phone or tablet with a front camera and microphone. The exam runs in full screen and the camera takes photos during the exam.</li>
      <li>Do not leave the exam screen. After ${MAX_VIOLATIONS} warnings the exam is submitted automatically.</li></ol></section></div>`;
    $('sw').onclick = (e) => { e.preventDefault(); viewLogin(signup ? '' : 'signup'); };
    if ($('fg')) $('fg').onclick = async (e) => {
      e.preventDefault(); const em = $('em').value.trim();
      if (!em) { $('msg').textContent = 'Type your email first, then click "Forgot password?".'; return; }
      const { error } = await sb.auth.resetPasswordForEmail(em, { redirectTo: location.origin + location.pathname });
      $('msg').className = error ? 'err' : 'ok';
      $('msg').textContent = error ? errText(error) : 'If this email is registered, a reset link has been sent. Check your inbox and spam folder.';
    };
    $('f').onsubmit = async (e) => {
      e.preventDefault(); $('msg').className = 'err'; $('msg').textContent = '';
      const email = $('em').value.trim().toLowerCase(), password = $('pw').value;
      const btn = e.submitter; if (btn) btn.disabled = true;
      try {
        if (signup) {
          const name = $('nm').value.trim();
          const { data, error } = await sb.auth.signUp({ email, password, options: { data: { name }, emailRedirectTo: location.origin + location.pathname } });
          if (error) throw error;
          if (!data.session) { $('msg').className = 'ok'; $('msg').textContent = 'Account created. Open the confirmation email we sent you, then log in.'; return; }
        } else {
          const { error } = await sb.auth.signInWithPassword({ email, password });
          if (error) throw error;
        }
        boot();
      } catch (err) { $('msg').textContent = /invalid login/i.test(errText(err)) ? 'Wrong email or password.' : errText(err); }
      finally { if (btn) btn.disabled = false; }
    };
  }

  function viewNewPassword() {
    app.innerHTML = `<section class="panel" style="max-width:460px"><h1>Set a new password</h1><form id="f">
      <label for="pw">New password (at least 8 characters)</label><input id="pw" type="password" minlength="8" required autocomplete="new-password">
      <p id="msg" class="err" role="alert"></p><button class="btn">Save password</button></form></section>`;
    $('f').onsubmit = async (e) => {
      e.preventDefault();
      const { error } = await sb.auth.updateUser({ password: $('pw').value });
      if (error) { $('msg').textContent = errText(error); return; }
      recovering = false; toast('Password saved.'); history.replaceState(null, '', location.pathname); boot();
    };
  }

  function viewName() {
    app.innerHTML = `<section class="panel" style="max-width:460px"><h1>Your name</h1><p class="muted">Write your full name as it should appear on your results.</p>
      <form id="f"><label for="nm">Full name</label><input id="nm" required autocomplete="name"><p id="msg" class="err"></p><button class="btn">Save</button></form></section>`;
    $('f').onsubmit = async (e) => {
      e.preventDefault(); const name = $('nm').value.trim();
      const { error } = await sb.auth.updateUser({ data: { name } });
      if (error) { $('msg').textContent = errText(error); return; }
      const { error: e2 } = await sb.rpc('set_my_name', { p_name: name });
      if (e2) { $('msg').textContent = errText(e2); return; }
      boot();
    };
  }

  /* ---------------- home ---------------- */
  async function viewHome() {
    app.innerHTML = '<p class="muted">Loading your exams…</p>';
    const [codes, atts] = await Promise.all([
      sb.from('exam_codes').select('code,status,assigned_at,exam_id,exams(title,kind)').eq('assigned_to', user.id).order('assigned_at', { ascending: false }),
      sb.from('attempts').select('id,code,status,submitted_at,started_at,hoeren,lesen,schreiben1,schreiben2,sprechen,max_points,teacher_comment,violations,exams(title,kind)').eq('user_id', user.id).order('started_at', { ascending: false })
    ]);
    if (codes.error || atts.error) { app.innerHTML = `<p class="err">${esc(errText(codes.error || atts.error))}</p>`; return; }
    const running = new Set(atts.data.filter((a) => a.status === 'in_progress').map((a) => a.code));
    const open = codes.data.filter((c) => c.status === 'assigned' || running.has(c.code));
    const done = atts.data.filter((a) => a.status !== 'in_progress');
    app.innerHTML = `<h1>Hello ${esc(profile.name)}</h1>
      <h2>My exams</h2>
      <div class="list">${open.length ? open.map((c) => `<div class="item"><div><b>${esc(c.exams?.title || c.exam_id)}</b><br><span class="small muted">Code ${esc(c.code)}${running.has(c.code) ? ' · <b>started – continue now</b>' : ''}</span></div>
        <button class="btn" data-code="${esc(c.code)}">${running.has(c.code) ? 'Continue exam' : 'Start exam'}</button></div>`).join('')
        : '<p class="muted">No exam is waiting for you. Your teacher will give you an exam code.</p>'}</div>
      <h2>My results</h2>
      ${done.length ? `<table><thead><tr><th>Exam</th><th>Submitted</th><th>Status</th><th>Result</th></tr></thead><tbody>${done.map(resultRow).join('')}</tbody></table>` : '<p class="muted">No results yet.</p>'}`;
    app.querySelectorAll('button[data-code]').forEach((b) => { b.onclick = () => preCheck(b.dataset.code); });
  }

  function resultRow(a) {
    let res = '<span class="muted">Waiting for your teacher</span>';
    if (a.status === 'marked') {
      const parts = [['Hören', a.hoeren], ['Lesen', a.lesen], ['Schreiben', (a.schreiben1 == null && a.schreiben2 == null) ? null : (+a.schreiben1 || 0) + (+a.schreiben2 || 0)], ['Sprechen', a.sprechen]].filter((p) => p[1] != null);
      const tot = parts.reduce((s, p) => s + (+p[1] || 0), 0);
      res = parts.map((p) => `${p[0]} ${+p[1]}`).join(' · ') + ` · <b>Total ${tot}</b>` + (a.teacher_comment ? `<br><span class="small">${esc(a.teacher_comment)}</span>` : '');
    }
    return `<tr><td>${esc(a.exams?.title || '')}</td><td>${esc(fmtDate(a.submitted_at))}</td><td><span class="badge b-${a.status}">${a.status === 'marked' ? 'Result ready' : 'Submitted'}</span></td><td>${res}</td></tr>`;
  }

  /* ---------------- pre-exam check ---------------- */
  let stream = null;
  const IS_PHONE = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent));
  // keep the screen on during the exam (a phone that goes dark counts as leaving)
  let wake = null;
  async function keepAwake() { try { if (R && !R.done && 'wakeLock' in navigator && !wake && document.visibilityState === 'visible') { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } } catch (e) { wake = null; } }
  function goFull() { const d = document.documentElement; const f = d.requestFullscreen || d.webkitRequestFullscreen; if (!f) return Promise.resolve(); try { return Promise.resolve(f.call(d)).catch(() => {}); } catch (e) { return Promise.resolve(); } }
  async function preCheck(code) {
    const m = document.createElement('div'); m.className = 'modal';
    m.innerHTML = `<div class="box" role="dialog" aria-modal="true" aria-labelledby="pct"><h2 id="pct">Before you start</h2>
      <ol class="small"><li>Sit alone in a quiet room. Keep your face visible to the camera.</li>
      <li>The exam opens in <b>full screen</b>. Do not leave it, switch tabs or open other programs.</li>
      <li>${audioMode === 'video' ? 'Your camera <b>video and voice are recorded</b> during the whole exam' : 'Photos are taken during the exam' + (audioMode === 'off' ? '' : ' and your voice is recorded' + (audioMode === 'sprechen' ? ' in the speaking exam' : ''))}. Your teacher can see them.</li>
      <li>Every time you leave the exam you get a warning. After <b>${MAX_VIOLATIONS} warnings</b> your exam is <b>submitted automatically</b>.</li>
      <li>Other phones, books, translators and other people are not allowed.</li>${IS_PHONE ? '<li><b>On a phone:</b> charge it or plug it in, turn on <b>Do Not Disturb</b> (a call or notification counts as leaving the exam), hold it upright, and use headphones for the listening part.</li>' : ''}</ol>
      <video id="pv" class="preview" autoplay muted playsinline></video>
      <p id="cm" class="small muted">Starting camera and microphone…</p>
      <label style="font-weight:400"><input type="checkbox" id="agree" style="width:auto"> I have read the rules and I agree.</label>
      <p style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px"><button class="btn ghost" id="cx">Cancel</button><button class="btn green" id="go" disabled>Start exam</button></p></div>`;
    document.body.appendChild(m);
    const close = () => { m.remove(); if (!R) stopStream(); };
    $('cx').onclick = close;
    let camOk = false;
    const check = () => { $('go').disabled = !(camOk && $('agree').checked); };
    $('agree').onchange = check;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 480 }, height: { ideal: 360 } }, audio: true });
      $('pv').srcObject = stream; camOk = true; $('cm').className = 'small ok'; $('cm').textContent = 'Camera and microphone are working.';
    } catch (e) {
      $('cm').className = 'small err';
      $('cm').textContent = 'Camera or microphone is blocked. Allow them in your browser (click the camera icon in the address bar), then click Start exam again. You cannot start the exam without them.';
    }
    check();
    $('go').onclick = async () => {
      $('go').disabled = true;
      await goFull(); /* iPhone has no full screen; the other checks still apply */
      const { data, error } = await sb.rpc('start_attempt', { p_code: code });
      if (error) { $('go').disabled = false; try { await document.exitFullscreen(); } catch (x) {} toast(errText(error), 6000); return; }
      m.remove(); run(data);
    };
  }
  function stopStream() { try { stream && stream.getTracks().forEach((t) => t.stop()); } catch (e) {} stream = null; }

  /* ---------------- exam runner ---------------- */
  let R = null; // running exam state
  function run(info) {
    R = { info, v: info.violations || 0, lastV: 0, done: false, frame: null, timers: [], rec: null, chunks: [], seg: 0, uploads: [], resultTimer: null };
    const resumed = Date.now() - new Date(info.started_at).getTime() > 20000;
    // a new attempt starts clean: forget this device's earlier answers and "already submitted" marks for the page
    if (!resumed) { const ks = PAGE_KEYS[info.page] || []; ks.forEach((k) => { try { localStorage.removeItem(k); } catch (e) {} }); try { sessionStorage.removeItem('fcc-code'); } catch (e) {} }
    document.body.classList.add('running');
    const src = `${info.page}#c=${encodeURIComponent(info.code)}&n=${encodeURIComponent(info.name || profile.name || '')}&s=${encodeURIComponent(info.set_id)}`;
    app.innerHTML = `<div class="runbar"><video id="rv" autoplay muted playsinline></video>
      <div style="flex:1;min-width:0"><b>${esc(info.title)}</b><br><span class="small" style="opacity:.85">${esc(info.name || profile.name)} · ${esc(info.code)}</span></div>
      <span class="rec"><i></i> Camera on</span><span class="badge" id="vb" aria-live="polite">Warnings ${R.v}/${MAX_VIOLATIONS}</span></div>
      <iframe id="xf" class="runframe" title="${esc(info.title)}" src="${esc(src)}" allow="autoplay; microphone"></iframe>`;
    $('dis').hidden = true;
    R.frame = $('xf');
    $('rv').srcObject = stream;
    window.addEventListener('message', onMsg);
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('blur', onBlur);
    document.addEventListener('fullscreenchange', onFs);
    window.addEventListener('beforeunload', onUnload);
    ['copy', 'cut', 'paste', 'contextmenu'].forEach((t) => document.addEventListener(t, block, true));
    R.timers.push(setTimeout(snap, 3000), setInterval(snap, PHOTO_EVERY_MS));
    if (audioMode === 'video') startAudio(true);
    else if (audioMode === 'all' || (audioMode === 'sprechen' && info.kind === 'sprechen')) startAudio();
    // not recording: close the microphone, so phones play the listening audio at full volume
    else if (stream) stream.getAudioTracks().forEach((t) => { try { t.stop(); stream.removeTrack(t); } catch (e) {} });
    if (stream) stream.getVideoTracks().forEach((t) => { t.onended = () => violation('Camera was turned off'); });
    keepAwake();
    if (resumed) setTimeout(() => violation('The exam page was reloaded or reopened'), 1500);
  }
  const block = (e) => { if (R && !R.done) e.preventDefault(); };
  const onUnload = (e) => { if (R && !R.done) { e.preventDefault(); e.returnValue = ''; } };
  const onVis = () => { if (document.hidden) violation('You left the exam window or switched tabs'); else keepAwake(); };
  const onFs = () => { if (!document.fullscreenElement) violation('You left full screen'); };
  function onBlur() { setTimeout(() => { if (R && !R.done && !document.hasFocus()) violation('You clicked outside the exam'); }, 400); }

  function onMsg(e) {
    if (!R || e.origin !== location.origin || e.source !== R.frame?.contentWindow) return;
    const d = e.data || {};
    if (d.type === 'fcc-blur') onBlur();
    else if (d.type === 'fcc-exam-result') finish(d);
    else if (d.type === 'fcc-audio' && R.rec && !R.video) { try { d.on ? R.rec.resume() : R.rec.pause(); } catch (x) {} }
  }

  async function violation(reason) {
    if (!R || R.done) return;
    const now = Date.now(); if (now - R.lastV < 3000) return; R.lastV = now;
    R.v += 1; $('vb').textContent = `Warnings ${R.v}/${MAX_VIOLATIONS}`; $('vb').style.background = '#fde8e8'; $('vb').style.color = '#9b1c1c';
    snap();
    sb.rpc('add_violation', { p_attempt: R.info.attempt_id, p_reason: reason }).then(({ data }) => { if (data && data > R.v) { R.v = data; $('vb').textContent = `Warnings ${R.v}/${MAX_VIOLATIONS}`; if (R.v >= MAX_VIOLATIONS) forceSubmit(); } });
    if (R.v >= MAX_VIOLATIONS) return forceSubmit(reason);
    cover(`<h2>Warning ${R.v} of ${MAX_VIOLATIONS - 1}</h2><p>${esc(reason)}.</p><p>This has been recorded and your teacher can see it. Stay on the exam screen until you submit. ${MAX_VIOLATIONS - R.v === 1 ? '<b>One more warning and your exam is submitted automatically.</b>' : ''}</p>
      <button class="btn" id="back">Return to exam</button>`);
    $('back').onclick = async () => { $('cov').remove(); if (!document.fullscreenElement) await goFull(); keepAwake(); R.lastV = Date.now(); R.frame.focus(); };
  }
  function cover(html) { let c = $('cov'); if (!c) { c = document.createElement('div'); c.id = 'cov'; c.className = 'cover'; c.setAttribute('role', 'alertdialog'); document.body.appendChild(c); } c.innerHTML = `<div class="box">${html}</div>`; }

  function forceSubmit(reason) {
    if (!R || R.done || R.forcing) return; R.forcing = true;
    cover(`<h2>Exam submitted</h2><p>You left the exam ${MAX_VIOLATIONS} times. Your answers so far are being submitted and your teacher has been informed.</p>`);
    try { R.frame.contentWindow.postMessage({ type: 'fcc-force-submit' }, location.origin); } catch (e) {}
    R.resultTimer = setTimeout(() => finish({ autoSubmitted: true, message: `Exam closed after ${MAX_VIOLATIONS} warnings (${reason || ''}). The exam page did not send answers.`, form: 'auto-closed' }), 8000);
  }

  async function finish(d) {
    if (!R || R.done) return; R.done = true; clearTimeout(R.resultTimer);
    const aid = R.info.attempt_id;
    const payload = Object.assign({}, d, { autoSubmitted: !!(d.autoSubmitted || R.forcing) });
    delete payload.type;
    cover('<h2>Saving your exam…</h2><p>Please wait and do not close this page.</p>');
    let err = null;
    for (let i = 0; i < 4; i++) {
      const { error } = await sb.rpc('submit_attempt', { p_attempt: aid, p: payload });
      if (!error || /No running exam/.test(error.message)) { err = null; break; }
      err = error; await new Promise((r) => setTimeout(r, 1500 * (i + 1)));
    }
    R.timers.forEach((t) => { clearTimeout(t); clearInterval(t); });
    snap(); await stopAudio();
    await Promise.race([Promise.allSettled(R.uploads), new Promise((r) => setTimeout(r, 20000))]);
    window.removeEventListener('message', onMsg); document.removeEventListener('visibilitychange', onVis); window.removeEventListener('blur', onBlur);
    document.removeEventListener('fullscreenchange', onFs); window.removeEventListener('beforeunload', onUnload);
    ['copy', 'cut', 'paste', 'contextmenu'].forEach((t) => document.removeEventListener(t, block, true));
    stopStream(); try { wake && wake.release(); } catch (e) {} wake = null; try { if (document.fullscreenElement) await document.exitFullscreen(); } catch (e) {}
    document.body.classList.remove('running'); $('dis').hidden = false;
    $('cov')?.remove(); R = null;
    if (err) {
      app.innerHTML = `<section class="panel"><h1>Your exam could not be saved</h1><p class="err">${esc(errText(err))}</p><p>Check your internet and click the button. Do not close this page.</p><button class="btn" id="rt">Try again</button></section>`;
      $('rt').onclick = async () => { const { error } = await sb.rpc('submit_attempt', { p_attempt: aid, p: payload }); if (error && !/No running exam/.test(error.message)) { toast(errText(error), 6000); return; } toast('Saved.'); viewHome(); };
      return;
    }
    app.innerHTML = `<section class="panel"><h1>Exam submitted ✓</h1><p>Your answers have been saved. Your teacher will mark the writing and publish your result.</p><button class="btn" id="hm">Back to my exams</button></section>`;
    $('hm').onclick = viewHome;
  }

  /* ---------------- evidence: photos + audio ---------------- */
  function upload(blob, name, kind) {
    if (!R) return;
    const path = `${user.id}/${R.info.attempt_id}/${name}`, aid = R.info.attempt_id;
    const p = sb.storage.from('evidence').upload(path, blob, { contentType: blob.type, upsert: false })
      .then(({ error }) => { if (error) throw error; return sb.rpc('add_evidence', { p_attempt: aid, p_kind: kind, p_path: path }); })
      .catch((e) => console.warn('upload failed', e));
    R.uploads.push(p); return p;
  }
  function snap() {
    const v = $('rv'); if (!R || !v || !v.videoWidth) return;
    const c = document.createElement('canvas'); c.width = 320; c.height = Math.round(320 * v.videoHeight / v.videoWidth);
    c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
    c.toBlob((b) => { if (b) upload(b, `photo-${Date.now()}.jpg`, 'photo'); }, 'image/jpeg', 0.6);
  }
  function startAudio(video) {
    if (!stream || typeof MediaRecorder === 'undefined') return;
    const tracks = video ? stream.getTracks() : stream.getAudioTracks(); if (!tracks.length) return;
    R.video = !!video;
    const mime = (video ? ['video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'] : ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4']).find((m) => MediaRecorder.isTypeSupported(m)) || '';
    const kind = video ? 'video' : 'audio';
    const bits = video ? { videoBitsPerSecond: 110000, audioBitsPerSecond: 32000 } : { audioBitsPerSecond: 24000 };
    const seg = () => {
      if (!R || R.done) return;
      let rec; try { rec = new MediaRecorder(new MediaStream(tracks), Object.assign(mime ? { mimeType: mime } : {}, bits)); } catch (e) { try { rec = new MediaRecorder(new MediaStream(tracks)); } catch (x) { return; } }
      const chunks = []; R.seg += 1; const n = R.seg;
      rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
      rec.onstop = () => { const type = rec.mimeType || (video ? 'video/webm' : 'audio/webm'); const up = chunks.length ? upload(new Blob(chunks, { type }), `${kind}-part${n}-${Date.now()}.${/mp4/.test(type) ? (video ? 'mp4' : 'm4a') : 'webm'}`, kind) : null; if (rec._done) rec._done(up); };
      rec.start(1000); R.rec = rec;
    };
    seg();
    R.timers.push(setInterval(() => { try { R.rec && R.rec.stop(); } catch (e) {} seg(); }, AUDIO_SEGMENT_MS));
  }
  function stopAudio() {
    return new Promise((res) => {
      const rec = R && R.rec;
      if (!rec || rec.state === 'inactive') return res();
      const t = setTimeout(res, 5000);
      rec._done = (up) => { clearTimeout(t); Promise.resolve(up).then(res, res); };
      try { rec.stop(); } catch (e) { clearTimeout(t); res(); }
    });
  }

  boot();
})();
