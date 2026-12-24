# 2048

A tactile, offline-ready **2048** Progressive Web App deployed at **[2048.yoshiafk.dev](https://2048.yoshiafk.dev)**.

## Features

- **Classic & Daily Challenge Modes**
  - **Classic**: Endless 2048 gameplay with milestone charge refills (`256` -> +1 Undo, `512` -> +1 Swap, `1024` -> +1 Hammer, `2048` -> +1 to all).
  - **Daily Challenge**: Deterministic date-seeded board (`Mulberry32`) where every player gets the same puzzle each day. Reach **1024** to clear the daily puzzle (or **2048** for the Crown), maintain your daily streak, and share your emoji board.
- **Strategic Power-Ups**
  - **Undo (`Z`)**: Reverts the previous slide including score and RNG state.
  - **Swap (`X`)**: Trade any two tiles on the board to rescue trapped high tiles.
  - **Hammer (`C`)**: Shatter any single blocking tile with a ceramic particle burst.
- **True PWA & Tactile Craft**
  - Installable on iOS, Android, and desktop with offline-first Service Worker caching (`sw.js`) and full manifest (`manifest.webmanifest`).
  - Synthesized Web Audio API wooden/ceramic tile chimes (zero external audio files, works offline) and mobile haptic feedback.
  - Warm alabaster light mode and volcanic charcoal dark mode.

## Local Development & Tests

```bash
# Run engine unit tests
npm test

# Serve locally
npm run dev
```
