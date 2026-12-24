import { neon } from '@neondatabase/serverless';
import { get as blobGet, put as blobPut } from '@vercel/blob';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_TTL_MS = 2 * 60 * 60 * 1000;

let _sql = null;
let _schemaReady = false;

function getDatabaseUrl() {
  return process.env.DATABASE_URL || process.env.POSTGRES_URL || null;
}

/**
 * Lazy Neon Serverless client initialization (safe at build time).
 */
function getSql() {
  const url = getDatabaseUrl();
  if (!url) return null;
  if (!_sql) {
    _sql = neon(url);
  }
  return _sql;
}

async function ensureSchema(sql) {
  if (_schemaReady) return;
  await sql`
    CREATE TABLE IF NOT EXISTS battle_rooms (
      code        TEXT PRIMARY KEY,
      seed        BIGINT NOT NULL,
      host_name   TEXT NOT NULL,
      guest_name  TEXT,
      offer_json  JSONB,
      answer_json JSONB,
      host_state  JSONB,
      guest_state JSONB,
      created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
  await sql`
    CREATE INDEX IF NOT EXISTS idx_battle_rooms_updated_at
      ON battle_rooms (updated_at)
  `;
  _schemaReady = true;
}

function generateRoomCode() {
  let out = '';
  for (let i = 0; i < 4; i++) {
    out += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return out;
}

function sanitizeCode(raw) {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);
}

function sanitizeName(raw, fallback = 'Player') {
  const clean = String(raw || '').trim().slice(0, 16);
  return clean || fallback;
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

// ============================================================================
// Neon Serverless Postgres Storage Adapter (Primary)
// ============================================================================

async function neonCreateRoom(sql, { code, seed, hostName, offer }) {
  await ensureSchema(sql);
  // Prune expired rooms (> 2h old) opportunistically
  await sql`DELETE FROM battle_rooms WHERE updated_at < NOW() - INTERVAL '2 hours'`;
  await sql`
    INSERT INTO battle_rooms (code, seed, host_name, offer_json, created_at, updated_at)
    VALUES (${code}, ${seed}, ${hostName}, ${offer ? JSON.stringify(offer) : null}::jsonb, NOW(), NOW())
    ON CONFLICT (code) DO UPDATE SET
      seed = EXCLUDED.seed,
      host_name = EXCLUDED.host_name,
      guest_name = NULL,
      offer_json = EXCLUDED.offer_json,
      answer_json = NULL,
      host_state = NULL,
      guest_state = NULL,
      created_at = NOW(),
      updated_at = NOW()
  `;
}

async function neonGetOffer(sql, code) {
  await ensureSchema(sql);
  const rows = await sql`
    SELECT code, seed, host_name, offer_json, EXTRACT(EPOCH FROM created_at) * 1000 AS created_ms
    FROM battle_rooms
    WHERE code = ${code}
      AND updated_at >= NOW() - INTERVAL '2 hours'
    LIMIT 1
  `;
  const row = rows[0];
  if (!row) return null;
  return {
    code: row.code,
    seed: Number(row.seed),
    hostName: row.host_name,
    offer: row.offer_json,
    createdAt: Math.round(Number(row.created_ms))
  };
}

async function neonSaveAnswer(sql, { code, guestName, answer }) {
  await ensureSchema(sql);
  const rows = await sql`
    UPDATE battle_rooms
    SET guest_name = ${guestName},
        answer_json = ${answer ? JSON.stringify(answer) : null}::jsonb,
        updated_at = NOW()
    WHERE code = ${code}
    RETURNING code
  `;
  return rows.length > 0;
}

async function neonGetAnswer(sql, code) {
  await ensureSchema(sql);
  const rows = await sql`
    SELECT code, guest_name, answer_json
    FROM battle_rooms
    WHERE code = ${code}
    LIMIT 1
  `;
  const row = rows[0];
  if (!row || (!row.guest_name && !row.answer_json)) {
    return { ready: false };
  }
  return {
    ready: true,
    code: row.code,
    guestName: row.guest_name,
    answer: row.answer_json
  };
}

async function neonSyncState(sql, { code, role, state }) {
  await ensureSchema(sql);
  const payload = JSON.stringify({ ...state, ts: Date.now() });
  if (role === 'host') {
    await sql`
      UPDATE battle_rooms
      SET host_state = ${payload}::jsonb, updated_at = NOW()
      WHERE code = ${code}
    `;
  } else {
    await sql`
      UPDATE battle_rooms
      SET guest_state = ${payload}::jsonb, updated_at = NOW()
      WHERE code = ${code}
    `;
  }
}

async function neonPollState(sql, { code, peer }) {
  await ensureSchema(sql);
  const rows =
    peer === 'host'
      ? await sql`SELECT host_state AS state FROM battle_rooms WHERE code = ${code} LIMIT 1`
      : await sql`SELECT guest_state AS state FROM battle_rooms WHERE code = ${code} LIMIT 1`;
  return rows[0]?.state || null;
}

// ============================================================================
// Temporary Blob Fallback (only used until Neon DATABASE_URL is connected)
// ============================================================================

async function blobReadJson(pathname) {
  const result = await blobGet(pathname, { access: 'private', useCache: false });
  if (!result || result.statusCode !== 200 || !result.stream) return null;
  try {
    return JSON.parse(await new Response(result.stream).text());
  } catch {
    return null;
  }
}

async function blobWriteJson(pathname, payload) {
  await blobPut(pathname, JSON.stringify(payload), {
    access: 'private',
    allowOverwrite: true,
    addRandomSuffix: false,
    contentType: 'application/json'
  });
}

// ============================================================================
// HTTP Handlers
// ============================================================================

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const action = searchParams.get('action');
    const sql = getSql();

    if (action === 'health') {
      if (sql) {
        await ensureSchema(sql);
        return jsonResponse({ ok: true, storage: 'neon' });
      }
      if (process.env.BLOB_READ_WRITE_TOKEN) {
        return jsonResponse({ ok: true, storage: 'blob-fallback' });
      }
      return jsonResponse({ ok: false, storage: 'unconfigured' }, 503);
    }

    const code = sanitizeCode(searchParams.get('code'));
    if (!code || code.length < 4) {
      return jsonResponse({ error: 'Invalid room code' }, 400);
    }

    if (action === 'offer') {
      if (sql) {
        const data = await neonGetOffer(sql, code);
        if (!data) return jsonResponse({ error: 'Room not found or expired' }, 404);
        return jsonResponse(data);
      }
      const data = await blobReadJson(`rooms/${code}/offer.json`);
      if (!data || Date.now() - (data.createdAt || 0) > ROOM_TTL_MS) {
        return jsonResponse({ error: 'Room not found or expired' }, 404);
      }
      return jsonResponse(data);
    }

    if (action === 'answer') {
      if (sql) {
        return jsonResponse(await neonGetAnswer(sql, code));
      }
      const data = await blobReadJson(`rooms/${code}/answer.json`);
      return jsonResponse(data ? { ready: true, ...data } : { ready: false });
    }

    if (action === 'poll') {
      const peer = searchParams.get('peer') === 'host' ? 'host' : 'guest';
      const state = sql
        ? await neonPollState(sql, { code, peer })
        : await blobReadJson(`rooms/${code}/state-${peer}.json`);
      return jsonResponse({ ok: true, state });
    }

    return jsonResponse({ error: 'Unknown action' }, 400);
  } catch (err) {
    return jsonResponse(
      { error: 'Battle signaling unavailable', detail: String(err?.message || err) },
      500
    );
  }
}

export async function POST(request) {
  try {
    const body = await request.json();
    const action = body?.action;
    const sql = getSql();

    if (action === 'create') {
      const code = generateRoomCode();
      const seed = ((Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0);
      const hostName = sanitizeName(body?.name, 'Player 1');
      const offer = body?.offer || null;

      if (sql) {
        await neonCreateRoom(sql, { code, seed, hostName, offer });
      } else {
        await blobWriteJson(`rooms/${code}/offer.json`, {
          code,
          seed,
          hostName,
          offer,
          createdAt: Date.now()
        });
      }

      return jsonResponse({
        ok: true,
        code,
        seed,
        hostName,
        storage: sql ? 'neon' : 'blob-fallback'
      });
    }

    const code = sanitizeCode(body?.code);
    if (!code || code.length < 4) {
      return jsonResponse({ error: 'Invalid room code' }, 400);
    }

    if (action === 'answer') {
      const guestName = sanitizeName(body?.name, 'Player 2');
      const answer = body?.answer || null;
      if (sql) {
        const updated = await neonSaveAnswer(sql, { code, guestName, answer });
        if (!updated) return jsonResponse({ error: 'Room not found' }, 404);
      } else {
        await blobWriteJson(`rooms/${code}/answer.json`, {
          code,
          guestName,
          answer,
          createdAt: Date.now()
        });
      }
      return jsonResponse({ ok: true, code, guestName });
    }

    if (action === 'sync') {
      const role = body?.role === 'host' ? 'host' : 'guest';
      const state = body?.state || {};
      if (sql) {
        await neonSyncState(sql, { code, role, state });
      } else {
        await blobWriteJson(`rooms/${code}/state-${role}.json`, {
          ...state,
          ts: Date.now()
        });
      }
      return jsonResponse({ ok: true });
    }

    return jsonResponse({ error: 'Unknown action' }, 400);
  } catch (err) {
    return jsonResponse(
      { error: 'Battle signaling error', detail: String(err?.message || err) },
      500
    );
  }
}
