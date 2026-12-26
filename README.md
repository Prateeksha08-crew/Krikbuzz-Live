# Krikbuzz Live

## Run it
1. Install Node 24, then `npm install`.
2. Set environment variables: `SECRET` (long random text), `ADMIN_EMAIL`, `ADMIN_PASSWORD`,
   `LLM_KEY` and `LLM_MODEL` (from console.groq.com). Optional: `LLM_URL`, `DB_PATH`, `PORT`.
3. `npm start`, then open http://localhost:3000. `npm test` runs the tests.

## Deploy (Render, Railway or similar)
Build `npm install`, start `npm start`, add the variables above.
Put `DB_PATH` on a persistent disk, or data is lost on restart. Avoid plans that sleep.

## How it works
- **Missed balls:** every ball is stored with `seq`. On reconnect the client sends its last `seq`;
  the server replays newer balls synchronously before any live ball can be sent.
- **No invented stats:** the LLM only classifies a question. Code calculates every number.
  AI commentary containing digits is discarded.
- **Catch-up card:** a returning fan sees "While you were away" with runs and wickets.
- **At 100,000 fans:** one Node process fanning out sockets breaks first, then chat volume and
  SQLite writes. Next step: several WebSocket hubs with Redis pub/sub, batched chat, Postgres.

## Not built
Redis scaling, innings summary, bonus features.
