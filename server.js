const path = require('node:path');
const crypto = require('node:crypto');
const express = require('express');
const session = require('express-session');
const PgSession = require('connect-pg-simple')(session);
const bcrypt = require('bcryptjs');
const helmet = require('helmet');
const { rateLimit } = require('express-rate-limit');
const { Pool } = require('pg');

const app = express();
const production = process.env.NODE_ENV === 'production';
const port = Number(process.env.PORT || 3000);
const sessionSecret = process.env.SESSION_SECRET;
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required. Copy .env.example to .env and configure PostgreSQL.');
if (!sessionSecret || (production && sessionSecret.length < 32)) throw new Error('Set SESSION_SECRET to a random value at least 32 characters long.');

const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.PGSSL === 'true' ? { rejectUnauthorized: true } : undefined });
const asyncRoute = (handler) => (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);

app.disable('x-powered-by');
if (process.env.TRUST_PROXY === 'true') app.set('trust proxy', 1);
app.use(helmet({ contentSecurityPolicy: { directives: { defaultSrc: ["'self'"], scriptSrc: ["'self'", 'https://www.gstatic.com', "'wasm-unsafe-eval'"], styleSrc: ["'self'", "'unsafe-inline'"], imgSrc: ["'self'", 'data:'], connectSrc: ["'self'", 'https://www.gstatic.com'], fontSrc: ["'self'"], objectSrc: ["'none'"], frameAncestors: ["'none'"] } } }));
app.use(express.json({ limit: '20kb' }));
app.use(session({
  store: new PgSession({ pool, tableName: 'user_sessions', createTableIfMissing: false }),
  name: 'campus.sid', secret: sessionSecret,
  resave: false, saveUninitialized: false,
  cookie: { httpOnly: true, secure: production, sameSite: 'lax', maxAge: 1000 * 60 * 60 * 24 * 7 },
}));

const authLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Too many attempts. Please wait a few minutes and try again.' } });
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const requireAuth = (req, res, next) => req.session.userId ? next() : res.status(401).json({ error: 'Please sign in to continue.' });

async function prepareDatabase() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS students (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS courses (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      code TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      instructor TEXT NOT NULL,
      schedule TEXT NOT NULL,
      color TEXT NOT NULL DEFAULT 'blue'
    );
    CREATE TABLE IF NOT EXISTS enrollments (
      student_id UUID REFERENCES students(id) ON DELETE CASCADE,
      course_id UUID REFERENCES courses(id) ON DELETE CASCADE,
      PRIMARY KEY (student_id, course_id)
    );
    CREATE TABLE IF NOT EXISTS assignments (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      due_at TIMESTAMPTZ NOT NULL,
      kind TEXT NOT NULL DEFAULT 'assignment'
    );
    CREATE TABLE IF NOT EXISTS assignment_completions (
      student_id UUID REFERENCES students(id) ON DELETE CASCADE,
      assignment_id UUID REFERENCES assignments(id) ON DELETE CASCADE,
      completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (student_id, assignment_id)
    );
    CREATE TABLE IF NOT EXISTS announcements (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Campus',
      published_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
    CREATE TABLE IF NOT EXISTS user_sessions (
      sid VARCHAR NOT NULL PRIMARY KEY,
      sess JSON NOT NULL,
      expire TIMESTAMP(6) NOT NULL
    );
    CREATE INDEX IF NOT EXISTS user_sessions_expire_idx ON user_sessions (expire);
    INSERT INTO courses (code, title, instructor, schedule, color) VALUES
      ('BIO 204', 'Human Biology', 'Dr. Maya Chen', 'Mon · Wed · Fri, 10:00 AM', 'green'),
      ('ENG 110', 'Writing & Rhetoric', 'Prof. James Whitaker', 'Tue · Thu, 9:30 AM', 'orange'),
      ('MATH 221', 'Statistics I', 'Dr. Anika Patel', 'Mon · Wed, 1:00 PM', 'violet'),
      ('HIST 130', 'Modern World History', 'Prof. Liam Brooks', 'Tue · Thu, 2:00 PM', 'blue')
    ON CONFLICT (code) DO NOTHING;
    INSERT INTO assignments (course_id, title, due_at, kind)
    SELECT c.id, a.title, a.due_at::timestamptz, a.kind
    FROM (VALUES
      ('BIO 204', 'Cell structure lab report', NOW() + INTERVAL '2 days', 'Lab report'),
      ('ENG 110', 'Research proposal draft', NOW() + INTERVAL '4 days', 'Essay'),
      ('MATH 221', 'Problem set 6', NOW() + INTERVAL '5 days', 'Problem set'),
      ('HIST 130', 'Primary source analysis', NOW() + INTERVAL '7 days', 'Reading')
    ) AS a(code, title, due_at, kind) JOIN courses c ON c.code = a.code
    WHERE NOT EXISTS (SELECT 1 FROM assignments WHERE title = a.title AND course_id = c.id);
    INSERT INTO announcements (title, body, category)
    SELECT 'Welcome to your campus portal', 'Your classes, deadlines and campus updates are all in one place. Your dashboard is ready to go.', 'Campus'
    WHERE NOT EXISTS (SELECT 1 FROM announcements);
  `);
}

function publicStudent(student) { return { id: student.id, name: student.name, email: student.email }; }
async function saveAndRespond(req, res, student, status = 200) {
  await new Promise((resolve, reject) => req.session.regenerate(err => err ? reject(err) : resolve()));
  req.session.userId = student.id;
  await new Promise((resolve, reject) => req.session.save((err) => err ? reject(err) : resolve()));
  res.status(status).json({ student: publicStudent(student) });
}

app.post('/api/auth/register', authLimit, asyncRoute(async (req, res) => {
  const name = String(req.body.name || '').trim().replace(/\s+/g, ' ');
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  if (name.length < 2 || name.length > 80 || !emailPattern.test(email) || email.length > 254 || password.length < 10 || Buffer.byteLength(password, 'utf8') > 72) {
    return res.status(400).json({ error: 'Enter your name, a valid email and a password between 10 and 72 bytes.' });
  }
  const hash = await bcrypt.hash(password, 12);
  const { rows } = await pool.query('INSERT INTO students(name, email, password_hash) VALUES ($1, $2, $3) ON CONFLICT (email) DO NOTHING RETURNING id, name, email', [name, email, hash]);
  if (!rows[0]) return res.status(409).json({ error: 'An account with that email already exists. Sign in instead.' });
  await pool.query('INSERT INTO enrollments(student_id, course_id) SELECT $1, id FROM courses', [rows[0].id]);
  await saveAndRespond(req, res, rows[0], 201);
}));

app.post('/api/auth/login', authLimit, asyncRoute(async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  const { rows } = await pool.query('SELECT id, name, email, password_hash FROM students WHERE email = $1', [email]);
  const student = rows[0];
  if (!student || !(await bcrypt.compare(password, student.password_hash))) return res.status(401).json({ error: 'Email or password doesn’t match. Please try again.' });
  await saveAndRespond(req, res, student);
}));

app.post('/api/auth/logout', requireAuth, asyncRoute(async (req, res) => {
  await new Promise((resolve, reject) => req.session.destroy(err => err ? reject(err) : resolve()));
  res.clearCookie('campus.sid', { httpOnly: true, secure: production, sameSite: 'lax' });
  res.json({ ok: true });
}));

app.get('/api/auth/me', asyncRoute(async (req, res) => {
  if (!req.session.userId) return res.json({ student: null });
  const { rows } = await pool.query('SELECT id, name, email FROM students WHERE id = $1', [req.session.userId]);
  if (!rows[0]) { req.session.destroy(() => {}); return res.json({ student: null }); }
  res.json({ student: publicStudent(rows[0]) });
}));

app.get('/api/dashboard', requireAuth, asyncRoute(async (req, res) => {
  const id = req.session.userId;
  const [courses, assignments, announcements, stats] = await Promise.all([
    pool.query(`SELECT c.id, c.code, c.title, c.instructor, c.schedule, c.color FROM courses c JOIN enrollments e ON e.course_id=c.id WHERE e.student_id=$1 ORDER BY c.code`, [id]),
    pool.query(`SELECT a.id, a.title, a.due_at, a.kind, c.code AS course_code, c.color, (ac.student_id IS NOT NULL) AS completed FROM assignments a JOIN courses c ON c.id=a.course_id JOIN enrollments e ON e.course_id=c.id AND e.student_id=$1 LEFT JOIN assignment_completions ac ON ac.assignment_id=a.id AND ac.student_id=$1 WHERE a.due_at > NOW() - INTERVAL '1 day' ORDER BY a.due_at LIMIT 20`, [id]),
    pool.query('SELECT id, title, body, category, published_at FROM announcements ORDER BY published_at DESC LIMIT 5'),
    pool.query(`SELECT COUNT(*)::int AS enrolled, (SELECT COUNT(*)::int FROM assignments a JOIN enrollments e ON e.course_id=a.course_id LEFT JOIN assignment_completions ac ON ac.assignment_id=a.id AND ac.student_id=e.student_id WHERE e.student_id=$1 AND a.due_at > NOW() AND ac.assignment_id IS NULL) AS pending FROM enrollments WHERE student_id=$1`, [id]),
  ]);
  res.json({ courses: courses.rows, assignments: assignments.rows, announcements: announcements.rows, stats: stats.rows[0] });
}));

app.post('/api/assignments/:id/toggle', requireAuth, asyncRoute(async (req, res) => {
  const { id } = req.params;
  if (!/^[\da-f-]{36}$/i.test(id)) return res.status(400).json({ error: 'Invalid assignment.' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const owned = await client.query('SELECT a.id FROM assignments a JOIN enrollments e ON e.course_id=a.course_id WHERE a.id=$1 AND e.student_id=$2 FOR UPDATE OF a', [id, req.session.userId]);
    if (!owned.rows[0]) { await client.query('ROLLBACK'); return res.status(404).json({ error: 'Assignment not found.' }); }
    const removed = await client.query('DELETE FROM assignment_completions WHERE student_id=$1 AND assignment_id=$2 RETURNING assignment_id', [req.session.userId, id]);
    const completed = !removed.rowCount;
    if (completed) await client.query('INSERT INTO assignment_completions(student_id, assignment_id) VALUES ($1, $2)', [req.session.userId, id]);
    await client.query('COMMIT');
    res.json({ completed });
  } catch (error) { await client.query('ROLLBACK'); throw error; }
  finally { client.release(); }
}));

app.use(express.static(path.join(__dirname, 'public'), { maxAge: production ? '1h' : 0 }));
app.use('/api', (req, res) => res.status(404).json({ error: 'That portal page could not be found.' }));
app.get('*path', (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  console.error(`[${crypto.randomUUID()}]`, error);
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
});

prepareDatabase().then(() => app.listen(port, '0.0.0.0', () => console.log(`Campus portal is running on port ${port}.`))).catch(error => {
  console.error('Could not connect to PostgreSQL or prepare the portal database.', error.message);
  process.exit(1);
});

process.on('SIGTERM', async () => { await pool.end(); process.exit(0); });
