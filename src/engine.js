import {
  getDailyNumber,
  getDailySeed,
  getLocalDateKey,
  nextRandom
} from './prng.js';

export const GRID_SIZE = 4;
export const CLASSIC_WIN_TILE = 2048;
export const DAILY_TARGET_TILE = 1024;
export const MAX_UNDO_HISTORY = 12;

export const INITIAL_CHARGES = {
  classic: { undo: 3, swap: 2, hammer: 1 },
  daily: { undo: 3, swap: 2, hammer: 1 }
};

/**
 * Classic mode milestone charge unlocks when a tile value is first forged.
 */
export const CLASSIC_MILESTONES = [
  { tile: 256, reward: { undo: 1 }, label: '+1 Undo unlocked (256 tile)' },
  { tile: 512, reward: { swap: 1 }, label: '+1 Swap unlocked (512 tile)' },
  { tile: 1024, reward: { hammer: 1 }, label: '+1 Hammer unlocked (1024 tile)' },
  { tile: 2048, reward: { undo: 1, swap: 1, hammer: 1 }, label: '2048 Forged! +1 to all power-ups' }
];

const VECTORS = {
  up: { dr: -1, dc: 0 },
  down: { dr: 1, dc: 0 },
  left: { dr: 0, dc: -1 },
  right: { dr: 0, dc: 1 }
};

function cloneTiles(tiles) {
  return tiles.map((t) => ({
    id: t.id,
    value: t.value,
    row: t.row,
    col: t.col
  }));
}

function buildGrid(tiles) {
  const grid = Array.from({ length: GRID_SIZE }, () =>
    Array(GRID_SIZE).fill(null)
  );
  for (const tile of tiles) {
    grid[tile.row][tile.col] = tile;
  }
  return grid;
}

function getEmptyCells(tiles) {
  const occupied = new Set(tiles.map((t) => `${t.row},${t.col}`));
  const empty = [];
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      if (!occupied.has(`${r},${c}`)) {
        empty.push({ row: r, col: c });
      }
    }
  }
  return empty;
}

export function getMaxTile(tiles) {
  let max = 0;
  for (const t of tiles) {
    if (t.value > max) max = t.value;
  }
  return max;
}

export function hasAvailableMoves(tiles) {
  if (tiles.length < GRID_SIZE * GRID_SIZE) return true;
  const grid = buildGrid(tiles);
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const current = grid[r][c];
      if (!current) return true;
      if (r + 1 < GRID_SIZE && grid[r + 1][c]?.value === current.value) return true;
      if (c + 1 < GRID_SIZE && grid[r][c + 1]?.value === current.value) return true;
    }
  }
  return false;
}

export function hasAnyPowerUp(state) {
  if (state.charges.undo > 0 && state.undoStack.length > 0) return true;
  if (state.charges.swap > 0 && state.tiles.length >= 2) return true;
  if (state.charges.hammer > 0 && state.tiles.length >= 2) return true;
  return false;
}

/**
 * Generates a fresh game state for either 'classic' or 'daily' mode.
 */
export function createGameState({ mode = 'classic', dateKey = getLocalDateKey(), seed } = {}) {
  const isDaily = mode === 'daily';
  const resolvedSeed =
    typeof seed === 'number'
      ? seed >>> 0
      : isDaily
        ? getDailySeed(dateKey)
        : ((Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0);

  const state = {
    version: 1,
    mode: isDaily ? 'daily' : 'classic',
    dateKey: isDaily ? dateKey : null,
    rngState: resolvedSeed,
    nextTileId: 1,
    tiles: [],
    score: 0,
    moves: 0,
    charges: { ...INITIAL_CHARGES[isDaily ? 'daily' : 'classic'] },
    usedPowerUps: { undo: 0, swap: 0, hammer: 0 },
    unlockedMilestones: [],
    won: false,
    keepPlaying: false,
    dailyCleared: false,
    dailyCrown: false,
    gameOver: false,
    undoStack: []
  };

  spawnTileInPlace(state);
  spawnTileInPlace(state);
  return state;
}

function drawRandom(state) {
  const { value, nextState } = nextRandom(state.rngState);
  state.rngState = nextState;
  return value;
}

function spawnTileInPlace(state) {
  const empty = getEmptyCells(state.tiles);
  if (empty.length === 0) return null;

  const idx = Math.floor(drawRandom(state) * empty.length);
  const cell = empty[idx];
  const value = drawRandom(state) < 0.9 ? 2 : 4;
  const tile = {
    id: state.nextTileId++,
    value,
    row: cell.row,
    col: cell.col,
    isNew: true
  };
  state.tiles.push(tile);
  return tile;
}

function createUndoSnapshot(state) {
  return {
    tiles: cloneTiles(state.tiles),
    score: state.score,
    moves: state.moves,
    rngState: state.rngState,
    nextTileId: state.nextTileId,
    won: state.won,
    dailyCleared: state.dailyCleared,
    dailyCrown: state.dailyCrown,
    gameOver: state.gameOver,
    unlockedMilestones: [...state.unlockedMilestones]
  };
}

/**
 * Slides the board in one of 'up' | 'down' | 'left' | 'right'.
 * Mutates state in place and returns rich transition metadata for smooth animation.
 */
export function slideBoard(state, direction) {
  const vector = VECTORS[direction];
  if (!vector) {
    throw new Error(`Invalid slide direction: ${direction}`);
  }

  const snapshot = createUndoSnapshot(state);
  const grid = buildGrid(state.tiles);

  const rowOrder = [];
  const colOrder = [];
  for (let i = 0; i < GRID_SIZE; i++) {
    rowOrder.push(vector.dr === 1 ? GRID_SIZE - 1 - i : i);
    colOrder.push(vector.dc === 1 ? GRID_SIZE - 1 - i : i);
  }

  const mergedThisTurn = new Set();
  const retiredTiles = [];
  const merges = [];
  let moved = false;
  let scoreGain = 0;
  let highestMerged = 0;

  // Clear transient flags
  for (const tile of state.tiles) {
    delete tile.isNew;
    delete tile.mergedFrom;
    delete tile.justSwapped;
  }

  const newTiles = [];
  const placedGrid = Array.from({ length: GRID_SIZE }, () =>
    Array(GRID_SIZE).fill(null)
  );

  for (const r of rowOrder) {
    for (const c of colOrder) {
      const tile = grid[r][c];
      if (!tile) continue;

      let targetR = r;
      let targetC = c;
      let nextR = r + vector.dr;
      let nextC = c + vector.dc;

      while (
        nextR >= 0 &&
        nextR < GRID_SIZE &&
        nextC >= 0 &&
        nextC < GRID_SIZE &&
        !placedGrid[nextR][nextC]
      ) {
        targetR = nextR;
        targetC = nextC;
        nextR += vector.dr;
        nextC += vector.dc;
      }

      const blocker =
        nextR >= 0 && nextR < GRID_SIZE && nextC >= 0 && nextC < GRID_SIZE
          ? placedGrid[nextR][nextC]
          : null;

      if (
        blocker &&
        blocker.value === tile.value &&
        !mergedThisTurn.has(blocker.id)
      ) {
        // Merge moving tile into blocker at (nextR, nextC)
        const mergedValue = tile.value * 2;
        const mergedTile = {
          id: state.nextTileId++,
          value: mergedValue,
          row: nextR,
          col: nextC,
          mergedFrom: [
            { id: blocker.id, value: blocker.value, row: nextR, col: nextC },
            { id: tile.id, value: tile.value, row: nextR, col: nextC }
          ]
        };

        // Replace blocker in newTiles with mergedTile
        const blockerIndex = newTiles.findIndex((t) => t.id === blocker.id);
        if (blockerIndex !== -1) {
          newTiles.splice(blockerIndex, 1);
        }
        retiredTiles.push(
          { ...blocker, row: nextR, col: nextC },
          { ...tile, row: nextR, col: nextC }
        );

        placedGrid[nextR][nextC] = mergedTile;
        newTiles.push(mergedTile);
        mergedThisTurn.add(mergedTile.id);

        moved = true;
        scoreGain += mergedValue;
        if (mergedValue > highestMerged) highestMerged = mergedValue;
        merges.push({
          row: nextR,
          col: nextC,
          value: mergedValue,
          tileId: mergedTile.id
        });
      } else {
        if (targetR !== r || targetC !== c) {
          moved = true;
        }
        const movedTile = {
          id: tile.id,
          value: tile.value,
          row: targetR,
          col: targetC
        };
        placedGrid[targetR][targetC] = movedTile;
        newTiles.push(movedTile);
      }
    }
  }

  if (!moved) {
    return {
      moved: false,
      scoreGain: 0,
      merges: [],
      retiredTiles: [],
      spawnedTile: null,
      highestMerged: 0,
      unlockedRewards: [],
      justWon: false,
      justDailyCleared: false,
      justDailyCrown: false,
      gameOver: state.gameOver
    };
  }

  // Commit move and push previous state onto undo stack
  state.undoStack.push(snapshot);
  if (state.undoStack.length > MAX_UNDO_HISTORY) {
    state.undoStack.shift();
  }

  state.tiles = newTiles;
  state.score += scoreGain;
  state.moves += 1;

  const spawnedTile = spawnTileInPlace(state);

  // Check classic milestone power-up unlocks
  const unlockedRewards = [];
  if (state.mode === 'classic') {
    for (const milestone of CLASSIC_MILESTONES) {
      if (
        highestMerged >= milestone.tile &&
        !state.unlockedMilestones.includes(milestone.tile)
      ) {
        state.unlockedMilestones.push(milestone.tile);
        for (const [key, amount] of Object.entries(milestone.reward)) {
          state.charges[key] += amount;
        }
        unlockedRewards.push(milestone);
      }
    }
  }

  // Check win / daily completion conditions
  let justWon = false;
  let justDailyCleared = false;
  let justDailyCrown = false;
  const maxTile = getMaxTile(state.tiles);

  if (state.mode === 'classic') {
    if (!state.won && maxTile >= CLASSIC_WIN_TILE) {
      state.won = true;
      justWon = true;
    }
  } else {
    if (!state.dailyCleared && maxTile >= DAILY_TARGET_TILE) {
      state.dailyCleared = true;
      justDailyCleared = true;
    }
    if (!state.dailyCrown && maxTile >= CLASSIC_WIN_TILE) {
      state.dailyCrown = true;
      state.won = true;
      justDailyCrown = true;
    }
  }

  state.gameOver = !hasAvailableMoves(state.tiles);

  return {
    moved: true,
    scoreGain,
    merges,
    retiredTiles,
    spawnedTile,
    highestMerged,
    unlockedRewards,
    justWon,
    justDailyCleared,
    justDailyCrown,
    gameOver: state.gameOver
  };
}

/**
 * Power-up 1: Undo the previous slide move (restores board, score, moves, and RNG).
 */
export function useUndo(state) {
  if (state.charges.undo <= 0 || state.undoStack.length === 0) {
    return { ok: false, reason: state.charges.undo <= 0 ? 'no_charges' : 'no_history' };
  }

  const prev = state.undoStack.pop();
  state.charges.undo -= 1;
  state.usedPowerUps.undo += 1;

  state.tiles = cloneTiles(prev.tiles);
  state.score = prev.score;
  state.moves = prev.moves;
  state.rngState = prev.rngState;
  state.nextTileId = prev.nextTileId;
  state.won = prev.won;
  state.dailyCleared = prev.dailyCleared;
  state.dailyCrown = prev.dailyCrown;
  state.gameOver = false;
  state.unlockedMilestones = [...prev.unlockedMilestones];

  return { ok: true };
}

/**
 * Power-up 2: Swap any two occupied tiles on the board.
 */
export function useSwap(state, tileIdA, tileIdB) {
  if (state.charges.swap <= 0) {
    return { ok: false, reason: 'no_charges' };
  }
  if (tileIdA === tileIdB) {
    return { ok: false, reason: 'same_tile' };
  }

  const tileA = state.tiles.find((t) => t.id === tileIdA);
  const tileB = state.tiles.find((t) => t.id === tileIdB);
  if (!tileA || !tileB) {
    return { ok: false, reason: 'not_found' };
  }

  for (const t of state.tiles) {
    delete t.isNew;
    delete t.mergedFrom;
    delete t.justSwapped;
  }

  const tmpRow = tileA.row;
  const tmpCol = tileA.col;
  tileA.row = tileB.row;
  tileA.col = tileB.col;
  tileB.row = tmpRow;
  tileB.col = tmpCol;
  tileA.justSwapped = true;
  tileB.justSwapped = true;

  state.charges.swap -= 1;
  state.usedPowerUps.swap += 1;
  state.gameOver = !hasAvailableMoves(state.tiles);

  return { ok: true, tileA, tileB, gameOver: state.gameOver };
}

/**
 * Power-up 3: Smash (remove) a chosen tile from the board.
 * Disallowed when only 1 tile remains so the board never becomes empty.
 */
export function useHammer(state, tileId) {
  if (state.charges.hammer <= 0) {
    return { ok: false, reason: 'no_charges' };
  }
  if (state.tiles.length <= 1) {
    return { ok: false, reason: 'last_tile' };
  }

  const index = state.tiles.findIndex((t) => t.id === tileId);
  if (index === -1) {
    return { ok: false, reason: 'not_found' };
  }

  for (const t of state.tiles) {
    delete t.isNew;
    delete t.mergedFrom;
    delete t.justSwapped;
  }

  const [removed] = state.tiles.splice(index, 1);
  state.charges.hammer -= 1;
  state.usedPowerUps.hammer += 1;
  state.gameOver = !hasAvailableMoves(state.tiles);

  return { ok: true, removed, gameOver: state.gameOver };
}

/**
 * Serializes game state cleanly for localStorage persistence.
 */
export function serializeState(state) {
  return JSON.stringify({
    ...state,
    tiles: cloneTiles(state.tiles)
  });
}

/**
 * Restores and validates serialized game state. Returns null if malformed.
 */
export function deserializeState(raw) {
  if (!raw) return null;
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (
      !parsed ||
      parsed.version !== 1 ||
      !Array.isArray(parsed.tiles) ||
      typeof parsed.score !== 'number' ||
      !parsed.charges
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Formats a compact Wordle-style shareable text summary for Daily Challenge results.
 */
export function buildDailyShareText(state, streak = 1) {
  const dateKey = state.dateKey || getLocalDateKey();
  const num = getDailyNumber(dateKey);
  const maxTile = getMaxTile(state.tiles);
  const status = state.dailyCrown
    ? '👑 2048 Crown'
    : state.dailyCleared
      ? '✓ Cleared 1024'
      : `Best ${maxTile}`;

  const grid = buildGrid(state.tiles);
  const emojiFor = (val) => {
    if (!val) return '⬜';
    if (val <= 4) return '🟨';
    if (val <= 16) return '🟧';
    if (val <= 64) return '🟥';
    if (val <= 256) return '🟫';
    if (val <= 1024) return '🟧';
    return '🟨';
  };

  // Distinct ceramic progression squares for visual board snapshot
  const tileGlyph = (val) => {
    if (!val) return '▫️';
    if (val <= 4) return '⬜';
    if (val <= 16) return '🟧';
    if (val <= 64) return '🟥';
    if (val <= 512) return '🟨';
    if (val === 1024) return '🌟';
    return '👑';
  };

  const rows = [];
  for (let r = 0; r < GRID_SIZE; r++) {
    let line = '';
    for (let c = 0; c < GRID_SIZE; c++) {
      line += tileGlyph(grid[r][c]?.value || 0);
    }
    rows.push(line);
  }
  void emojiFor;

  const pu = state.usedPowerUps;
  const totalPu = pu.undo + pu.swap + pu.hammer;
  const puSummary =
    totalPu === 0
      ? 'No power-ups'
      : `↺${pu.undo} ⇄${pu.swap} 🔨${pu.hammer}`;

  return [
    `2048 Daily #${num} (${dateKey}) — ${status}`,
    `Score ${state.score.toLocaleString()} • ${state.moves} moves • ${puSummary}${streak > 1 ? ` • 🔥${streak}` : ''}`,
    '',
    ...rows,
    '',
    'https://2048.yoshiafk.dev'
  ].join('\n');
}
