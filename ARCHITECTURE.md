# Architecture

```mermaid
flowchart LR
  Web[Web client] -->|REST| API[Express API]
  Web <-->|WebSocket /ws| Hub[WebSocket hub]
  Sim[Ball simulator, every 2.5 s] --> DB[(SQLite)]
  Sim --> Hub
  API --> DB
  API --> Hub
  API --> LLM[Groq LLM]
  Sim -.batched commentary.-> LLM
```

All server parts run in one Node process.

## Data model
| Table | Columns |
|---|---|
| users | id, email (unique), name, hash (scrypt with salt), role |
| balls | seq (primary key), game, innings, over, data (JSON: batter, bowler, runs, extra, wicket, score, commentary) |
| predictions | user, game, innings, over, bucket, points; unique per user and over |
| chat | id, user, name, text, at |

## How the key parts work
- **Replay:** on connect, balls after `since` are read and sent synchronously, so no live ball can arrive in between.
- **Locking:** only the next over that has not started accepts predictions.
- **Grounding:** the LLM classifies a question; code computes the answer from stored balls.
- **Non-blocking AI:** balls are broadcast first and commentary follows.

## Trade-offs
| Choice | Gain | Cost |
|---|---|---|
| SQLite | No separate database to run | One server writes; needs persistent disk |
| One process | Simple, ordered delivery | No horizontal scaling |
| Batched commentary | Fits a small LLM quota | Delayed, and some balls stay plain |
| Fixed question types | No invented numbers | Answers fewer questions |
| In-memory chat rate limit | Simple | Resets on restart |

## At 100,000 fans
WebSocket fan-out from one process breaks first. Next: several hubs with Redis pub/sub, one separate simulator, batched chat and Postgres.
