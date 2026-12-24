import { get, put } from '@vercel/blob';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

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

async function readJsonBlob(pathname) {
  const result = await get(pathname, { access: 'private', useCache: false });
  if (!result || result.statusCode !== 200 || !result.stream) {
    return null;
  }
  const text = await new Response(result.stream).text();
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function writeJsonBlob(pathname, payload) {
  await put(pathname, JSON.stringify(payload), {
    access: 'private',
    allowOverwrite: true,
    addRandomSuffix: false,
    contentType: 'application/json'
  });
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
    const code = sanitizeCode(searchParams.get('code'));

    if (!code || code.length < 4) {
      return jsonResponse({ error: 'Invalid room code' }, 400);
    }

    if (action === 'offer') {
      const data = await readJsonBlob(`rooms/${code}/offer.json`);
      if (!data) {
        return jsonResponse({ error: 'Room not found or expired' }, 404);
      }
      // Reject rooms older than 2 hours
      if (Date.now() - (data.createdAt || 0) > 2 * 60 * 60 * 1000) {
        return jsonResponse({ error: 'Room expired' }, 404);
      }
      return jsonResponse(data);
    }

    if (action === 'answer') {
      const data = await readJsonBlob(`rooms/${code}/answer.json`);
      if (!data) {
        return jsonResponse({ ready: false });
      }
      return jsonResponse({ ready: true, ...data });
    }

    if (action === 'poll') {
      const peer = searchParams.get('peer') === 'host' ? 'host' : 'guest';
      const data = await readJsonBlob(`rooms/${code}/state-${peer}.json`);
      return jsonResponse({ ok: true, state: data });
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

    if (action === 'create') {
      const code = generateRoomCode();
      const seed = ((Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0);
      const hostName = sanitizeName(body?.name, 'Player 1');
      const offer = body?.offer || null;

      await writeJsonBlob(`rooms/${code}/offer.json`, {
        code,
        seed,
        hostName,
        offer,
        createdAt: Date.now()
      });

      return jsonResponse({ ok: true, code, seed, hostName });
    }

    const code = sanitizeCode(body?.code);
    if (!code || code.length < 4) {
      return jsonResponse({ error: 'Invalid room code' }, 400);
    }

    if (action === 'answer') {
      const guestName = sanitizeName(body?.name, 'Player 2');
      const answer = body?.answer || null;
      await writeJsonBlob(`rooms/${code}/answer.json`, {
        code,
        guestName,
        answer,
        createdAt: Date.now()
      });
      return jsonResponse({ ok: true, code, guestName });
    }

    if (action === 'sync') {
      const role = body?.role === 'host' ? 'host' : 'guest';
      const state = body?.state || {};
      await writeJsonBlob(`rooms/${code}/state-${role}.json`, {
        ...state,
        ts: Date.now()
      });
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
