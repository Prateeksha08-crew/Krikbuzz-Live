import test from 'node:test';
import assert from 'node:assert';
process.env.DB_PATH = ':memory:';
const { points, openOver } = await import('../match.js');
const { answer } = await import('../ai.js');

test('prediction scoring', () => {
  assert.equal(points('0-5', 5), 10);
  assert.equal(points('6-10', 11), 3);
  assert.equal(points('0-5', 11), 0);
});
test('over locking moves on', () => {
  assert.deepEqual(openOver({ game: 1, innings: 1, over: 3, score: { wickets: 0, balls: 13 } }), { game: 1, innings: 1, over: 4 });
  assert.equal(openOver({ game: 1, innings: 1, over: 20, score: { wickets: 2, balls: 115 } }).innings, 2);
});
test('no invented answers without data', async () => {
  assert.match(await answer('who is the top scorer?'), /No balls/);
});
