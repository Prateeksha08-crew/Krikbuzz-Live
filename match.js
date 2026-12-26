import { all, run, balls, lastBall } from './db.js';
import { aiLine } from './ai.js';
const TEAMS = [['Kovai Kings', ['Arun','Bala','Charan','Dev','Eshan','Farid','Gokul','Hari','Irfan','Jai','Kumar']],
  ['Madurai Mavericks', ['Lokesh','Mani','Naveen','Omkar','Pranav','Rahul','Sanjay','Tarun','Uday','Vikram','Yash']]];

export const bucketOf = r => r <= 5 ? '0-5' : r <= 10 ? '6-10' : '11+';
export function points(pick, runs) {
  const order = ['0-5','6-10','11+'], gap = Math.abs(order.indexOf(pick) - order.indexOf(bucketOf(runs)));
  return gap === 0 ? 10 : gap === 1 ? 3 : 0;
}
const inningsDone = b => b.score.wickets >= 10 || b.score.balls >= 120;

// The only over fans may predict: the next one that has not started (overs are 1-based).
export function openOver(b = lastBall()) {
  if (!b) return { game: 1, innings: 1, over: 1 };
  if (inningsDone(b)) return b.innings === 1 ? { game: b.game, innings: 2, over: 1 } : { game: b.game + 1, innings: 1, over: 1 };
  if (b.over < 20) return { game: b.game, innings: b.innings, over: b.over + 1 };
  return b.innings === 1 ? { game: b.game, innings: 2, over: 1 } : { game: b.game + 1, innings: 1, over: 1 };
}

export function bowl(broadcast) {
  const prev = lastBall();
  let game = prev?.game ?? 1, innings = prev?.innings ?? 1, s = prev?.score;
  if (!prev || inningsDone(prev)) {
    if (prev) { innings = prev.innings === 1 ? 2 : 1; if (innings === 1) game++; }
    s = { runs: 0, wickets: 0, balls: 0 };
  }
  const [team, players] = TEAMS[innings - 1], bowlers = TEAMS[2 - innings][1];
  const over = Math.floor(s.balls / 6) + 1;
  // Batters on strike and at the other end carry over from the previous ball.
  let [striker, other] = s.balls === 0 && (!prev || inningsDone(prev)) ? [players[0], players[1]] : prev.next;
  const r = Math.random();
  const extra = r < 0.03 ? 'wd' : r < 0.05 ? 'nb' : null;
  const wicket = !extra && r > 0.95;
  const off = wicket || extra === 'wd' ? 0 : [0,0,0,1,1,1,1,2,2,3,4,4,6][Math.floor(Math.random() * 13)];
  const runs = off + (extra ? 1 : 0);
  const score = { runs: s.runs + runs, wickets: s.wickets + (wicket ? 1 : 0), balls: s.balls + (extra ? 0 : 1) };
  const batter = striker, bowler = bowlers[10 - ((over - 1) % 5)];
  if (wicket) striker = players[score.wickets + 1] ?? striker;
  if (off % 2) [striker, other] = [other, striker];
  if (!extra && score.balls % 6 === 0) [striker, other] = [other, striker];
  const seq = (prev?.seq ?? 0) + 1;
  const what = wicket ? 'OUT!' : extra === 'wd' ? 'Wide.' : `${off} run${off === 1 ? '' : 's'}${extra ? ' off a no-ball' : ''}.`;
  const ball = { type: 'ball', seq, game, innings, over, ball: score.balls - (over - 1) * 6, team, batter, bowler,
    batterRuns: off, runs, extra, wicket, score, next: [striker, other], commentary: `${bowler} to ${batter}: ${what}` };
  run('INSERT INTO balls VALUES(?,?,?,?,?)', seq, game, innings, over, JSON.stringify(ball));
  broadcast(ball);

  if ((!extra && score.balls % 6 === 0) || inningsDone(ball)) {
    const total = balls('game=? AND innings=? AND over=?', game, innings, over).reduce((n, b) => n + b.runs, 0);
    for (const p of all('SELECT rowid id,bucket FROM predictions WHERE game=? AND innings=? AND over=?', game, innings, over))
      run('UPDATE predictions SET points=? WHERE rowid=?', points(p.bucket, total), p.id);
    broadcast({ type: 'leaderboard' });
  }
  // Commentary runs after the broadcast, so a slow LLM never delays the score.
  aiLine(ball).then(text => {
    if (!text) return;
    run('UPDATE balls SET data=? WHERE seq=?', JSON.stringify({ ...ball, commentary: text }), seq);
    broadcast({ type: 'commentary', seq, text });
  });
  return ball;
}
