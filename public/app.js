const $ = (selector, scope = document) => scope.querySelector(selector);
const $$ = (selector, scope = document) => [...scope.querySelectorAll(selector)];
const palette = { green: ['#e8f6ef', '#389b72', '✳'], orange: ['#fff3e5', '#da9851', '✎'], violet: ['#f0ebff', '#8269d2', '⌘'], blue: ['#ebf0ff', '#5874e6', '◈'] };
let student = null;
let dashboard = null;
let view = 'home';
let authMode = 'login';
let deferredInstall = null;
let toastTimer;

function escapeHTML(value = '') { return String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char])); }
function firstName(name) { return (name || 'Student').trim().split(/\s+/)[0]; }
function fmtDate(date, opts = { weekday: 'long', month: 'long', day: 'numeric' }) { return new Intl.DateTimeFormat(undefined, opts).format(new Date(date)); }
function dueLabel(date) {
  const now = new Date(); const due = new Date(date);
  const days = Math.ceil((new Date(due.toDateString()) - new Date(now.toDateString())) / 86400000);
  if (days <= 0) return 'Due today'; if (days === 1) return 'Due tomorrow';
  return `Due ${new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' }).format(due)}`;
}
function colorVars(color = 'blue') { const [tint, accent, glyph] = palette[color] || palette.blue; return `style="--tint:${tint};--accent:${accent}"`; }
function setOnline() { const label = $('#online-label'); if (label) label.textContent = navigator.onLine ? 'You’re online' : 'Offline mode'; }
function notify(message) { const toast = $('#toast'); toast.textContent = message; toast.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => toast.classList.remove('show'), 3000); }
async function api(url, options = {}) {
  const response = await fetch(url, { ...options, credentials: 'same-origin', headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers } });
  const data = response.status === 204 ? {} : await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Could not connect. Check your connection and try again.');
  return data;
}
function setAuthMode(mode) {
  authMode = mode;
  const register = mode === 'register';
  $('#auth-heading').innerHTML = register ? `Start your next<br>chapter<span class="brand-period">.</span>` : `Good to have you<br>back<span class="brand-period">.</span>`;
  $('#auth-subheading').textContent = register ? 'Your student space is just a moment away.' : 'Pick up right where you left off.';
  $('#name-label').hidden = !register; $('#name-wrap').hidden = !register;
  $('#auth-name').required = register;
  $('#auth-password').setAttribute('autocomplete', register ? 'new-password' : 'current-password');
  $('#password-note').hidden = !register;
  $('#auth-submit').innerHTML = `${register ? 'Create my account' : 'Sign in to your space'} <span>→</span>`;
  $$('.auth-tab').forEach(tab => tab.classList.toggle('selected', tab.dataset.authMode === mode));
  $('#switch-auth').innerHTML = register ? 'Sign in instead <span>→</span>' : 'Create your account <span>→</span>';
  $('#auth-error').hidden = true;
}
function displayAuth() { $('#app-shell').hidden = true; $('#loading-screen').hidden = true; $('#auth-screen').hidden = false; setAuthMode(authMode); }
function displayApp() {
  $('#auth-screen').hidden = true; $('#loading-screen').hidden = true; $('#app-shell').hidden = false;
  const name = firstName(student.name); const letter = (student.name || 'S').trim()[0].toUpperCase();
  $('#side-name').textContent = student.name; $('#side-avatar').textContent = letter; $('#top-avatar').textContent = letter;
  $('#today-label').textContent = fmtDate(new Date(), { weekday: 'short', month: 'short', day: 'numeric' });
  setOnline(); render();
}
async function refreshDashboard() { dashboard = await api('/api/dashboard'); return dashboard; }
async function startSession() {
  try {
    const { student: current } = await api('/api/auth/me');
    student = current;
    if (!student) return displayAuth();
    await refreshDashboard(); displayApp();
  } catch { displayAuth(); }
}
function courseRow(course) {
  const [, , glyph] = palette[course.color] || palette.blue;
  return `<div class="course-row" ${colorVars(course.color)}><div class="course-mark">${glyph}</div><div><div class="course-name">${escapeHTML(course.title)}</div><div class="course-meta">${escapeHTML(course.instructor)}</div></div><div class="course-schedule"><span class="course-code">${escapeHTML(course.code)}</span><br>${escapeHTML(course.schedule)}</div></div>`;
}
function assignmentRow(task) {
  return `<div class="assignment-row ${task.completed ? 'completed' : ''}" data-task-row="${escapeHTML(task.id)}"><input class="task-checkbox" type="checkbox" data-task="${escapeHTML(task.id)}" ${task.completed ? 'checked' : ''} aria-label="Mark ${escapeHTML(task.title)} ${task.completed ? 'incomplete' : 'complete'}"><div><div class="assignment-title">${escapeHTML(task.title)}</div><div class="assignment-meta"><span class="tag" ${colorVars(task.color)}>${escapeHTML(task.course_code)}</span><span>${escapeHTML(dueLabel(task.due_at))}</span><span>· ${escapeHTML(task.kind)}</span></div></div></div>`;
}
function announcementsMarkup() {
  return (dashboard.announcements || []).map(item => `<article class="announce-item"><div class="announcement-icon">✳</div><div><h3>${escapeHTML(item.title)}</h3><p>${escapeHTML(item.body)}</p></div><time>${escapeHTML(fmtDate(item.published_at, { month: 'short', day: 'numeric' }))}</time></article>`).join('') || '<div class="empty-state">No campus updates just yet.</div>';
}
function homeMarkup() {
  const pending = Number(dashboard.stats?.pending || 0); const courses = dashboard.courses || [];
  const assignments = dashboard.assignments || []; const upcoming = assignments.filter(task => !task.completed).slice(0, 4);
  const next = upcoming[0];
  return `<div class="greeting-row"><div><div class="eyebrow"><span></span> YOUR CAMPUS, YOUR PACE</div><h1>Hey, ${escapeHTML(firstName(student.name))}<span class="brand-period">.</span></h1><p>Make today a good one. You’ve got this.</p></div><div class="date-chip"><span class="date-chip-icon">▦</span>${escapeHTML(fmtDate(new Date(), { weekday: 'short', month: 'short', day: 'numeric' }))}</div></div>
    <div class="overview-label">YOUR SEMESTER, AT A GLANCE</div><div class="overview-grid">
    <article class="overview-card" style="--tint:#edf0ff;--accent:#6279e7"><div class="overview-top"><span>Enrolled courses</span><span class="stat-icon">▦</span></div><div class="overview-value">${courses.length.toString().padStart(2, '0')}</div><div class="overview-hint">Your learning, all in one place</div></article>
    <article class="overview-card" style="--tint:#fff4e8;--accent:#d99b56"><div class="overview-top"><span>To do</span><span class="stat-icon">☷</span></div><div class="overview-value">${pending.toString().padStart(2, '0')}</div><div class="overview-hint">${pending ? 'One step at a time' : 'You’re all caught up'}</div></article>
    <article class="overview-card" style="--tint:#e7f6ef;--accent:#43a47c"><div class="overview-top"><span>Next deadline</span><span class="stat-icon">◷</span></div><div class="overview-value" style="font-size:17px">${next ? escapeHTML(dueLabel(next.due_at).replace('Due ', '')) : '—'}</div><div class="overview-hint">${next ? escapeHTML(next.course_code) + ' · ' + escapeHTML(next.title) : 'Nothing due right now'}</div></article>
    <article class="overview-card" style="--tint:#f1edff;--accent:#8770d4"><div class="overview-top"><span>Your week</span><span class="stat-icon">✧</span></div><div class="overview-value">08<span style="font-size:11px;color:#969daf"> / 16</span></div><div class="overview-hint"><b>Halfway there.</b> Keep going</div></article></div>
    <div class="dashboard-columns"><section class="section-card"><div class="section-head"><div><div class="section-title">Your courses</div><div class="section-subtitle">A little progress adds up</div></div><button class="section-link" data-navigate="courses">All courses →</button></div><div class="course-list">${courses.slice(0, 4).map(courseRow).join('') || '<div class="empty-state">Your classes will show up here.</div>'}</div></section><div class="right-column"><section class="section-card"><div class="section-head"><div><div class="section-title">Coming up</div><div class="section-subtitle">Small steps, big things</div></div><button class="section-link" data-navigate="assignments">See all →</button></div><div class="assignment-list">${upcoming.map(assignmentRow).join('') || '<div class="empty-state">You’re all caught up ✨</div>'}</div></section><section class="section-card announcement-card"><div class="announcement-icon">✳</div><div>${dashboard.announcements?.[0] ? `<div class="announcement-label">${escapeHTML(dashboard.announcements[0].category.toUpperCase())} · CAMPUS UPDATE</div><h3>${escapeHTML(dashboard.announcements[0].title)}</h3><p>${escapeHTML(dashboard.announcements[0].body)}</p>` : '<div class="announcement-label">CAMPUS UPDATE</div><h3>No new updates</h3><p>Check back soon.</p>'}</div></section></div></div>`;
}
function coursesMarkup() {
  const courses = dashboard.courses || [];
  return `<div class="page-heading"><div><div class="eyebrow"><span></span> YOUR LEARNING SPACE</div><h1>My courses<span class="brand-period">.</span></h1><p>Your classes, gathered in one place.</p></div><div class="date-chip"><span class="date-chip-icon">▦</span>${courses.length} courses</div></div><div class="course-grid">${courses.map(c => { const [, , glyph] = palette[c.color] || palette.blue; return `<article class="course-card" ${colorVars(c.color)}><div class="course-card-head"><div class="course-mark">${glyph}</div><div><div class="course-card-code">${escapeHTML(c.code)}</div><h3>${escapeHTML(c.title)}</h3><p>${escapeHTML(c.instructor)}</p></div></div><div class="course-schedule"><span>◷ &nbsp;${escapeHTML(c.schedule)}</span><span>Enrolled <b>✓</b></span></div></article>`; }).join('') || '<div class="empty-state">Your classes will appear here.</div>'}</div>`;
}
function assignmentsMarkup() {
  const all = dashboard.assignments || []; const pending = all.filter(item => !item.completed); const completed = all.filter(item => item.completed);
  return `<div class="page-heading"><div><div class="eyebrow"><span></span> ONE STEP AT A TIME</div><h1>Assignments<span class="brand-period">.</span></h1><p>Your deadlines, with a little breathing room.</p></div><div class="date-chip">☷ &nbsp;${pending.length} to do</div></div><div class="dashboard-columns"><section class="section-card"><div class="section-head"><div><div class="section-title">Up next</div><div class="section-subtitle">You’ve got this</div></div></div><div class="assignment-list">${pending.map(assignmentRow).join('') || '<div class="empty-state">Nothing due. Enjoy the breathing room. ✨</div>'}</div></section><section class="section-card"><div class="section-head"><div><div class="section-title">Done & dusted</div><div class="section-subtitle">Every little win counts</div></div></div><div class="assignment-list">${completed.map(assignmentRow).join('') || '<div class="empty-state">Completed assignments show up here.</div>'}</div></section></div>`;
}
function scheduleMarkup() {
  const courses = dashboard.courses || [];
  const slots = courses.map(c => {
    const match = c.schedule.match(/(\d{1,2}:\d{2}\s*(?:AM|PM))/i);
    return { course: c, time: match?.[1] || 'Class time', day: c.schedule.split(',')[0] || 'This week' };
  }).sort((a, b) => new Date(`2000-01-01 ${a.time}`) - new Date(`2000-01-01 ${b.time}`));
  return `<div class="page-heading"><div><div class="eyebrow"><span></span> YOUR TIME, YOURS</div><h1>Schedule<span class="brand-period">.</span></h1><p>A little structure, lots of room to grow.</p></div><div class="date-chip">▧ &nbsp;Fall semester</div></div><div class="week-note">✳ &nbsp; Your classes repeat each week. Take a breath between the busy bits.</div><div class="schedule-list">${slots.map(({ course: c, time, day }) => `<article class="schedule-item" ${colorVars(c.color)}><div class="schedule-time">${escapeHTML(time)}<br>Local time</div><div class="schedule-bar"></div><div><div class="schedule-course">${escapeHTML(c.title)}</div><div class="schedule-meta">${escapeHTML(c.code)} &nbsp;·&nbsp; ${escapeHTML(c.instructor)}</div></div><div class="schedule-day">${escapeHTML(day)}</div></article>`).join('') || '<div class="empty-state">Your schedule will show up here.</div>'}</div>`;
}
function render() {
  if (!dashboard) return;
  const pageNames = { home: 'Home', courses: 'My courses', assignments: 'Assignments', schedule: 'Schedule', announcements: 'Announcements' };
  const renderers = { home: homeMarkup, courses: coursesMarkup, assignments: assignmentsMarkup, schedule: scheduleMarkup, announcements: () => `<div class="page-heading"><div><div class="eyebrow"><span></span> AROUND YOUR CAMPUS</div><h1>Announcements<span class="brand-period">.</span></h1><p>Little updates to keep you in the loop.</p></div></div><div class="announcements-list">${announcementsMarkup()}</div>` };
  $('#breadcrumb-page').textContent = pageNames[view]; $('#nav-count').textContent = dashboard.stats?.pending || 0;
  $$('.nav-item').forEach(item => item.classList.toggle('active', item.dataset.view === view));
  $('#page-view').innerHTML = (renderers[view] || homeMarkup)();
  $('#page-view').onclick = async event => {
    const link = event.target.closest('[data-navigate]'); if (link) { navigate(link.dataset.navigate); return; }
    const checkbox = event.target.closest('[data-task]'); if (!checkbox) return;
    checkbox.disabled = true;
    try { await api(`/api/assignments/${encodeURIComponent(checkbox.dataset.task)}/toggle`, { method: 'POST' }); await refreshDashboard(); render(); }
    catch (error) { checkbox.checked = !checkbox.checked; checkbox.disabled = false; notify(error.message); }
  };
}
function navigate(next) { view = next; $('#sidebar').classList.remove('open'); render(); window.scrollTo({ top: 0, behavior: 'smooth' }); }

$$('.nav-item').forEach(item => item.addEventListener('click', () => navigate(item.dataset.view)));
$$('.auth-tab').forEach(tab => tab.addEventListener('click', () => setAuthMode(tab.dataset.authMode)));
$('#switch-auth').addEventListener('click', () => setAuthMode(authMode === 'login' ? 'register' : 'login'));
$('#password-toggle').addEventListener('click', () => { const input = $('#auth-password'); const visible = input.type === 'text'; input.type = visible ? 'password' : 'text'; $('#password-toggle').textContent = visible ? 'Show' : 'Hide'; });
$('#auth-form').addEventListener('submit', async event => {
  event.preventDefault(); const button = $('#auth-submit'); const errorBox = $('#auth-error'); errorBox.hidden = true;
  const form = new FormData(event.currentTarget); const body = Object.fromEntries(form.entries());
  button.disabled = true; button.textContent = authMode === 'register' ? 'Creating your space…' : 'Welcome back…';
  try {
    const result = await api(`/api/auth/${authMode === 'register' ? 'register' : 'login'}`, { method: 'POST', body: JSON.stringify(body) });
    student = result.student; await refreshDashboard(); view = 'home'; displayApp();
  } catch (error) { errorBox.textContent = error.message; errorBox.hidden = false; }
  finally { button.disabled = false; button.innerHTML = `${authMode === 'register' ? 'Create my account' : 'Sign in to your space'} <span>→</span>`; }
});
$('#logout-button').addEventListener('click', async () => { try { await api('/api/auth/logout', { method: 'POST' }); } catch {} student = null; dashboard = null; displayAuth(); $('#auth-form').reset(); });
$('#mobile-menu').addEventListener('click', () => $('#sidebar').classList.toggle('open'));
$('#install-button').addEventListener('click', async () => { if (!deferredInstall) return; deferredInstall.prompt(); await deferredInstall.userChoice; deferredInstall = null; $('#install-button').hidden = true; });
window.addEventListener('beforeinstallprompt', event => { event.preventDefault(); deferredInstall = event; $('#install-button').hidden = false; });
window.addEventListener('online', setOnline); window.addEventListener('offline', setOnline);
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('/sw.js').catch(() => {});
startSession();
