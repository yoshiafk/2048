/**
 * Deterministic PRNG (Mulberry32) and Daily Challenge date utilities.
 * Keeping RNG state as a single uint32 allows clean serialization and exact Undo restoration.
 */

export function hashStringToUint32(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

/**
 * Advances a Mulberry32 state once and returns { value: [0, 1), nextState: uint32 }.
 */
export function nextRandom(state) {
  let t = (state + 0x6d2b79f5) >>> 0;
  const nextState = t;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const value = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return { value, nextState };
}

/**
 * Returns local calendar date key as YYYY-MM-DD.
 */
export function getLocalDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Returns the previous calendar day's YYYY-MM-DD key from a given YYYY-MM-DD key.
 */
export function getPreviousDateKey(dateKey) {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() - 1);
  return getLocalDateKey(dt);
}

/**
 * Derives a deterministic seed from a YYYY-MM-DD date string.
 */
export function getDailySeed(dateKey) {
  return hashStringToUint32(`yoshiafk-2048-daily::${dateKey}`);
}

/**
 * Computes a sequential Daily puzzle number starting from 2026-01-01 (#1).
 */
export function getDailyNumber(dateKey) {
  const [y, m, d] = dateKey.split('-').map(Number);
  const epoch = Date.UTC(2026, 0, 1);
  const target = Date.UTC(y, m - 1, d);
  const diffDays = Math.floor((target - epoch) / 86400000);
  return Math.max(1, diffDays + 1);
}

export function formatDailyDate(dateKey) {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  });
}
