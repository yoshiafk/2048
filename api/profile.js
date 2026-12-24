import { neon } from '@neondatabase/serverless';

const SYNC_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

let _sql = null;
let _schemaReady = false;

function getSql() {
  const url = process.env.DATABASE_URL || process.env.POSTGRES_URL || null;
  if (!url) {
    throw new Error('DATABASE_URL is not configured for Neon Postgres');
  }
  if (!_sql) {
    _sql = neon(url);
  }
  return _sql;
}

async function ensureSchema(sql) {
  if (_schemaReady) return;
  await sql`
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
    )
  `;
  await sql`
    CREATE INDEX IF NOT EXISTS idx_player_profiles_sync_code
      ON player_profiles (sync_code)
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS quest_runs (
      player_id   TEXT PRIMARY KEY REFERENCES player_profiles(player_id) ON DELETE CASCADE,
      run_state   JSONB NOT NULL,
      updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
  await sql`
    ALTER TABLE player_profiles
      ADD COLUMN IF NOT EXISTS cosmetics JSONB NOT NULL DEFAULT '{"skin":"default","soundPack":"classic","titleId":"auto"}'
  `;
  _schemaReady = true;
}

function generateSyncCode() {
  const part = () => {
    let s = '';
    for (let i = 0; i < 4; i++) {
      s += SYNC_ALPHABET[Math.floor(Math.random() * SYNC_ALPHABET.length)];
    }
    return s;
  };
  return `${part()}-${part()}`;
}

function normalizeSyncCode(raw) {
  const clean = String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
  if (clean.length !== 8) return null;
  return `${clean.slice(0, 4)}-${clean.slice(4)}`;
}

function sanitizePlayerId(raw) {
  const clean = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, 64);
  return clean.length >= 8 ? clean : null;
}

function sanitizeName(raw) {
  return String(raw || '').trim().slice(0, 16) || 'Player';
}

function sanitizeUpgrades(raw) {
  const clamp = (v) => Math.max(0, Math.min(10, Math.floor(Number(v) || 0)));
  return {
    power: clamp(raw?.power),
    fortune: clamp(raw?.fortune),
    kit: clamp(raw?.kit),
    ward: clamp(raw?.ward)
  };
}

function sanitizeBossKills(raw) {
  const keys = ['slime', 'frost', 'golem', 'sentinel', 'dragon', 'ascended'];
  const out = {};
  for (const k of keys) {
    const val = Math.max(0, Math.floor(Number(raw?.[k]) || 0));
    if (val > 0) out[k] = val;
  }
  return out;
}

function sanitizeStats(raw) {
  const pos = (v) => Math.max(0, Math.floor(Number(v) || 0));
  return {
    classicBest: pos(raw?.classicBest),
    dailyStreak: pos(raw?.dailyStreak),
    battleWins: pos(raw?.battleWins),
    bestFloor: pos(raw?.bestFloor),
    runsPlayed: pos(raw?.runsPlayed),
    bestAscension: Math.min(5, pos(raw?.bestAscension)),
    maxTile: Math.min(65536, pos(raw?.maxTile)),
    bossKills: sanitizeBossKills(raw?.bossKills)
  };
}

function sanitizeCosmetics(raw) {
  const validSkins = new Set(['default', 'frost', 'ember', 'void']);
  const validPacks = new Set(['classic', 'gameboy', 'arcade', 'chimes']);
  const validTitles = new Set([
    'auto',
    'slimebreaker',
    'frostbane',
    'stonebreaker',
    'iron_breaker',
    'dragonslayer',
    'void_walker',
    'apex_forger'
  ]);
  return {
    skin: validSkins.has(raw?.skin) ? raw.skin : 'default',
    soundPack: validPacks.has(raw?.soundPack) ? raw.soundPack : 'classic',
    titleId: validTitles.has(raw?.titleId) ? raw.titleId : 'auto'
  };
}

function formatProfileRow(row) {
  return {
    playerId: row.player_id,
    syncCode: row.sync_code,
    nickname: row.nickname,
    xp: Number(row.xp) || 0,
    level: Math.max(1, Number(row.level) || 1),
    shards: Math.max(0, Number(row.shards) || 0),
    upgrades: sanitizeUpgrades(row.upgrades),
    unlockedRelics: Array.isArray(row.unlocked_relics) ? row.unlocked_relics : [],
    stats: sanitizeStats(row.stats),
    cosmetics: sanitizeCosmetics(row.cosmetics),
    saveVersion: Math.max(1, Number(row.save_version) || 1)
  };
}

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store, max-age=0'
    }
  });
}

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const action = searchParams.get('action');
    const sql = getSql();
    await ensureSchema(sql);

    if (action === 'health') {
      return jsonResponse({ ok: true, storage: 'neon', feature: 'profile-progression' });
    }

    return jsonResponse({ error: 'Unknown action' }, 400);
  } catch (err) {
    return jsonResponse(
      { error: 'Profile database unavailable', detail: String(err?.message || err) },
      500
    );
  }
}

export async function POST(request) {
  try {
    const body = await request.json();
    const action = body?.action;
    const sql = getSql();
    await ensureSchema(sql);

    // 1. Bootstrap or fetch cloud profile for an anonymous device playerId
    if (action === 'bootstrap') {
      const playerId = sanitizePlayerId(body?.playerId);
      if (!playerId) return jsonResponse({ error: 'Invalid playerId' }, 400);

      const existing = await sql`
        SELECT * FROM player_profiles WHERE player_id = ${playerId} LIMIT 1
      `;

      if (existing.length > 0) {
        const runRows = await sql`
          SELECT run_state FROM quest_runs WHERE player_id = ${playerId} LIMIT 1
        `;
        return jsonResponse({
          ok: true,
          profile: formatProfileRow(existing[0]),
          activeRun: runRows[0]?.run_state || null
        });
      }

      // Create new zero-friction profile from local seed
      const local = body?.localProfile || {};
      const nickname = sanitizeName(local.nickname || body?.nickname);
      const xp = Math.max(0, Math.floor(Number(local.xp) || 0));
      const level = Math.max(1, Math.floor(Number(local.level) || 1));
      const shards = Math.max(0, Math.floor(Number(local.shards) || 0));
      const upgrades = sanitizeUpgrades(local.upgrades);
      const unlockedRelics = Array.isArray(local.unlockedRelics)
        ? local.unlockedRelics.slice(0, 32)
        : [];
      const stats = sanitizeStats(local.stats);
      const cosmetics = sanitizeCosmetics(local.cosmetics);
      const saveVersion = Math.max(1, Math.floor(Number(local.saveVersion) || 1));

      let syncCode = generateSyncCode();
      for (let attempt = 0; attempt < 4; attempt++) {
        const dup = await sql`SELECT 1 FROM player_profiles WHERE sync_code = ${syncCode} LIMIT 1`;
        if (dup.length === 0) break;
        syncCode = generateSyncCode();
      }

      const inserted = await sql`
        INSERT INTO player_profiles (
          player_id, sync_code, nickname, xp, level, shards,
          upgrades, unlocked_relics, stats, cosmetics, save_version, created_at, updated_at
        )
        VALUES (
          ${playerId}, ${syncCode}, ${nickname}, ${xp}, ${level}, ${shards},
          ${JSON.stringify(upgrades)}::jsonb,
          ${JSON.stringify(unlockedRelics)}::jsonb,
          ${JSON.stringify(stats)}::jsonb,
          ${JSON.stringify(cosmetics)}::jsonb,
          ${saveVersion}, NOW(), NOW()
        )
        ON CONFLICT (player_id) DO UPDATE SET updated_at = NOW()
        RETURNING *
      `;

      return jsonResponse({
        ok: true,
        profile: formatProfileRow(inserted[0]),
        activeRun: null
      });
    }

    // 2. Sync permanent progression + active Quest run snapshot to Neon
    if (action === 'sync') {
      const playerId = sanitizePlayerId(body?.playerId);
      if (!playerId) return jsonResponse({ error: 'Invalid playerId' }, 400);

      const p = body?.profile || {};
      const nickname = sanitizeName(p.nickname);
      const xp = Math.max(0, Math.floor(Number(p.xp) || 0));
      const level = Math.max(1, Math.floor(Number(p.level) || 1));
      const shards = Math.max(0, Math.floor(Number(p.shards) || 0));
      const upgrades = sanitizeUpgrades(p.upgrades);
      const unlockedRelics = Array.isArray(p.unlockedRelics)
        ? p.unlockedRelics.slice(0, 32)
        : [];
      const stats = sanitizeStats(p.stats);
      const cosmetics = sanitizeCosmetics(p.cosmetics);
      const saveVersion = Math.max(1, Math.floor(Number(p.saveVersion) || 1));

      const syncCode = normalizeSyncCode(p.syncCode) || generateSyncCode();

      const rows = await sql`
        INSERT INTO player_profiles (
          player_id, sync_code, nickname, xp, level, shards,
          upgrades, unlocked_relics, stats, cosmetics, save_version, created_at, updated_at
        )
        VALUES (
          ${playerId}, ${syncCode}, ${nickname}, ${xp}, ${level}, ${shards},
          ${JSON.stringify(upgrades)}::jsonb,
          ${JSON.stringify(unlockedRelics)}::jsonb,
          ${JSON.stringify(stats)}::jsonb,
          ${JSON.stringify(cosmetics)}::jsonb,
          ${saveVersion}, NOW(), NOW()
        )
        ON CONFLICT (player_id) DO UPDATE SET
          nickname = EXCLUDED.nickname,
          xp = GREATEST(player_profiles.xp, EXCLUDED.xp),
          level = GREATEST(player_profiles.level, EXCLUDED.level),
          shards = CASE
            WHEN EXCLUDED.save_version >= player_profiles.save_version THEN EXCLUDED.shards
            ELSE player_profiles.shards
          END,
          upgrades = CASE
            WHEN EXCLUDED.save_version >= player_profiles.save_version THEN EXCLUDED.upgrades
            ELSE player_profiles.upgrades
          END,
          unlocked_relics = CASE
            WHEN EXCLUDED.save_version >= player_profiles.save_version THEN EXCLUDED.unlocked_relics
            ELSE player_profiles.unlocked_relics
          END,
          stats = EXCLUDED.stats,
          cosmetics = CASE
            WHEN EXCLUDED.save_version >= player_profiles.save_version THEN EXCLUDED.cosmetics
            ELSE player_profiles.cosmetics
          END,
          save_version = GREATEST(player_profiles.save_version, EXCLUDED.save_version),
          updated_at = NOW()
        RETURNING *
      `;

      // Sync or clear active Quest run snapshot
      if (body?.activeRun === null) {
        await sql`DELETE FROM quest_runs WHERE player_id = ${playerId}`;
      } else if (body?.activeRun && typeof body.activeRun === 'object') {
        await sql`
          INSERT INTO quest_runs (player_id, run_state, updated_at)
          VALUES (${playerId}, ${JSON.stringify(body.activeRun)}::jsonb, NOW())
          ON CONFLICT (player_id) DO UPDATE SET
            run_state = EXCLUDED.run_state,
            updated_at = NOW()
        `;
      }

      return jsonResponse({
        ok: true,
        profile: formatProfileRow(rows[0])
      });
    }

    // 3. Link another device via human-friendly XXXX-XXXX Sync Code
    if (action === 'link') {
      const code = normalizeSyncCode(body?.syncCode);
      if (!code) {
        return jsonResponse({ error: 'Enter a valid 8-character Sync Code (e.g. K7M2-9P4Q)' }, 400);
      }

      const rows = await sql`
        SELECT * FROM player_profiles WHERE sync_code = ${code} LIMIT 1
      `;
      if (rows.length === 0) {
        return jsonResponse({ error: 'Sync Code not found' }, 404);
      }

      const profile = formatProfileRow(rows[0]);
      const runRows = await sql`
        SELECT run_state FROM quest_runs WHERE player_id = ${profile.playerId} LIMIT 1
      `;

      return jsonResponse({
        ok: true,
        profile,
        activeRun: runRows[0]?.run_state || null
      });
    }

    return jsonResponse({ error: 'Unknown action' }, 400);
  } catch (err) {
    return jsonResponse(
      { error: 'Cloud save failed', detail: String(err?.message || err) },
      500
    );
  }
}
