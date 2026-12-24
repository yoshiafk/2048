-- Neon Serverless Postgres schema for 2048 Battle Arena & Quest Progression
-- Automatically bootstrapped by api/battle.js and api/profile.js on first request.

CREATE TABLE IF NOT EXISTS battle_rooms (
  code         TEXT PRIMARY KEY,
  seed         BIGINT NOT NULL,
  host_name    TEXT NOT NULL,
  guest_name   TEXT,
  offer_json   JSONB,
  answer_json  JSONB,
  host_state   JSONB,
  guest_state  JSONB,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_battle_rooms_updated_at
  ON battle_rooms (updated_at);

CREATE TABLE IF NOT EXISTS player_profiles (
  player_id        TEXT PRIMARY KEY,
  sync_code        TEXT UNIQUE NOT NULL,
  nickname         TEXT NOT NULL DEFAULT 'Player',
  xp               INTEGER NOT NULL DEFAULT 0,
  level            INTEGER NOT NULL DEFAULT 1,
  shards           INTEGER NOT NULL DEFAULT 0,
  upgrades         JSONB NOT NULL DEFAULT '{"power":0,"fortune":0,"kit":0,"ward":0}',
  unlocked_relics  JSONB NOT NULL DEFAULT '[]',
  stats            JSONB NOT NULL DEFAULT '{"classicBest":0,"dailyStreak":0,"battleWins":0,"bestFloor":0,"runsPlayed":0}',
  save_version     INTEGER NOT NULL DEFAULT 1,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_player_profiles_sync_code
  ON player_profiles (sync_code);

CREATE TABLE IF NOT EXISTS quest_runs (
  player_id   TEXT PRIMARY KEY REFERENCES player_profiles(player_id) ON DELETE CASCADE,
  run_state   JSONB NOT NULL,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
