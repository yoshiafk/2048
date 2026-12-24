# 2048

A tactile, offline-ready **2048** Progressive Web App & **1v1 Battle Arena** deployed at **[2048.yoshiafk.dev](https://2048.yoshiafk.dev)**.

## Features

- **Classic Mode**: Endless 2048 with milestone power-up refills (`256` -> +1 Undo, `512` -> +1 Swap, `1024` -> +1 Hammer, `2048` -> +1 to all).
- **Daily Challenge**: Deterministic date-seeded board (`Mulberry32`) with `1024` Daily Clear, `2048` Crown, daily streak tracking, and a Wordle-style emoji share card.
- **Battle 1v1 Arena**:
  - Play live 1v1 rooms with a 4-letter code / invite link (`?battle=XXXX`) over WebRTC P2P DataChannels with automatic serverless HTTP relay fallback, or fight a 3-tier AI Rival offline.
  - Chain combos and big joins to launch **❄️ Freeze** and **🪨 Stone Blocker** attacks; land any merge during the incoming warning bar to **🛡️ Block** attacks!
- **Strategic Power-Ups**: **Undo (`Z`)**, **Swap (`X`)**, and **Hammer (`C`)** (smashes tiles/stones and melts ice off Frozen tiles).
- **Pre-Rendered 8-Bit Chiptune Audio & Tactile VFX**: Retro NES PCM audio buffers (with iOS `audioSession` playback mode), multi-merge energy arcs, shockwave rings, directional squash-and-stretch, and streak chains.

## Serverless Storage (Neon Postgres)

[`api/battle.js`](api/battle.js) uses **Neon Serverless Postgres** (`@neondatabase/serverless`) via `DATABASE_URL` (or `POSTGRES_URL`) and automatically initializes the `battle_rooms` table from [`db/schema.sql`](db/schema.sql) on first request.

Check active storage mode at `/api/battle?action=health`.

## Local Development & Tests

```bash
# Run engine unit tests
npm test

# Serve locally
npm run dev
```
