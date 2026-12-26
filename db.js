import { DatabaseSync } from 'node:sqlite';
const db = new DatabaseSync(process.env.DB_PATH || 'krikbuzz.db');
db.exec(`
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, email TEXT UNIQUE, name TEXT, hash TEXT, role TEXT);
CREATE TABLE IF NOT EXISTS balls(seq INTEGER PRIMARY KEY, game INT, innings INT, over INT, data TEXT);
CREATE TABLE IF NOT EXISTS predictions(user INT, game INT, innings INT, over INT, bucket TEXT, points INT,
  UNIQUE(user,game,innings,over));
CREATE TABLE IF NOT EXISTS chat(id INTEGER PRIMARY KEY, user INT, name TEXT, text TEXT, at INT);`);
export const all = (sql, ...a) => db.prepare(sql).all(...a);
export const get = (sql, ...a) => db.prepare(sql).get(...a);
export const run = (sql, ...a) => db.prepare(sql).run(...a);
export const balls = (where, ...a) => all(`SELECT data FROM balls WHERE ${where} ORDER BY seq`, ...a).map(r => JSON.parse(r.data));
export const lastBall = () => balls('seq=(SELECT MAX(seq) FROM balls)')[0];
