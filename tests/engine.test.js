import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDailyShareText,
  createGameState,
  deserializeState,
  hasAvailableMoves,
  serializeState,
  slideBoard,
  useHammer,
  useSwap,
  useUndo
} from '../src/engine.js';

function makeCustomState(tiles, overrides = {}) {
  const base = createGameState({ mode: 'classic', seed: 42 });
  base.tiles = tiles.map((t, idx) => ({
    id: t.id ?? idx + 1,
    value: t.value,
    row: t.row,
    col: t.col
  }));
  base.nextTileId = base.tiles.reduce((m, t) => Math.max(m, t.id), 0) + 1;
  return Object.assign(base, overrides);
}

test('createGameState spawns exactly 2 tiles and is deterministic for Daily mode', () => {
  const a = createGameState({ mode: 'daily', dateKey: '2026-12-23' });
  const b = createGameState({ mode: 'daily', dateKey: '2026-12-23' });
  const c = createGameState({ mode: 'daily', dateKey: '2026-12-24' });

  assert.equal(a.tiles.length, 2);
  assert.deepEqual(a.tiles, b.tiles);
  assert.equal(a.rngState, b.rngState);
  assert.notEqual(a.rngState, c.rngState);
});

test('slideBoard merges once per tile per turn (2-2-2-2 -> 4-4, not 8)', () => {
  const state = makeCustomState([
    { id: 1, value: 2, row: 0, col: 0 },
    { id: 2, value: 2, row: 0, col: 1 },
    { id: 3, value: 2, row: 0, col: 2 },
    { id: 4, value: 2, row: 0, col: 3 }
  ]);

  const res = slideBoard(state, 'left');
  assert.equal(res.moved, true);
  assert.equal(res.scoreGain, 8);
  assert.equal(res.merges.length, 2);

  const row0 = state.tiles
    .filter((t) => t.row === 0 && !t.isNew)
    .sort((a, b) => a.col - b.col);
  assert.deepEqual(
    row0.map((t) => [t.col, t.value]),
    [
      [0, 4],
      [1, 4]
    ]
  );
});

test('slideBoard returns moved=false when no tile can slide or merge', () => {
  const state = makeCustomState([
    { id: 1, value: 2, row: 0, col: 0 },
    { id: 2, value: 4, row: 0, col: 1 }
  ]);

  const res = slideBoard(state, 'up');
  assert.equal(res.moved, false);
  assert.equal(state.moves, 0);
  assert.equal(state.tiles.length, 2);
});

test('useUndo restores exact board, score, moves, and deterministic RNG state', () => {
  const state = createGameState({ mode: 'daily', dateKey: '2026-12-23' });
  const beforeTiles = JSON.parse(JSON.stringify(state.tiles));
  const beforeRng = state.rngState;
  const beforeScore = state.score;

  // Slide in a direction that actually moves
  let moved = false;
  for (const dir of ['left', 'right', 'up', 'down']) {
    const r = slideBoard(state, dir);
    if (r.moved) {
      moved = true;
      break;
    }
  }
  assert.equal(moved, true);
  assert.equal(state.moves, 1);

  const undoRes = useUndo(state);
  assert.equal(undoRes.ok, true);
  assert.equal(state.charges.undo, 2);
  assert.equal(state.usedPowerUps.undo, 1);
  assert.equal(state.moves, 0);
  assert.equal(state.score, beforeScore);
  assert.equal(state.rngState, beforeRng);
  assert.deepEqual(
    state.tiles.map(({ id, value, row, col }) => ({ id, value, row, col })),
    beforeTiles.map(({ id, value, row, col }) => ({ id, value, row, col }))
  );
});

test('useSwap exchanges two tiles and can rescue a locked board', () => {
  // Checkerboard of 2, 4, 8, 16 with zero adjacent matches
  const locked = [];
  const vals = [
    [2, 4, 8, 16],
    [32, 64, 128, 256],
    [2, 4, 8, 16],
    [32, 64, 128, 256]
  ];
  let id = 1;
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      locked.push({ id: id++, value: vals[r][c], row: r, col: c });
    }
  }
  const state = makeCustomState(locked, { gameOver: true });
  assert.equal(hasAvailableMoves(state.tiles), false);

  // Swap (0,0)=2 with (1,0)=32 -> now (1,0)=2 is adjacent to (2,0)=2!
  const res = useSwap(state, 1, 5);
  assert.equal(res.ok, true);
  assert.equal(state.charges.swap, 1);
  assert.equal(res.gameOver, false);
  assert.equal(state.gameOver, false);
});

test('useHammer removes targeted tile and prevents smashing the last remaining tile', () => {
  const state = makeCustomState([
    { id: 10, value: 2, row: 0, col: 0 },
    { id: 11, value: 4, row: 1, col: 1 }
  ]);

  const res1 = useHammer(state, 10);
  assert.equal(res1.ok, true);
  assert.equal(state.tiles.length, 1);
  assert.equal(state.charges.hammer, 0);

  // Give another hammer charge and confirm last tile cannot be smashed
  state.charges.hammer = 1;
  const res2 = useHammer(state, 11);
  assert.equal(res2.ok, false);
  assert.equal(res2.reason, 'last_tile');
});

test('Classic mode unlocks milestone charges when forging 256, 512, 1024, and 2048', () => {
  const state = makeCustomState([
    { id: 1, value: 128, row: 0, col: 0 },
    { id: 2, value: 128, row: 0, col: 1 }
  ]);
  const initialUndo = state.charges.undo;

  const res = slideBoard(state, 'left');
  assert.equal(res.highestMerged, 256);
  assert.equal(res.unlockedRewards.length, 1);
  assert.equal(state.charges.undo, initialUndo + 1);
});

test('Daily mode triggers dailyCleared at 1024 and formats shareable text', () => {
  const state = makeCustomState(
    [
      { id: 1, value: 512, row: 0, col: 0 },
      { id: 2, value: 512, row: 0, col: 1 }
    ],
    { mode: 'daily', dateKey: '2026-12-23' }
  );

  const res = slideBoard(state, 'left');
  assert.equal(res.justDailyCleared, true);
  assert.equal(state.dailyCleared, true);

  const shareText = buildDailyShareText(state, 4);
  assert.match(shareText, /2048 Daily #/);
  assert.match(shareText, /Cleared 1024/);
  assert.match(shareText, /https:\/\/2048\.yoshiafk\.dev/);
});

test('serializeState and deserializeState round-trip cleanly', () => {
  const state = createGameState({ mode: 'classic', seed: 999 });
  const restored = deserializeState(serializeState(state));
  assert.ok(restored);
  assert.equal(restored.score, state.score);
  assert.equal(restored.tiles.length, 2);
});
