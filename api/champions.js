import { neon } from '@neondatabase/serverless';

const VALID_TITLES = new Set([
  'auto',
  'slimebreaker',
  'frostbane',
  'stonebreaker',
  'iron_breaker',
  'dragonslayer',
  'void_walker',
  'apex_forger'
]);

const VALID_CRESTS = new Set(['slime', 'frost', 'golem', 'sentinel', 'dragon', 'ascended']);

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
    CREATE TABLE IF NOT EXISTS hall_of_fame (
      player_id       TEXT PRIMARY KEY,
      nickname        TEXT NOT NULL DEFAULT 'Player',
      title_id        TEXT NOT NULL DEFAULT 'dragonslayer',
      crest_archetype TEXT NOT NULL DEFAULT 'dragon',
      best_floor      INTEGER NOT NULL DEFAULT 5,
      best_ascension  INTEGER NOT NULL DEFAULT 0,
      max_tile        INTEGER NOT NULL DEFAULT 256,
      hero_level      INTEGER NOT NULL DEFAULT 1,
      updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
  await sql`
    CREATE INDEX IF NOT EXISTS idx_hall_of_fame_rank
      ON hall_of_fame (best_ascension DESC, best_floor DESC, max_tile DESC, updated_at ASC)
  `;
  _schemaReady = true;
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

function formatRow(row) {
  return {
    playerId: row.player_id,
    nickname: row.nickname,
    titleId: VALID_TITLES.has(row.title_id) ? row.title_id : 'dragonslayer',
    crestArchetype: VALID_CRESTS.has(row.crest_archetype) ? row.crest_archetype : 'dragon',
    bestFloor: Math.max(5, Number(row.best_floor) || 5),
    bestAscension: Math.max(0, Math.min(5, Number(row.best_ascension) || 0)),
    maxTile: Math.max(64, Number(row.max_tile) || 256),
    heroLevel: Math.max(1, Number(row.hero_level) || 1),
    updatedAt: row.updated_at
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

async function fetchTopChampions(sql, limit = 25) {
  const rows = await sql`
    SELECT player_id, nickname, title_id, crest_archetype,
           best_floor, best_ascension, max_tile, hero_level, updated_at
    FROM hall_of_fame
    ORDER BY best_ascension DESC, best_floor DESC, max_tile DESC, updated_at ASC
    LIMIT ${limit}
  `;
  return rows.map(formatRow);
}

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const limit = Math.max(5, Math.min(50, Number(searchParams.get('limit')) || 25));
    const sql = getSql();
    await ensureSchema(sql);

    const champions = await fetchTopChampions(sql, limit);
    return jsonResponse({ ok: true, champions });
  } catch (err) {
    return jsonResponse(
      { error: 'Hall of Fame unavailable', detail: String(err?.message || err) },
      500
    );
  }
}

export async function POST(request) {
  try {
    const body = await request.json();
    const action = body?.action;
    if (action !== 'claim') {
      return jsonResponse({ error: 'Unknown action' }, 400);
    }

    const playerId = sanitizePlayerId(body?.playerId);
    if (!playerId) {
      return jsonResponse({ error: 'Invalid playerId' }, 400);
    }

    const sql = getSql();
    await ensureSchema(sql);

    // Cross-check player_profiles if available so stats stay authentic
    let verifiedFloor = Math.max(0, Math.min(99, Math.floor(Number(body?.bestFloor) || 0)));
    let verifiedAsc = Math.max(0, Math.min(5, Math.floor(Number(body?.bestAscension) || 0)));
    let verifiedLevel = Math.max(1, Math.min(99, Math.floor(Number(body?.heroLevel) || 1)));
    let verifiedMaxTile = Math.max(64, Math.min(65536, Math.floor(Number(body?.maxTile) || 256)));

    try {
      const prof = await sql`
        SELECT level, stats FROM player_profiles WHERE player_id = ${playerId} LIMIT 1
      `;
      if (prof.length > 0) {
        const st = prof[0].stats || {};
        verifiedFloor = Math.max(verifiedFloor, Number(st.bestFloor) || 0);
        verifiedAsc = Math.max(verifiedAsc, Math.min(5, Number(st.bestAscension) || 0));
        verifiedLevel = Math.max(verifiedLevel, Number(prof[0].level) || 1);
        verifiedMaxTile = Math.max(verifiedMaxTile, Number(st.maxTile) || 0);
      }
    } catch {
      // Allow claim even if player_profiles table was not queried
    }

    if (verifiedFloor < 5) {
      return jsonResponse(
        { error: 'Clear Floor 5 (2048 Dragon) in Quest mode to enter the Hall of Fame.' },
        403
      );
    }

    const nickname = sanitizeName(body?.nickname);
    const titleId = VALID_TITLES.has(body?.titleId) ? body.titleId : 'dragonslayer';
    const crest = VALID_CRESTS.has(body?.crestArchetype) ? body.crestArchetype : 'dragon';

    await sql`
      INSERT INTO hall_of_fame (
        player_id, nickname, title_id, crest_archetype,
        best_floor, best_ascension, max_tile, hero_level, updated_at
      )
      VALUES (
        ${playerId}, ${nickname}, ${titleId}, ${crest},
        ${verifiedFloor}, ${verifiedAsc}, ${verifiedMaxTile}, ${verifiedLevel}, NOW()
      )
      ON CONFLICT (player_id) DO UPDATE SET
        nickname = EXCLUDED.nickname,
        title_id = EXCLUDED.title_id,
        crest_archetype = EXCLUDED.crest_archetype,
        best_floor = GREATEST(hall_of_fame.best_floor, EXCLUDED.best_floor),
        best_ascension = GREATEST(hall_of_fame.best_ascension, EXCLUDED.best_ascension),
        max_tile = GREATEST(hall_of_fame.max_tile, EXCLUDED.max_tile),
        hero_level = GREATEST(hall_of_fame.hero_level, EXCLUDED.hero_level),
        updated_at = NOW()
    `;

    const champions = await fetchTopChampions(sql, 25);
    return jsonResponse({ ok: true, champions });
  } catch (err) {
    return jsonResponse(
      { error: 'Could not update Hall of Fame', detail: String(err?.message || err) },
      500
    );
  }
}
