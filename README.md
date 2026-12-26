# Krikbuzz Live

A real-time cricket match centre with a looping demo match.

**Live:** https://krikbuzz-production-b9af9445.up.railway.app

## Features
- Sign up and log in, with `fan` and `admin` roles checked on the server
- Live scoreboard and ball-by-ball feed over WebSocket
- "While you were away" summary after reconnecting
- Next-over predictions with a leaderboard
- Fan chat with a rate limit (5 messages per 10 seconds) and moderation
- AI commentary and "Ask the match"

## Run locally
Needs Node 24.

```
npm install
npm test
npm start
```

Open http://localhost:3000.

## Settings (environment variables)
| Name | Purpose |
|---|---|
| `SECRET` | Signs login tokens |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Creates the admin account |
| `LLM_KEY`, `LLM_MODEL` | Groq API key and model |
| `LLM_URL` | Optional, another OpenAI-compatible endpoint |
| `LLM_DAILY_COMMENTARY` | Optional, commentary requests per day (default 70) |
| `DB_PATH` | SQLite file, on persistent storage when deployed |
| `PORT` | Optional, default 3000 |

## API
| Method and path | Purpose |
|---|---|
| `GET /api/health` | Health check |
| `POST /api/auth/signup`, `POST /api/auth/login` | Get a bearer token |
| `GET /api/matches` | List matches |
| `GET /api/matches/:id/balls?since=<seq>` | Balls after `seq` |
| `POST /api/matches/:id/predictions` | Predict the next over (login) |
| `GET /api/matches/:id/leaderboard` | Leaderboard |
| `GET`, `POST /api/matches/:id/chat` | Read chat, send a message (login to send) |
| `POST /api/matches/:id/ask` | Ask a question (login) |
| `POST /api/matches/:id/simulate` | Bowl one ball (admin) |
| `WS /ws?matchId=demo&since=<seq>` | Live balls, with replay |

## Design
- `server.js`: API, auth and WebSocket hub
- `match.js`: ball simulator and prediction scoring
- `ai.js`: commentary, questions and moderation
- `db.js`: SQLite storage

**Missed balls:** every ball is stored with a sequence number. The server replays newer balls before sending live ones.

**Grounded answers:** the AI only picks the question type. Code calculates the numbers. Commentary containing digits is discarded.

## Limitations
- AI commentary is batched every 30 seconds, only while someone is connected. When the free quota runs out, balls keep plain commentary and moderation uses the word list.
- One server instance. At 100,000 fans, WebSocket fan-out breaks first; the next step is several hubs with Redis pub/sub, batched chat and Postgres.
- Tests cover prediction scoring, over locking and the empty-data answer. There are no full API contract tests.
- Redis scaling, the innings summary and bonus features are not built.
