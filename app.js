// ====== CONFIG: paste your values from Supabase ======
const SUPABASE_URL = 'https://YOUR-PROJECT.supabase.co';
const SUPABASE_ANON_KEY = 'YOUR-ANON-KEY';
const VAPID_PUBLIC_KEY = 'YOUR-VAPID-PUBLIC-KEY';
// =====================================================

const db = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
const $ = id => document.getElementById(id);
let user = null, tasks = [], filter = 'all', editing = null, channel = null;

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const startOfDay = d => { const x = new Date(d); x.setHours(0,0,0,0); return x; };
const fmt = iso => {
  const d = new Date(iso), t = startOfDay(new Date()), dd = startOfDay(d);
  const diff = Math.round((dd - t) / 864e5);
  const time = d.toLocaleTimeString([], {hour:'numeric', minute:'2-digit'});
  const day = diff === 0 ? 'Today' : diff === 1 ? 'Tomorrow' : diff === -1 ? 'Yesterday' : d.toLocaleDateString([], {weekday:'short', month:'short', day:'numeric'});
  return `${day} · ${time}`;
};
const toLocalInput = iso => { const d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0,16); };

// ---------- Auth (email OTP: works inside the Home Screen app) ----------
async function init() {
  const { data } = await db.auth.getSession();
  data.session ? start(data.session.user) : showLogin();
  db.auth.onAuthStateChange((_e, s) => { if (!s) showLogin(); });
}
function showLogin() { $('login').classList.remove('hidden'); ['app','fab'].forEach(i => $(i).classList.add('hidden')); }

$('emailForm').onsubmit = async e => {
  e.preventDefault();
  $('loginMsg').textContent = 'Sending code…';
  const { error } = await db.auth.signInWithOtp({ email: $('email').value.trim() });
  if (error) { $('loginMsg').textContent = error.message; return; }
  $('emailForm').classList.add('hidden'); $('codeForm').classList.remove('hidden');
  $('loginMsg').textContent = 'Check your email for the 6-digit code.';
};
$('codeForm').onsubmit = async e => {
  e.preventDefault();
  const { data, error } = await db.auth.verifyOtp({ email: $('email').value.trim(), token: $('code').value.trim(), type: 'email' });
  if (error) { $('loginMsg').textContent = error.message; return; }
  start(data.user);
};
$('signOut').onclick = () => db.auth.signOut();

async function start(u) {
  user = u;
  $('login').classList.add('hidden'); $('app').classList.remove('hidden'); $('fab').classList.remove('hidden');
  const h = new Date().getHours();
  const name = (u.email || '').split('@')[0];
  $('greet').textContent = `Good ${h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'evening'}, ${name}!`;
  const ios = /iphone|ipad/i.test(navigator.userAgent), standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  if (ios && !standalone) { $('iosHint').classList.remove('hidden'); }
  updateBell();
  await load();
  subscribeRealtime();
}

// ---------- Data + realtime ----------
async function load() {
  const { data, error } = await db.from('tasks').select('*').order('due_at', { ascending: true, nullsFirst: false });
  if (!error) { tasks = data; render(); }
}
function subscribeRealtime() {
  if (channel) db.removeChannel(channel);
  channel = db.channel('tasks-live')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'tasks', filter: `user_id=eq.${user.id}` }, load)
    .subscribe();
}
// iOS suspends sockets in the background: refresh when the app comes back
document.addEventListener('visibilitychange', () => { if (!document.hidden && user) { load(); subscribeRealtime(); } });

// ---------- Render ----------
function render() {
  const now = new Date(), eod = new Date(); eod.setHours(23,59,59,999);
  const week = new Date(Date.now() + 7 * 864e5);
  const mon = startOfDay(now); mon.setDate(mon.getDate() - ((mon.getDay() + 6) % 7));
  const pend = tasks.filter(t => t.status === 'pending');
  const g = { overdue: [], today: [], upcoming: [] };
  pend.forEach(t => {
    if (!t.due_at) return g.upcoming.push(t);
    const d = new Date(t.due_at);
    (d < now ? g.overdue : d <= eod ? g.today : g.upcoming).push(t);
  });
  $('sOver').textContent = g.overdue.length;
  $('sToday').textContent = g.today.length;
  $('sUp').textContent = g.upcoming.filter(t => t.due_at && new Date(t.due_at) <= week).length;
  $('sDone').textContent = tasks.filter(t => t.status === 'done' && t.completed_at && new Date(t.completed_at) >= mon).length;

  const nx = pend.filter(t => t.due_at && new Date(t.due_at) >= now)[0];
  $('next').classList.toggle('hidden', !nx);
  if (nx) $('next').innerHTML = `<div><small>Next up</small><div>${esc(nx.title)}</div></div><b>${fmt(nx.due_at)}</b>`;

  const defs = [['overdue','Overdue','o'], ['today','Due Today','t'], ['upcoming','Upcoming','u']];
  let html = '';
  defs.forEach(([k, label, c]) => {
    if (filter !== 'all' && filter !== k) return;
    if (!g[k].length) return;
    html += `<div class="grp g-${k}">${label} (${g[k].length})</div>` + g[k].map(t => row(t, c)).join('');
  });
  $('list').innerHTML = html || '<div class="empty">Nothing here. Tap + to add a task.</div>';
}
const row = (t, c) => `<div class="task" data-id="${t.id}">
  <button class="chk" data-act="done" aria-label="Mark done"></button>
  <div class="body" data-act="edit"><div class="t">${esc(t.title)}${t.tag ? `<span class="tag">${esc(t.tag)}</span>` : ''}</div>
  ${t.due_at ? `<div class="when ${c}">${fmt(t.due_at)}${t.remind_at ? ' · 🔔' : ''}</div>` : ''}</div>
  <button class="del" data-act="del" aria-label="Delete">✕</button></div>`;

$('tabs').onclick = e => {
  const f = e.target.dataset.f; if (!f) return;
  filter = f; [...$('tabs').children].forEach(b => b.classList.toggle('on', b === e.target)); render();
};
$('list').onclick = async e => {
  const el = e.target.closest('[data-act]'); if (!el) return;
  const id = el.closest('.task').dataset.id, t = tasks.find(x => x.id === id), act = el.dataset.act;
  if (act === 'done') { t.status = 'done'; render(); await db.from('tasks').update({ status: 'done', completed_at: new Date().toISOString() }).eq('id', id); }
  if (act === 'del') { tasks = tasks.filter(x => x.id !== id); render(); await db.from('tasks').delete().eq('id', id); }
  if (act === 'edit') openSheet(t);
};

// ---------- Add / edit ----------
function openSheet(t = null) {
  editing = t;
  $('sheetTitle').textContent = t ? 'Edit task' : 'New task';
  $('fTitle').value = t?.title || ''; $('fDesc').value = t?.description || '';
  $('fDue').value = t?.due_at ? toLocalInput(t.due_at) : ''; $('fTag').value = t?.tag || '';
  $('fRem').value = t?.remind_offset ?? '';
  $('sheet').showModal(); $('fTitle').focus();
}
$('fab').onclick = () => openSheet();
$('cancel').onclick = () => $('sheet').close();
$('taskForm').onsubmit = async e => {
  e.preventDefault();
  const due = $('fDue').value ? new Date($('fDue').value) : null;
  const off = $('fRem').value === '' ? null : Number($('fRem').value);
  const row = {
    title: $('fTitle').value.trim(), description: $('fDesc').value.trim() || null,
    due_at: due ? due.toISOString() : null, tag: $('fTag').value.trim() || null,
    remind_offset: due ? off : null,
    remind_at: due && off !== null ? new Date(due.getTime() - off * 60000).toISOString() : null,
    reminded: false
  };
  $('sheet').close();
  if (editing) await db.from('tasks').update(row).eq('id', editing.id);
  else await db.from('tasks').insert({ ...row, user_id: user.id });
  load();
};

// ---------- Push notifications ----------
const b64 = s => { const p = '='.repeat((4 - s.length % 4) % 4); const r = atob((s + p).replace(/-/g,'+').replace(/_/g,'/')); return Uint8Array.from([...r].map(c => c.charCodeAt(0))); };
function updateBell() {
  const ok = 'Notification' in window && Notification.permission === 'granted';
  $('bellBtn').textContent = ok ? '🔔 Reminders on' : '🔔 Enable reminders';
}
$('bellBtn').onclick = async () => {
  if (!('PushManager' in window)) return alert('Push needs iOS 16.4+ and the app added to your Home Screen.');
  const perm = await Notification.requestPermission();
  updateBell(); if (perm !== 'granted') return;
  const reg = await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(VAPID_PUBLIC_KEY) });
  const j = sub.toJSON();
  const { error } = await db.from('push_subscriptions').upsert({ user_id: user.id, endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth }, { onConflict: 'endpoint' });
  if (error) return alert('Could not save subscription: ' + error.message);
  reg.showNotification('FocusList', { body: 'Reminders are on for this device.', icon: 'icons/icon-192.png' });
};

init();
