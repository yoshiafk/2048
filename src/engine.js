import {
  getDailyNumber,
  getDailySeed,
  getLocalDateKey,
  nextRandom
} from './prng.js';

export const GRID_SIZE = 4;
export const CLASSIC_WIN_TILE = 2048;
export const DAILY_TARGET_TILE = 1024;
export const BATTLE_DURATION_SEC = 180;
export const MAX_UNDO_HISTORY = 12;

export const INITIAL_CHARGES = {
  classic: { undo: 3, swap: 2, hammer: 1 },
  daily: { undo: 3, swap: 2, hammer: 1 },
  battle: { undo: 2, swap: 2, hammer: 2 },
  quest: { undo: 2, swap: 1, hammer: 2 }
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

/**
 * Battle mode refills Hammer charges on big merges to counter incoming Stones & Freeze.
 */
export const BATTLE_MILESTONES = [
  { tile: 128, reward: { hammer: 1 }, label: '+1 Hammer earned (128 forged)' },
  { tile: 256, reward: { hammer: 1 }, label: '+1 Hammer earned (256 forged)' },
  { tile: 512, reward: { hammer: 1, swap: 1 }, label: '+1 Hammer & Swap (512 forged)' }
];

const VECTORS = {
  up: { dr: -1, dc: 0 },
  down: { dr: 1, dc: 0 },
  left: { dr: 0, dc: -1 },
  right: { dr: 0, dc: 1 }
};

export function isStoneTile(tile) {
  return Boolean(tile && tile.kind === 'stone');
}

export function isFrozenTile(tile) {
  return Boolean(tile && tile.frozenTurns > 0);
}

export function isImmovableTile(tile) {
  return isStoneTile(tile) || isFrozenTile(tile);
}

function cloneTiles(tiles) {
  return tiles.map((t) => {
    const copy = {
      id: t.id,
      value: t.value,
      row: t.row,
      col: t.col
    };
    if (t.kind) copy.kind = t.kind;
    if (t.frozenTurns > 0) copy.frozenTurns = t.frozenTurns;
    if (t.stoneTurns > 0) copy.stoneTurns = t.stoneTurns;
    return copy;
  });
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
    if (!isStoneTile(t) && t.value > max) max = t.value;
  }
  return max;
}

/**
 * Checks whether at least one slide direction can move or merge any tile
 * (respecting Stone blockers and Frozen tiles in Battle mode).
 */
export function hasAvailableMoves(tiles) {
  const grid = buildGrid(tiles);
  const dirs = [
    [-1, 0],
    [1, 0],
    [0, -1],
    [0, 1]
  ];

  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const tile = grid[r][c];
      if (!tile || isImmovableTile(tile)) continue;

      for (const [dr, dc] of dirs) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr < 0 || nr >= GRID_SIZE || nc < 0 || nc >= GRID_SIZE) continue;
        const neighbor = grid[nr][nc];
        if (!neighbor) return true;
        if (!isImmovableTile(neighbor) && neighbor.value === tile.value) {
          return true;
        }
      }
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
 * Generates a fresh game state for 'classic', 'daily', or 'battle' mode.
 */
export function createGameState({
  mode = 'classic',
  dateKey = getLocalDateKey(),
  seed,
  fourChance = 0.1
} = {}) {
  const resolvedMode =
    mode === 'daily'
      ? 'daily'
      : mode === 'battle'
        ? 'battle'
        : mode === 'quest'
          ? 'quest'
          : 'classic';
  const resolvedSeed =
    typeof seed === 'number'
      ? seed >>> 0
      : resolvedMode === 'daily'
        ? getDailySeed(dateKey)
        : ((Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0);

  const state = {
    version: 1,
    mode: resolvedMode,
    dateKey: resolvedMode === 'daily' ? dateKey : null,
    seed: resolvedSeed,
    rngState: resolvedSeed,
    fourChance: Math.max(0.05, Math.min(0.75, Number(fourChance) || 0.1)),
    nextTileId: 1,
    tiles: [],
    score: 0,
    moves: 0,
    charges: { ...INITIAL_CHARGES[resolvedMode] },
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
  const fourProb = Math.max(0.05, Math.min(0.75, Number(state.fourChance) || 0.1));
  const value = drawRandom(state) < 1 - fourProb ? 2 : 4;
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
 * Handles Stone blockers and Frozen tiles cleanly for Battle 2048.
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

  for (const tile of state.tiles) {
    delete tile.isNew;
    delete tile.mergedFrom;
    delete tile.justSwapped;
  }

  const newTiles = [];
  const placedGrid = Array.from({ length: GRID_SIZE }, () =>
    Array(GRID_SIZE).fill(null)
  );

  // Pre-place immovable tiles (stones & frozen tiles) so movable tiles stop cleanly before them
  for (const tile of state.tiles) {
    if (isImmovableTile(tile)) {
      const pinned = { ...tile };
      placedGrid[pinned.row][pinned.col] = pinned;
      newTiles.push(pinned);
    }
  }

  for (const r of rowOrder) {
    for (const c of colOrder) {
      const tile = grid[r][c];
      if (!tile || isImmovableTile(tile)) continue;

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
        !isImmovableTile(blocker) &&
        blocker.value === tile.value &&
        !mergedThisTurn.has(blocker.id)
      ) {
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
      crumbledStones: [],
      unfrozenTiles: [],
      highestMerged: 0,
      unlockedRewards: [],
      justWon: false,
      justDailyCleared: false,
      justDailyCrown: false,
      gameOver: state.gameOver
    };
  }

  // Commit undo snapshot
  state.undoStack.push(snapshot);
  if (state.undoStack.length > MAX_UNDO_HISTORY) {
    state.undoStack.shift();
  }

  // Decay Battle hazards (Frozen turns melt, Stone blockers crumble)
  const crumbledStones = [];
  const unfrozenTiles = [];
  const survivedTiles = [];

  for (const t of newTiles) {
    if (isStoneTile(t)) {
      t.stoneTurns = Math.max(0, (t.stoneTurns || 1) - 1);
      if (t.stoneTurns <= 0) {
        crumbledStones.push(t);
        continue;
      }
    } else if (isFrozenTile(t)) {
      t.frozenTurns = Math.max(0, t.frozenTurns - 1);
      if (t.frozenTurns <= 0) {
        delete t.frozenTurns;
        unfrozenTiles.push(t);
      }
    }
    survivedTiles.push(t);
  }

  state.tiles = survivedTiles;
  state.score += scoreGain;
  state.moves += 1;

  const spawnedTile = spawnTileInPlace(state);

  // Check milestone power-up unlocks
  const unlockedRewards = [];
  const milestones =
    state.mode === 'classic'
      ? CLASSIC_MILESTONES
      : state.mode === 'battle'
        ? BATTLE_MILESTONES
        : [];

  for (const milestone of milestones) {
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

  // Check win / daily completion conditions
  let justWon = false;
  let justDailyCleared = false;
  let justDailyCrown = false;
  const maxTile = getMaxTile(state.tiles);

  if (state.mode === 'classic' || state.mode === 'battle') {
    if (!state.won && maxTile >= CLASSIC_WIN_TILE) {
      state.won = true;
      justWon = true;
    }
  } else if (state.mode === 'daily') {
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
    crumbledStones,
    unfrozenTiles,
    highestMerged,
    unlockedRewards,
    justWon,
    justDailyCleared,
    justDailyCrown,
    gameOver: state.gameOver
  };
}

/**
 * Applies an incoming Battle 2048 attack ('freeze' | 'stone') to a player's board.
 */
export function applyBattleAttack(state, attackType) {
  if (attackType === 'stone') {
    const empty = getEmptyCells(state.tiles);
    if (empty.length > 0) {
      const cell = empty[Math.floor(Math.random() * empty.length)];
      const stone = {
        id: state.nextTileId++,
        kind: 'stone',
        value: 0,
        row: cell.row,
        col: cell.col,
        stoneTurns: 4,
        isNew: true
      };
      state.tiles.push(stone);
      state.gameOver = !hasAvailableMoves(state.tiles);
      return { ok: true, type: 'stone', tile: stone, gameOver: state.gameOver };
    }
    // Board full — fall back to freeze
    attackType = 'freeze';
  }

  if (attackType === 'freeze') {
    const candidates = state.tiles.filter((t) => !isImmovableTile(t));
    if (candidates.length === 0) return { ok: false, reason: 'no_target' };

    // Prefer mid-tier tiles (<= 128) so attacks stay tense without feeling unfair
    const fairPool = candidates.filter((t) => t.value <= 128);
    const pool = fairPool.length > 0 ? fairPool : candidates;
    const target = pool[Math.floor(Math.random() * pool.length)];
    target.frozenTurns = 3;
    state.gameOver = !hasAvailableMoves(state.tiles);
    return { ok: true, type: 'freeze', tile: target, gameOver: state.gameOver };
  }

  return { ok: false, reason: 'unknown_attack' };
}

/**
 * Determines whether a slide move triggers an attack against your Battle rival.
 */
export function computeBattleAttack(slideResult, streak = 1) {
  if (!slideResult || !slideResult.moved || slideResult.merges.length === 0) {
    return null;
  }

  if (
    slideResult.merges.length >= 3 ||
    streak >= 5 ||
    slideResult.highestMerged >= 128
  ) {
    return { type: 'stone', label: '🪨 STONE SENT!' };
  }

  if (
    slideResult.merges.length >= 2 ||
    streak >= 3 ||
    slideResult.highestMerged >= 64
  ) {
    return { type: 'freeze', label: '❄️ FREEZE SENT!' };
  }

  return null;
}

/**
 * Packs a 4x4 board into a tiny 16-integer array for real-time Rival mini-board sync:
 *  0 = empty, >0 = normal tile value, -1 = stone blocker, <-1 = frozen tile (-value).
 */
export function exportCompactBoard(tiles) {
  const cells = new Array(GRID_SIZE * GRID_SIZE).fill(0);
  for (const t of tiles) {
    const idx = t.row * GRID_SIZE + t.col;
    if (isStoneTile(t)) {
      cells[idx] = -1;
    } else if (isFrozenTile(t)) {
      cells[idx] = -t.value;
    } else {
      cells[idx] = t.value;
    }
  }
  return cells;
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
 * Power-up 3: Hammer — shatters a tile or Stone Blocker, or melts ice off a Frozen tile!
 */
export function useHammer(state, tileId) {
  if (state.charges.hammer <= 0) {
    return { ok: false, reason: 'no_charges' };
  }

  const index = state.tiles.findIndex((t) => t.id === tileId);
  if (index === -1) {
    return { ok: false, reason: 'not_found' };
  }

  const target = state.tiles[index];

  // Hammering a Frozen tile breaks the ice without destroying your tile!
  if (isFrozenTile(target)) {
    delete target.frozenTurns;
    state.charges.hammer -= 1;
    state.usedPowerUps.hammer += 1;
    state.gameOver = !hasAvailableMoves(state.tiles);
    return { ok: true, unfrozen: target, removed: null, gameOver: state.gameOver };
  }

  if (state.tiles.length <= 1) {
    return { ok: false, reason: 'last_tile' };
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

  return { ok: true, removed, unfrozen: null, gameOver: state.gameOver };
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
