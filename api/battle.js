import { neon } from '@neondatabase/serverless';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

let _sql = null;
let _schemaReady = false;

function getDatabaseUrl() {
  return process.env.DATABASE_URL || process.env.POSTGRES_URL || null;
}

/**
 * Lazy Neon Serverless Postgres initialization (build-time safe).
 */
function getSql() {
  const url = getDatabaseUrl();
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

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const action = searchParams.get('action');
    const sql = getSql();
    await ensureSchema(sql);

    if (action === 'health') {
      return jsonResponse({ ok: true, storage: 'neon' });
    }

    const code = sanitizeCode(searchParams.get('code'));
    if (!code || code.length < 4) {
      return jsonResponse({ error: 'Invalid room code' }, 400);
    }

    if (action === 'offer') {
      const rows = await sql`
        SELECT code, seed, host_name, offer_json, EXTRACT(EPOCH FROM created_at) * 1000 AS created_ms
        FROM battle_rooms
        WHERE code = ${code}
          AND updated_at >= NOW() - INTERVAL '2 hours'
        LIMIT 1
      `;
      const row = rows[0];
      if (!row) {
        return jsonResponse({ error: 'Room not found or expired' }, 404);
      }
      return jsonResponse({
        code: row.code,
        seed: Number(row.seed),
        hostName: row.host_name,
        offer: row.offer_json,
        createdAt: Math.round(Number(row.created_ms))
      });
    }

    if (action === 'answer') {
      const rows = await sql`
        SELECT code, guest_name, answer_json
        FROM battle_rooms
        WHERE code = ${code}
        LIMIT 1
      `;
      const row = rows[0];
      if (!row || (!row.guest_name && !row.answer_json)) {
        return jsonResponse({ ready: false });
      }
      return jsonResponse({
        ready: true,
        code: row.code,
        guestName: row.guest_name,
        answer: row.answer_json
      });
    }

    if (action === 'poll') {
      const peer = searchParams.get('peer') === 'host' ? 'host' : 'guest';
      const rows =
        peer === 'host'
          ? await sql`SELECT host_state AS state FROM battle_rooms WHERE code = ${code} LIMIT 1`
          : await sql`SELECT guest_state AS state FROM battle_rooms WHERE code = ${code} LIMIT 1`;
      return jsonResponse({ ok: true, state: rows[0]?.state || null });
    }

    return jsonResponse({ error: 'Unknown action' }, 400);
  } catch (err) {
    return jsonResponse(
      { error: 'Battle database unavailable', detail: String(err?.message || err) },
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

    if (action === 'create') {
      const code = generateRoomCode();
      const seed = ((Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0);
      const hostName = sanitizeName(body?.name, 'Player 1');
      const offerJson = body?.offer ? JSON.stringify(body.offer) : null;

      await sql`DELETE FROM battle_rooms WHERE updated_at < NOW() - INTERVAL '2 hours'`;
      await sql`
        INSERT INTO battle_rooms (code, seed, host_name, offer_json, created_at, updated_at)
        VALUES (${code}, ${seed}, ${hostName}, ${offerJson}::jsonb, NOW(), NOW())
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

      return jsonResponse({ ok: true, code, seed, hostName, storage: 'neon' });
    }

    const code = sanitizeCode(body?.code);
    if (!code || code.length < 4) {
      return jsonResponse({ error: 'Invalid room code' }, 400);
    }

    if (action === 'answer') {
      const guestName = sanitizeName(body?.name, 'Player 2');
      const answerJson = body?.answer ? JSON.stringify(body.answer) : null;
      const rows = await sql`
        UPDATE battle_rooms
        SET guest_name = ${guestName},
            answer_json = ${answerJson}::jsonb,
            updated_at = NOW()
        WHERE code = ${code}
        RETURNING code
      `;
      if (rows.length === 0) {
        return jsonResponse({ error: 'Room not found' }, 404);
      }
      return jsonResponse({ ok: true, code, guestName });
    }

    if (action === 'sync') {
      const role = body?.role === 'host' ? 'host' : 'guest';
      const payload = JSON.stringify({ ...(body?.state || {}), ts: Date.now() });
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
      return jsonResponse({ ok: true });
    }

    return jsonResponse({ error: 'Unknown action' }, 400);
  } catch (err) {
    return jsonResponse(
      { error: 'Battle database error', detail: String(err?.message || err) },
      500
    );
  }
}
