-- Neon Serverless Postgres schema for 2048 Battle Arena
-- Automatically bootstrapped by api/battle.js on first request.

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
