/* FCC Exam Centre – shared helpers */
(function () {
  const C = window.FCC_CONFIG || {};
  const ready = !!(C.url && C.anonKey && window.supabase);
  const sb = ready ? window.supabase.createClient(C.url, C.anonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }) : null;
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = (id) => document.getElementById(id);
  let tt;
  const toast = (msg, ms) => { let t = $('toast'); if (!t) { t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); } t.textContent = msg; t.hidden = false; clearTimeout(tt); tt = setTimeout(() => { t.hidden = true; }, ms || 3500); };
  const fmtDate = (d) => d ? new Date(d).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
  const errText = (e) => (e && (e.message || e.error_description)) || String(e || 'Something went wrong');
  const notReady = (el) => { el.innerHTML = '<div class="panel"><h1>Setup needed</h1><p>This exam centre is not connected to its database yet. Open <b>exam/config.js</b> and fill in the Supabase URL and anon key (see SETUP.md).</p></div>'; };
  const DIS = 'FCC Academy – practice exams in telc A1 format. Results are practice results issued by FCC Academy – not an official telc certificate.';
  window.FCC = { sb, ready, esc, $, toast, fmtDate, errText, notReady, DIS, config: C };
})();
