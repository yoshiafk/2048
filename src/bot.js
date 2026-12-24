import {
  applyBattleAttack,
  computeBattleAttack,
  createGameState,
  exportCompactBoard,
  getMaxTile,
  GRID_SIZE,
  isFrozenTile,
  isStoneTile,
  slideBoard,
  useHammer
} from './engine.js';

const BOT_PROFILES = {
  rookie: {
    name: 'Pixel Bot',
    intervalMs: 1380,
    mistakeRate: 0.36
  },
  pro: {
    name: 'Arcade AI',
    intervalMs: 880,
    mistakeRate: 0.14
  },
  master: {
    name: 'Shogun 2048',
    intervalMs: 560,
    mistakeRate: 0.03
  }
};

const DIRS = ['down', 'left', 'right', 'up'];

function evaluateBoard(tiles) {
  let empty = GRID_SIZE * GRID_SIZE - tiles.length;
  let maxVal = 0;
  let cornerBonus = 0;
  let smoothness = 0;
  const grid = Array.from({ length: GRID_SIZE }, () => Array(GRID_SIZE).fill(0));

  for (const t of tiles) {
    if (isStoneTile(t)) continue;
    grid[t.row][t.col] = t.value;
    if (t.value > maxVal) maxVal = t.value;
  }

  // Prefer anchoring highest tile in bottom-left corner
  if (grid[3][0] === maxVal) cornerBonus = maxVal * 2.4;
  else if (grid[3][3] === maxVal || grid[0][0] === maxVal) cornerBonus = maxVal * 1.2;

  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const v = grid[r][c];
      if (!v) continue;
      if (r + 1 < GRID_SIZE && grid[r + 1][c] === v) smoothness += v * 0.9;
      if (c + 1 < GRID_SIZE && grid[r][c + 1] === v) smoothness += v * 0.9;
    }
  }

  return empty * 28 + cornerBonus + smoothness;
}

function chooseMove(state, mistakeRate) {
  const valid = [];
  for (const dir of DIRS) {
    const clone = JSON.parse(JSON.stringify(state));
    const res = slideBoard(clone, dir);
    if (!res.moved) continue;
    const score = res.scoreGain * 2.2 + evaluateBoard(clone.tiles);
    valid.push({ dir, score });
  }
  if (valid.length === 0) return null;
  valid.sort((a, b) => b.score - a.score);

  if (Math.random() < mistakeRate && valid.length > 1) {
    return valid[Math.floor(Math.random() * valid.length)].dir;
  }
  return valid[0].dir;
}

/**
 * Simulated real-time AI Rival running an authentic Battle 2048 engine on the shared seed.
 */
export class BattleBot {
  constructor({ difficulty = 'pro', seed, callbacks }) {
    this.profile = BOT_PROFILES[difficulty] || BOT_PROFILES.pro;
    this.callbacks = callbacks;
    this.state = createGameState({ mode: 'battle', seed });
    this.streak = 0;
    this.timer = null;
    this.stopped = false;
  }

  start() {
    this.emitState();
    this.scheduleNext();
  }

  scheduleNext() {
    if (this.stopped) return;
    const jitter = (Math.random() - 0.5) * 180;
    this.timer = setTimeout(() => this.tick(), Math.max(320, this.profile.intervalMs + jitter));
  }

  tick() {
    if (this.stopped) return;

    // Smart Hammer usage against incoming Stones or Frozen high tiles
    if (this.state.charges.hammer > 0) {
      const stone = this.state.tiles.find((t) => isStoneTile(t));
      const frozenHigh = this.state.tiles.find((t) => isFrozenTile(t) && t.value >= 16);
      const target = stone || frozenHigh;
      if (target && Math.random() < 0.65) {
        useHammer(this.state, target.id);
        this.emitState();
        this.scheduleNext();
        return;
      }
    }

    const dir = chooseMove(this.state, this.profile.mistakeRate);
    if (!dir) {
      this.stopped = true;
      this.emitState();
      this.callbacks.onRivalFinish?.({
        won: false,
        gameOver: true,
        score: this.state.score,
        maxTile: getMaxTile(this.state.tiles)
      });
      return;
    }

    const res = slideBoard(this.state, dir);
    this.streak = res.merges.length > 0 ? this.streak + 1 : 0;

    const attack = computeBattleAttack(res, this.streak);
    if (attack) {
      this.callbacks.onIncomingAttack?.({
        id: `bot-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        type: attack.type,
        label: attack.label
      });
    }

    this.emitState();

    if (res.justWon) {
      this.stopped = true;
      this.callbacks.onRivalFinish?.({
        won: true,
        gameOver: false,
        score: this.state.score,
        maxTile: getMaxTile(this.state.tiles)
      });
      return;
    }

    if (res.gameOver) {
      this.stopped = true;
      this.callbacks.onRivalFinish?.({
        won: false,
        gameOver: true,
        score: this.state.score,
        maxTile: getMaxTile(this.state.tiles)
      });
      return;
    }

    this.scheduleNext();
  }

  receiveAttack(attackType) {
    if (this.stopped) return;
    applyBattleAttack(this.state, attackType);
    this.emitState();
  }

  emitState() {
    this.callbacks.onRivalUpdate?.({
      name: this.profile.name,
      score: this.state.score,
      maxTile: getMaxTile(this.state.tiles),
      moves: this.state.moves,
      board: exportCompactBoard(this.state.tiles)
    });
  }

  stop() {
    this.stopped = true;
    clearTimeout(this.timer);
  }
}
