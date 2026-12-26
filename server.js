import express from 'express';
import http from 'node:http';
import crypto from 'node:crypto';
import { WebSocketServer } from 'ws';
import { all, get, run, balls, lastBall } from './db.js';
import { bowl, openOver } from './match.js';
import { answer, isAbusive, viewers } from './ai.js';

const SECRET = process.env.SECRET || crypto.randomBytes(32).toString('hex');
const sign = s => crypto.createHmac('sha256', SECRET).update(s).digest('base64url');
const hash = (pw, salt = crypto.randomBytes(16).toString('hex')) => `${salt}:${crypto.scryptSync(pw, salt, 32).toString('hex')}`;
const session = u => ({ user: { id: u.id, email: u.email, name: u.name, role: u.role },
  token: (p => `${p}.${sign(p)}`)(Buffer.from(JSON.stringify({ id: u.id, exp: Date.now() + 864e5 })).toString('base64url')) });
const addUser = (email, name, pw, role) => run('INSERT INTO users(email,name,hash,role) VALUES(?,?,?,?)', email, name, hash(pw), role);
const byEmail = e => get('SELECT * FROM users WHERE email=?', e);

const { ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
if (ADMIN_EMAIL && ADMIN_PASSWORD && !byEmail(ADMIN_EMAIL.toLowerCase())) addUser(ADMIN_EMAIL.toLowerCase(), 'Admin', ADMIN_PASSWORD, 'admin');

function auth(req, res, next) {
  const [p, sig = ''] = (req.headers.authorization || '').replace('Bearer ', '').split('.');
  if (p && sig.length === 43 && crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(sign(p)))) {
    const { id, exp } = JSON.parse(Buffer.from(p, 'base64url'));
    if (exp > Date.now() && (req.user = get('SELECT * FROM users WHERE id=?', id))) return next();
  }
  res.status(401).json({ error: 'Log in to continue' });
}
const fail = (res, code, error) => res.status(code).json({ error });

const app = express();
app.use(express.json({ limit: '10kb' }), express.static('public'));
app.get('/api/health', (req, res) => res.json({ status: 'ok' }));
app.post('/api/auth/signup', (req, res) => {
  const { email, password, name } = req.body || {};
  if (!/^\S+@\S+\.\S+$/.test(email) || String(password || '').length < 6 || !String(name || '').trim())
    return fail(res, 400, 'Enter a name, a valid email and a password of 6+ characters');
  if (byEmail(email.toLowerCase())) return fail(res, 409, 'That email already has an account');
  addUser(email.toLowerCase(), String(name).trim().slice(0, 30), String(password), 'fan');
  res.status(201).json(session(byEmail(email.toLowerCase())));
});
app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body || {};
  const u = byEmail(String(email || '').toLowerCase());
  if (!u || hash(String(password), u.hash.split(':')[0]) !== u.hash) return fail(res, 401, 'Wrong email or password');
  res.json(session(u));
});

app.get('/api/matches', (req, res) => {
  const last = lastBall();
  const start = last ? get('SELECT MIN(seq) s FROM balls WHERE game=? AND innings=?', last.game, last.innings).s : 1;
  res.json({ matches: [{ id: 'demo', title: 'Kovai Kings vs Madurai Mavericks', status: 'live',
    lastSeq: last?.seq ?? 0, inningsStart: start, open: openOver(last) }] });
});
app.param('id', (req, res, next, id) => id === 'demo' ? next() : fail(res, 404, 'Match not found'));
app.get('/api/matches/:id/balls', (req, res) => res.json({ balls: balls('seq>?', Number(req.query.since) || 0) }));
app.get('/api/matches/:id/leaderboard', (req, res) => res.json({ leaderboard: all(
  `SELECT u.id userId, u.name, SUM(p.points) points FROM predictions p JOIN users u ON u.id=p.user
   WHERE p.points IS NOT NULL GROUP BY u.id ORDER BY points DESC LIMIT 20`) }));

app.post('/api/matches/:id/predictions', auth, (req, res) => {
  const { innings, over, bucket } = req.body || {}, open = openOver();
  if (!['0-5','6-10','11+'].includes(bucket)) return fail(res, 400, 'Bucket must be 0-5, 6-10 or 11+');
  if (innings !== open.innings || over !== open.over) return fail(res, 409, `Locked. You can predict innings ${open.innings}, over ${open.over}`);
  try { run('INSERT INTO predictions VALUES(?,?,?,?,?,NULL)', req.user.id, open.game, innings, over, bucket); }
  catch { return fail(res, 409, 'You already predicted this over'); }
  res.status(201).json({ innings, over, bucket });
});

const sent = new Map();
app.post('/api/matches/:id/chat', auth, async (req, res) => {
  const now = Date.now(), recent = (sent.get(req.user.id) || []).filter(t => now - t < 10000);
  if (recent.length >= 5) return fail(res, 429, 'Slow down: 5 messages per 10 seconds');
  sent.set(req.user.id, [...recent, now]);
  const text = String(req.body?.text || '').trim().slice(0, 200);
  if (!text) return fail(res, 400, 'Type a message');
  if (await isAbusive(text)) return fail(res, 422, 'Message blocked by moderation');
  run('INSERT INTO chat(user,name,text,at) VALUES(?,?,?,?)', req.user.id, req.user.name, text, now);
  broadcast({ type: 'chat', name: req.user.name, text });
  res.status(201).json({ ok: true });
});
app.get('/api/matches/:id/chat', (req, res) => res.json({ messages: all('SELECT name,text FROM chat ORDER BY id DESC LIMIT 50').reverse() }));
app.post('/api/matches/:id/ask', auth, async (req, res) => {
  const q = String(req.body?.question || '').trim().slice(0, 200);
  if (!q) return fail(res, 400, 'Ask a question');
  res.json({ answer: await answer(q) });
});
app.post('/api/matches/:id/simulate', auth, (req, res) =>
  req.user.role === 'admin' ? res.json({ ball: bowl(broadcast) }) : fail(res, 403, 'Admins only'));

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });
viewers.count = () => wss.clients.size;
function broadcast(msg) {
  const data = JSON.stringify(msg);
  for (const ws of wss.clients) if (ws.readyState === 1) ws.send(data);
}
wss.on('connection', (ws, req) => {
  const q = new URL(req.url, 'http://x').searchParams;
  if (q.get('matchId') !== 'demo') return ws.close(1008, 'Unknown match');
  ws.on('error', () => {});
  // Synchronous replay: no live ball can slip in between these lines.
  if (q.has('since')) for (const b of balls('seq>?', Number(q.get('since')) || 0)) ws.send(JSON.stringify(b));
});

server.listen(process.env.PORT || 3000, () => console.log('Krikbuzz Live is running'));
setInterval(() => bowl(broadcast), 2500);
