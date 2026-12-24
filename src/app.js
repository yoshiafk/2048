import {
  buildDailyShareText,
  createGameState,
  DAILY_TARGET_TILE,
  deserializeState,
  getMaxTile,
  GRID_SIZE,
  hasAnyPowerUp,
  serializeState,
  slideBoard,
  useHammer,
  useSwap,
  useUndo
} from './engine.js';
import {
  formatDailyDate,
  getDailyNumber,
  getLocalDateKey,
  getPreviousDateKey
} from './prng.js';
import { ParticleSystem } from './particles.js';
import { sound, triggerHaptic } from './sound.js';

const STORAGE_KEYS = {
  classicState: 'y2048_classic_state_v1',
  classicBest: 'y2048_classic_best_v1',
  dailyStatePrefix: 'y2048_daily_state_v1_',
  dailyMeta: 'y2048_daily_meta_v1',
  theme: 'y2048_theme',
  sound: 'y2048_sound'
};

// DOM References
const el = {
  modeClassicBtn: document.getElementById('mode-classic-btn'),
  modeDailyBtn: document.getElementById('mode-daily-btn'),
  dailyDot: document.getElementById('daily-dot'),

  btnInstall: document.getElementById('btn-install'),
  btnSound: document.getElementById('btn-sound'),
  iconSoundOn: document.getElementById('icon-sound-on'),
  iconSoundOff: document.getElementById('icon-sound-off'),
  btnTheme: document.getElementById('btn-theme'),
  iconSun: document.getElementById('icon-theme-sun'),
  iconMoon: document.getElementById('icon-theme-moon'),
  btnHelp: document.getElementById('btn-help'),
  metaThemeColor: document.getElementById('meta-theme-color'),

  statScore: document.getElementById('stat-score'),
  scoreDelta: document.getElementById('score-delta'),
  statSecondaryLabel: document.getElementById('stat-secondary-label'),
  statSecondaryValue: document.getElementById('stat-secondary-value'),
  pillDailyMeta: document.getElementById('pill-daily-meta'),
  dailyMetaLabel: document.getElementById('daily-meta-label'),
  dailyMetaValue: document.getElementById('daily-meta-value'),
  btnShareInline: document.getElementById('btn-share-inline'),
  btnNewGame: document.getElementById('btn-new-game'),

  statusBanner: document.getElementById('status-banner'),
  statusBadge: document.getElementById('status-badge'),
  statusText: document.getElementById('status-text'),
  streakPill: document.getElementById('streak-pill'),
  btnCancelPowerup: document.getElementById('btn-cancel-powerup'),

  scorePill: document.getElementById('stat-score')?.closest('.stat-pill'),
  board: document.getElementById('board'),
  tileLayer: document.getElementById('tile-layer'),
  particleCanvas: document.getElementById('particle-canvas'),

  boardOverlay: document.getElementById('board-overlay'),
  overlayKicker: document.getElementById('overlay-kicker'),
  overlayTitle: document.getElementById('overlay-title'),
  overlaySubtitle: document.getElementById('overlay-subtitle'),
  overlayStats: document.getElementById('overlay-stats'),
  btnOverlayPrimary: document.getElementById('btn-overlay-primary'),
  btnOverlaySecondary: document.getElementById('btn-overlay-secondary'),
  btnOverlayTertiary: document.getElementById('btn-overlay-tertiary'),

  puUndo: document.getElementById('pu-undo'),
  puSwap: document.getElementById('pu-swap'),
  puHammer: document.getElementById('pu-hammer'),
  puUndoCount: document.getElementById('pu-undo-count'),
  puSwapCount: document.getElementById('pu-swap-count'),
  puHammerCount: document.getElementById('pu-hammer-count'),

  offlineIndicator: document.getElementById('offline-indicator'),
  toast: document.getElementById('toast'),

  helpModal: document.getElementById('help-modal'),
  btnCloseHelp: document.getElementById('btn-close-help'),
  iosInstallModal: document.getElementById('ios-install-modal'),
  btnCloseIos: document.getElementById('btn-close-ios')
};

const particles = new ParticleSystem(el.particleCanvas);

// App Runtime State
let activeMode = 'classic';
let todayKey = getLocalDateKey();
let gameState = null;
let classicBest = Number(localStorage.getItem(STORAGE_KEYS.classicBest) || 0);
let dailyMeta = loadDailyMeta();
let activePowerUp = null; // null | 'swap' | 'hammer'
let swapFirstTileId = null;
let overlayState = null; // null | 'win' | 'daily_clear' | 'daily_crown' | 'gameover'
let tileElements = new Map(); // tileId -> HTMLElement
let retiringNodes = new Set();
let transitionTimers = new Set();
let mergeStreak = 0;
let boardMetrics = { cellSize: 80, gap: 11 };
let toastTimer = null;
let deferredInstallPrompt = null;
let waitingSw = null;

function loadDailyMeta() {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.dailyMeta);
    if (raw) {
      const parsed = JSON.parse(raw);
      return {
        streak: Number(parsed.streak) || 0,
        lastClearedDate: parsed.lastClearedDate || null,
        bestByDate: parsed.bestByDate || {}
      };
    }
  } catch {
    // Ignore storage errors
  }
  return { streak: 0, lastClearedDate: null, bestByDate: {} };
}

function saveDailyMeta() {
  try {
    localStorage.setItem(STORAGE_KEYS.dailyMeta, JSON.stringify(dailyMeta));
  } catch {
    // Ignore storage quota errors
  }
}

function recordDailyCleared(dateKey) {
  if (dailyMeta.lastClearedDate === dateKey) return;
  const yesterday = getPreviousDateKey(dateKey);
  if (dailyMeta.lastClearedDate === yesterday) {
    dailyMeta.streak += 1;
  } else {
    dailyMeta.streak = 1;
  }
  dailyMeta.lastClearedDate = dateKey;
  saveDailyMeta();
}

function loadStateForMode(mode) {
  if (mode === 'daily') {
    todayKey = getLocalDateKey();
    const saved = deserializeState(
      localStorage.getItem(STORAGE_KEYS.dailyStatePrefix + todayKey)
    );
    if (saved && saved.mode === 'daily' && saved.dateKey === todayKey) {
      return saved;
    }
    return createGameState({ mode: 'daily', dateKey: todayKey });
  }

  const saved = deserializeState(localStorage.getItem(STORAGE_KEYS.classicState));
  if (saved && saved.mode === 'classic') {
    return saved;
  }
  return createGameState({ mode: 'classic' });
}

function persistCurrentState() {
  try {
    if (gameState.mode === 'daily') {
      localStorage.setItem(
        STORAGE_KEYS.dailyStatePrefix + gameState.dateKey,
        serializeState(gameState)
      );
      const prevBest = dailyMeta.bestByDate[gameState.dateKey] || 0;
      if (gameState.score > prevBest) {
        dailyMeta.bestByDate[gameState.dateKey] = gameState.score;
        saveDailyMeta();
      }
    } else {
      localStorage.setItem(STORAGE_KEYS.classicState, serializeState(gameState));
      if (gameState.score > classicBest) {
        classicBest = gameState.score;
        localStorage.setItem(STORAGE_KEYS.classicBest, String(classicBest));
      }
    }
  } catch {
    // Ignore private browsing quota errors
  }
}

// ============================================================================
// Board Geometry & Tile Rendering
// ============================================================================

function computeBoardMetrics() {
  const layerRect = el.tileLayer.getBoundingClientRect();
  const styles = getComputedStyle(document.documentElement);
  const gap = parseFloat(styles.getPropertyValue('--board-gap')) || 11;
  const cellSize = (layerRect.width - gap * (GRID_SIZE - 1)) / GRID_SIZE;
  boardMetrics = { cellSize, gap };
  particles.resize();
}

function getTilePosition(row, col) {
  const x = col * (boardMetrics.cellSize + boardMetrics.gap);
  const y = row * (boardMetrics.cellSize + boardMetrics.gap);
  return { x, y };
}

function getTileFontSize(value) {
  const base = boardMetrics.cellSize;
  const digits = String(value).length;
  if (digits <= 2) return `${Math.round(base * 0.44)}px`;
  if (digits === 3) return `${Math.round(base * 0.36)}px`;
  if (digits === 4) return `${Math.round(base * 0.30)}px`;
  return `${Math.round(base * 0.24)}px`;
}

function getTileCenterOnCanvas(row, col) {
  const styles = getComputedStyle(document.documentElement);
  const pad = parseFloat(styles.getPropertyValue('--board-pad')) || 11;
  const { x, y } = getTilePosition(row, col);
  return {
    x: pad + x + boardMetrics.cellSize / 2,
    y: pad + y + boardMetrics.cellSize / 2
  };
}

function createTileElement(tile) {
  const node = document.createElement('div');
  node.className = 'tile';
  node.dataset.id = String(tile.id);
  node.dataset.value = tile.value > 2048 ? 'super' : String(tile.value);

  const inner = document.createElement('div');
  inner.className = 'tile-inner';
  inner.textContent = String(tile.value);
  node.appendChild(inner);

  applyTileGeometry(node, tile);
  return node;
}

function applyTileGeometry(node, tile) {
  const { x, y } = getTilePosition(tile.row, tile.col);
  node.style.width = `${boardMetrics.cellSize.toFixed(2)}px`;
  node.style.height = `${boardMetrics.cellSize.toFixed(2)}px`;
  node.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`;
  const inner = node.firstElementChild;
  if (inner) {
    inner.style.fontSize = getTileFontSize(tile.value);
  }
}

function flushPendingTransitions() {
  for (const timer of transitionTimers) {
    clearTimeout(timer);
  }
  transitionTimers.clear();
  for (const node of retiringNodes) {
    node.remove();
  }
  retiringNodes.clear();
}

function scheduleCleanup(fn, delayMs) {
  const id = setTimeout(() => {
    transitionTimers.delete(id);
    fn();
  }, delayMs);
  transitionTimers.add(id);
  return id;
}

function clearTileDOM() {
  flushPendingTransitions();
  el.tileLayer.innerHTML = '';
  tileElements.clear();
}

function renderTilesFull() {
  clearTileDOM();
  for (const tile of gameState.tiles) {
    const node = createTileElement(tile);
    if (tile.isNew) node.classList.add('is-new-instant');
    el.tileLayer.appendChild(node);
    tileElements.set(tile.id, node);
  }
  updateSwapSelectionVisuals();
}

function triggerBoardJuice(mergeCount, highestValue) {
  el.board.classList.remove('shake-light', 'shake-medium', 'shake-heavy', 'rim-flash');
  void el.board.offsetWidth;

  let shakeClass = null;
  let duration = 220;
  if (highestValue >= 1024 || mergeCount >= 4) {
    shakeClass = 'shake-heavy';
    duration = 340;
  } else if (highestValue >= 256 || mergeCount >= 3) {
    shakeClass = 'shake-medium';
    duration = 260;
  } else if (highestValue >= 32 || mergeCount >= 2) {
    shakeClass = 'shake-light';
    duration = 210;
  }

  if (shakeClass) {
    el.board.classList.add(shakeClass);
    setTimeout(() => el.board.classList.remove(shakeClass), duration);
  }

  if (highestValue >= 128 || mergeCount >= 2) {
    el.board.classList.add('rim-flash');
    setTimeout(() => el.board.classList.remove('rim-flash'), 340);
  }
}

function renderSlideTransition(result, direction) {
  // Cleanly settle any in-flight retiring tiles from a rapid prior move
  flushPendingTransitions();

  const isHorizontal = direction === 'left' || direction === 'right';
  const mergeAxisClass = isHorizontal ? 'is-merged-h' : 'is-merged-v';

  // 1. Glide retiring tiles all the way into their merge destination
  const batchRetired = [];
  for (const retired of result.retiredTiles) {
    const node = tileElements.get(retired.id);
    if (node) {
      node.classList.remove(
        'is-new',
        'is-new-instant',
        'is-merged',
        'is-merged-h',
        'is-merged-v',
        'is-sheen',
        'is-swapped',
        'is-swapping'
      );
      node.classList.add('is-retiring');
      applyTileGeometry(node, retired);
      tileElements.delete(retired.id);
      retiringNodes.add(node);
      batchRetired.push(node);
    }
  }

  if (batchRetired.length > 0) {
    scheduleCleanup(() => {
      for (const node of batchRetired) {
        node.remove();
        retiringNodes.delete(node);
      }
    }, 150);
  }

  // 2. Remove any stale DOM nodes no longer in gameState
  const activeIds = new Set(gameState.tiles.map((t) => t.id));
  for (const [id, node] of tileElements.entries()) {
    if (!activeIds.has(id)) {
      node.remove();
      tileElements.delete(id);
    }
  }

  // 3. Glide surviving tiles & mount delayed merge/spawn tiles so impact feels cohesive
  for (const tile of gameState.tiles) {
    let node = tileElements.get(tile.id);
    if (!node) {
      node = createTileElement(tile);
      if (tile.mergedFrom) {
        node.classList.add('is-merged', mergeAxisClass);
        if (tile.value >= 64) {
          node.classList.add('is-sheen');
        }
      } else if (tile.isNew) {
        node.classList.add('is-new');
      }
      el.tileLayer.appendChild(node);
      tileElements.set(tile.id, node);
    } else {
      node.classList.remove(
        'is-new',
        'is-new-instant',
        'is-merged',
        'is-merged-h',
        'is-merged-v',
        'is-sheen',
        'is-swapped',
        'is-swapping'
      );
      node.dataset.value = tile.value > 2048 ? 'super' : String(tile.value);
      applyTileGeometry(node, tile);
    }
  }

  // 4. Multi-merge & milestone visual choreography timed right at tile impact (~95ms)
  if (result.merges.length > 0) {
    const mergesSnapshot = result.merges;
    const highestVal = result.highestMerged;
    const streakSnapshot = mergeStreak;

    scheduleCleanup(() => {
      const points = mergesSnapshot.map((merge) => {
        const { x, y } = getTileCenterOnCanvas(merge.row, merge.col);
        return { x, y, value: merge.value };
      });
      particles.celebrateMerges(points, {
        highestValue: highestVal,
        streak: streakSnapshot
      });
      triggerBoardJuice(points.length, highestVal);
    }, 95);
  }
}

function repositionAllTiles() {
  computeBoardMetrics();
  if (!gameState) return;
  for (const tile of gameState.tiles) {
    const node = tileElements.get(tile.id);
    if (node) {
      applyTileGeometry(node, tile);
    }
  }
}

// ============================================================================
// HUD, Status Banner, Power-Up Dock & Overlays
// ============================================================================

function popScoreDelta(gain) {
  if (!gain || gain <= 0) return;
  el.scoreDelta.textContent = `+${gain}`;
  el.scoreDelta.classList.remove('is-popping');
  void el.scoreDelta.offsetWidth;
  el.scoreDelta.classList.add('is-popping');
}

function updateHUD() {
  el.statScore.textContent = gameState.score.toLocaleString();

  if (gameState.mode === 'daily') {
    const bestToday = Math.max(
      dailyMeta.bestByDate[gameState.dateKey] || 0,
      gameState.score
    );
    el.statSecondaryLabel.textContent = 'Daily Best';
    el.statSecondaryValue.textContent = bestToday.toLocaleString();

    el.pillDailyMeta.classList.remove('is-hidden');
    if (gameState.dailyCrown) {
      el.dailyMetaLabel.textContent = '👑 Crown';
    } else if (gameState.dailyCleared) {
      el.dailyMetaLabel.textContent = '✓ Cleared';
    } else {
      el.dailyMetaLabel.textContent = `Goal ${DAILY_TARGET_TILE}`;
    }
    el.dailyMetaValue.textContent = `${gameState.moves} mv`;

    el.btnNewGame.textContent = 'Retry';
    el.btnNewGame.title = "Restart today's Daily Challenge (R)";
    el.btnShareInline.classList.toggle(
      'is-hidden',
      !(gameState.dailyCleared || gameState.gameOver)
    );
  } else {
    el.statSecondaryLabel.textContent = 'Best';
    el.statSecondaryValue.textContent = Math.max(classicBest, gameState.score).toLocaleString();
    el.pillDailyMeta.classList.add('is-hidden');
    el.btnNewGame.textContent = 'New';
    el.btnNewGame.title = 'Start a new Classic game (R)';
    el.btnShareInline.classList.add('is-hidden');
  }

  // Daily cleared green dot in mode switch
  const todayCleared =
    dailyMeta.lastClearedDate === todayKey ||
    (gameState.mode === 'daily' && gameState.dailyCleared);
  el.dailyDot.classList.toggle('is-cleared', Boolean(todayCleared));

  // Mode tabs
  el.modeClassicBtn.classList.toggle('is-active', activeMode === 'classic');
  el.modeClassicBtn.setAttribute('aria-selected', String(activeMode === 'classic'));
  el.modeDailyBtn.classList.toggle('is-active', activeMode === 'daily');
  el.modeDailyBtn.setAttribute('aria-selected', String(activeMode === 'daily'));

  updatePowerUpDock();
  updateStatusBanner();
}

function updatePowerUpDock() {
  if (!gameState) return;
  const { undo, swap, hammer } = gameState.charges;

  el.puUndoCount.textContent = String(undo);
  el.puSwapCount.textContent = String(swap);
  el.puHammerCount.textContent = String(hammer);

  el.puUndo.disabled = undo <= 0 || gameState.undoStack.length === 0;
  el.puSwap.disabled = swap <= 0 || gameState.tiles.length < 2;
  el.puHammer.disabled = hammer <= 0 || gameState.tiles.length <= 1;

  el.puSwap.classList.toggle('is-armed', activePowerUp === 'swap');
  el.puHammer.classList.toggle('is-armed', activePowerUp === 'hammer');

  el.board.classList.toggle('mode-swap', activePowerUp === 'swap');
  el.board.classList.toggle('mode-hammer', activePowerUp === 'hammer');
}

function updateStatusBanner() {
  if (!gameState) return;
  el.statusBanner.classList.remove('is-targeting', 'is-targeting-hammer');
  el.btnCancelPowerup.classList.add('is-hidden');
  el.streakPill.classList.add('is-hidden');
  el.streakPill.classList.remove('is-hot');

  if (activePowerUp === 'swap') {
    el.statusBanner.classList.add('is-targeting');
    el.statusBadge.classList.remove('is-hidden');
    el.statusBadge.textContent = 'SWAP';
    el.statusText.textContent = swapFirstTileId
      ? 'Now tap the second tile to trade places.'
      : 'Tap any tile to pick it up.';
    el.btnCancelPowerup.classList.remove('is-hidden');
    return;
  }

  if (activePowerUp === 'hammer') {
    el.statusBanner.classList.add('is-targeting-hammer');
    el.statusBadge.classList.remove('is-hidden');
    el.statusBadge.textContent = 'HAMMER';
    el.statusText.textContent = 'Tap any tile to shatter it off the board.';
    el.btnCancelPowerup.classList.remove('is-hidden');
    return;
  }

  if (mergeStreak >= 2) {
    el.streakPill.classList.remove('is-hidden');
    el.streakPill.textContent =
      mergeStreak >= 5 ? `⚡ ${mergeStreak}× HOT` : `🔥 ${mergeStreak}× CHAIN`;
    if (mergeStreak >= 4) {
      el.streakPill.classList.add('is-hot');
    }
  }

  if (gameState.mode === 'daily') {
    const num = getDailyNumber(gameState.dateKey);
    const dateLabel = formatDailyDate(gameState.dateKey);
    el.statusBadge.classList.remove('is-hidden');
    el.statusBadge.textContent = `#${num}`;
    const streakPart = dailyMeta.streak > 0 ? ` • 🔥 ${dailyMeta.streak}d streak` : '';
    el.statusText.textContent = `${dateLabel}${streakPart}`;
  } else {
    el.statusBadge.classList.add('is-hidden');
    const maxTile = getMaxTile(gameState.tiles);
    if (maxTile < 256) {
      el.statusText.textContent = 'Forge 256 to unlock +1 Undo • Reach 2048.';
    } else if (maxTile < 512) {
      el.statusText.textContent = 'Forge 512 to unlock +1 Swap.';
    } else if (maxTile < 1024) {
      el.statusText.textContent = 'Forge 1024 to unlock +1 Hammer.';
    } else if (maxTile < 2048) {
      el.statusText.textContent = 'One step from 2048 — forge it to refill all power-ups!';
    } else {
      el.statusText.textContent = `Endless run • Highest ceramic tile: ${maxTile}`;
    }
  }
}

function updateSwapSelectionVisuals() {
  for (const [id, node] of tileElements.entries()) {
    node.classList.toggle('is-swap-selected', activePowerUp === 'swap' && id === swapFirstTileId);
  }
}

function showOverlay(kind) {
  overlayState = kind;
  el.boardOverlay.classList.remove('is-hidden');
  el.overlayStats.classList.add('is-hidden');
  el.btnOverlayTertiary.classList.add('is-hidden');

  const maxTile = getMaxTile(gameState.tiles);
  const renderStats = () => {
    el.overlayStats.classList.remove('is-hidden');
    el.overlayStats.innerHTML = `
      <div class="overlay-stat-box"><strong>${gameState.score.toLocaleString()}</strong><span>Score</span></div>
      <div class="overlay-stat-box"><strong>${maxTile}</strong><span>Best Tile</span></div>
      <div class="overlay-stat-box"><strong>${gameState.moves}</strong><span>Moves</span></div>
    `;
  };

  if (kind === 'win') {
    el.overlayKicker.textContent = 'MILESTONE';
    el.overlayTitle.textContent = '2048 Forged!';
    el.overlaySubtitle.textContent = 'All power-ups recharged (+1 each). Keep pushing for 4096.';
    renderStats();
    el.btnOverlayPrimary.textContent = 'Keep Playing';
    el.btnOverlaySecondary.textContent = 'New Game';
    return;
  }

  if (kind === 'daily_clear') {
    const num = getDailyNumber(gameState.dateKey);
    el.overlayKicker.textContent = `DAILY #${num} CLEARED`;
    el.overlayTitle.textContent = '1024 Reached!';
    el.overlaySubtitle.textContent = `Daily streak: ${dailyMeta.streak} day${dailyMeta.streak === 1 ? '' : 's'}. Keep going for the 2048 Crown!`;
    renderStats();
    el.btnOverlayPrimary.textContent = 'Chase 2048 Crown';
    el.btnOverlaySecondary.textContent = 'Share Result';
    el.btnOverlayTertiary.classList.remove('is-hidden');
    el.btnOverlayTertiary.textContent = 'Retry Seed';
    return;
  }

  if (kind === 'daily_crown') {
    const num = getDailyNumber(gameState.dateKey);
    el.overlayKicker.textContent = `DAILY #${num} CROWN`;
    el.overlayTitle.textContent = '2048 Mastered!';
    el.overlaySubtitle.textContent = 'You conquered today’s seeded puzzle all the way to 2048.';
    renderStats();
    el.btnOverlayPrimary.textContent = 'Share Result';
    el.btnOverlaySecondary.textContent = 'Keep Playing';
    return;
  }

  // Game Over
  const canRescue = hasAnyPowerUp(gameState);
  el.overlayKicker.textContent = gameState.mode === 'daily' ? 'NO MOVES LEFT' : 'BOARD LOCKED';
  el.overlayTitle.textContent = canRescue ? 'Out of Moves' : 'Game Over';
  el.overlaySubtitle.textContent = canRescue
    ? 'You still have power-ups left — use Undo, Swap, or Hammer to rescue this run!'
    : 'No adjacent matches remain. Ready for another round?';
  renderStats();

  if (canRescue) {
    el.btnOverlayPrimary.textContent = 'Use Power-Up';
    el.btnOverlaySecondary.textContent = gameState.mode === 'daily' ? 'Retry Daily' : 'New Game';
  } else {
    el.btnOverlayPrimary.textContent = gameState.mode === 'daily' ? 'Retry Daily' : 'Play Again';
    el.btnOverlaySecondary.textContent = gameState.mode === 'daily' ? 'Share Result' : 'Switch to Daily';
  }
}

function hideOverlay() {
  overlayState = null;
  el.boardOverlay.classList.add('is-hidden');
}

function showToast(message, { duration = 2600, onClick = null } = {}) {
  clearTimeout(toastTimer);
  el.toast.textContent = message;
  el.toast.classList.remove('is-hidden', 'is-clickable');
  el.toast.onclick = null;

  if (onClick) {
    el.toast.classList.add('is-clickable');
    el.toast.onclick = () => {
      onClick();
      el.toast.classList.add('is-hidden');
    };
  }

  if (duration > 0) {
    toastTimer = setTimeout(() => {
      el.toast.classList.add('is-hidden');
    }, duration);
  }
}

// ============================================================================
// Gameplay Actions
// ============================================================================

function cancelPowerUpMode() {
  activePowerUp = null;
  swapFirstTileId = null;
  updateSwapSelectionVisuals();
  updatePowerUpDock();
  updateStatusBanner();
}

function bumpBoard(direction) {
  const cls = `bump-${direction}`;
  el.board.classList.remove('bump-left', 'bump-right', 'bump-up', 'bump-down');
  void el.board.offsetWidth;
  el.board.classList.add(cls);
  setTimeout(() => el.board.classList.remove(cls), 120);
}

function pulseScorePill() {
  if (!el.scorePill) return;
  el.scorePill.classList.remove('is-pulsing');
  void el.scorePill.offsetWidth;
  el.scorePill.classList.add('is-pulsing');
  setTimeout(() => el.scorePill.classList.remove('is-pulsing'), 280);
}

function handleSlide(direction) {
  if (overlayState) return;
  if (activePowerUp) {
    cancelPowerUpMode();
  }

  sound.unlock();

  const result = slideBoard(gameState, direction);
  if (!result.moved) {
    bumpBoard(direction);
    sound.playBump(0);
    triggerHaptic(6);
    return;
  }

  mergeStreak = result.merges.length > 0 ? mergeStreak + 1 : 0;

  renderSlideTransition(result, direction);
  persistCurrentState();

  sound.playSlide(0);
  if (result.merges.length > 0) {
    popScoreDelta(result.scoreGain);
    if (result.merges.length >= 2 || result.highestMerged >= 32) {
      pulseScorePill();
    }
    // Scheduled synchronously on Web Audio hardware clock (no setTimeout dropouts!)
    sound.playMerge(result.highestMerged, result.merges.length, mergeStreak, 0.068);
    triggerHaptic(
      result.merges.length >= 2 || result.highestMerged >= 128 ? [12, 18, 14] : 10
    );
  } else {
    triggerHaptic(5);
  }

  if (result.unlockedRewards.length > 0) {
    showToast(result.unlockedRewards[result.unlockedRewards.length - 1].label);
    if (!result.justWon) {
      sound.playMilestone(0.15);
    }
  }

  if (result.justDailyCleared) {
    recordDailyCleared(gameState.dateKey);
    sound.playVictory(0.13);
    updateHUD();
    setTimeout(() => showOverlay('daily_clear'), 260);
    return;
  }

  if (result.justDailyCrown) {
    recordDailyCleared(gameState.dateKey);
    sound.playVictory(0.13);
    updateHUD();
    setTimeout(() => showOverlay('daily_crown'), 260);
    return;
  }

  if (result.justWon && !gameState.keepPlaying) {
    sound.playVictory(0.13);
    updateHUD();
    setTimeout(() => showOverlay('win'), 260);
    return;
  }

  updateHUD();

  if (result.gameOver) {
    sound.playGameOver(0.26);
    setTimeout(() => showOverlay('gameover'), 280);
  }
}

function handleUndoAction() {
  if (activePowerUp) cancelPowerUpMode();
  sound.unlock();
  const res = useUndo(gameState);
  if (!res.ok) {
    showToast(res.reason === 'no_charges' ? 'No Undo charges left' : 'Nothing to undo yet');
    return;
  }

  mergeStreak = 0;
  hideOverlay();
  persistCurrentState();
  renderTilesFull();
  sound.playUndo(0);
  triggerHaptic(10);
  updateHUD();
}

function toggleTargetingPowerUp(type) {
  if (overlayState === 'gameover') {
    hideOverlay();
  } else if (overlayState) {
    return;
  }

  if (activePowerUp === type) {
    cancelPowerUpMode();
    return;
  }

  if (type === 'swap' && (gameState.charges.swap <= 0 || gameState.tiles.length < 2)) {
    return;
  }
  if (type === 'hammer' && (gameState.charges.hammer <= 0 || gameState.tiles.length <= 1)) {
    return;
  }

  activePowerUp = type;
  swapFirstTileId = null;
  updateSwapSelectionVisuals();
  updatePowerUpDock();
  updateStatusBanner();
  triggerHaptic(8);
}

function handleTileClick(tileId) {
  if (!activePowerUp) return;

  if (activePowerUp === 'hammer') {
    const targetTile = gameState.tiles.find((t) => t.id === tileId);
    if (!targetTile) return;

    const { x, y } = getTileCenterOnCanvas(targetTile.row, targetTile.col);
    const val = targetTile.value;
    const res = useHammer(gameState, tileId);
    if (!res.ok) {
      showToast('Cannot smash the last tile on the board');
      cancelPowerUpMode();
      return;
    }

    const node = tileElements.get(tileId);
    if (node) {
      node.remove();
      tileElements.delete(tileId);
    }

    particles.burst(x, y, val, { count: 22, smash: true });
    sound.playHammer();
    triggerHaptic([16, 20, 10]);

    cancelPowerUpMode();
    persistCurrentState();
    updateHUD();

    if (res.gameOver) {
      setTimeout(() => showOverlay('gameover'), 240);
    }
    return;
  }

  if (activePowerUp === 'swap') {
    if (swapFirstTileId === null) {
      swapFirstTileId = tileId;
      updateSwapSelectionVisuals();
      updateStatusBanner();
      triggerHaptic(6);
      return;
    }

    if (swapFirstTileId === tileId) {
      swapFirstTileId = null;
      updateSwapSelectionVisuals();
      updateStatusBanner();
      return;
    }

    const res = useSwap(gameState, swapFirstTileId, tileId);
    if (!res.ok) {
      cancelPowerUpMode();
      return;
    }

    const nodeA = tileElements.get(res.tileA.id);
    const nodeB = tileElements.get(res.tileB.id);
    if (nodeA) {
      nodeA.classList.remove('is-new', 'is-new-instant', 'is-merged', 'is-swapped');
      nodeA.classList.add('is-swapping', 'is-swapped');
      applyTileGeometry(nodeA, res.tileA);
    }
    if (nodeB) {
      nodeB.classList.remove('is-new', 'is-new-instant', 'is-merged', 'is-swapped');
      nodeB.classList.add('is-swapping', 'is-swapped');
      applyTileGeometry(nodeB, res.tileB);
    }
    scheduleCleanup(() => {
      nodeA?.classList.remove('is-swapping', 'is-swapped');
      nodeB?.classList.remove('is-swapping', 'is-swapped');
    }, 240);

    sound.playSwap();
    triggerHaptic([10, 16, 10]);

    cancelPowerUpMode();
    persistCurrentState();
    updateHUD();

    if (res.gameOver) {
      setTimeout(() => showOverlay('gameover'), 260);
    }
  }
}

function startFreshGame(mode = activeMode) {
  mergeStreak = 0;
  hideOverlay();
  todayKey = getLocalDateKey();
  gameState = createGameState({ mode, dateKey: todayKey });
  cancelPowerUpMode();
  persistCurrentState();
  renderTilesFull();
  updateHUD();
}

function switchMode(mode) {
  if (mode === activeMode && gameState) return;
  activeMode = mode;
  mergeStreak = 0;
  hideOverlay();
  gameState = loadStateForMode(mode);
  cancelPowerUpMode();
  persistCurrentState();
  renderTilesFull();
  updateHUD();

  if (gameState.gameOver) {
    showOverlay('gameover');
  }
}

async function shareDailyResult() {
  const text = buildDailyShareText(gameState, dailyMeta.streak);
  try {
    if (navigator.share) {
      await navigator.share({
        title: '2048 Daily Challenge',
        text
      });
      return;
    }
  } catch (err) {
    if (err && err.name === 'AbortError') return;
  }

  try {
    await navigator.clipboard.writeText(text);
    showToast('Daily result copied to clipboard!');
  } catch {
    showToast('Share copied — ready to paste!');
  }
}

// ============================================================================
// Theme, Sound, Inputs & PWA Lifecycle
// ============================================================================

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem(STORAGE_KEYS.theme, theme);
  el.metaThemeColor.setAttribute('content', theme === 'dark' ? '#171513' : '#F6F2EA');
  el.iconSun.classList.toggle('is-hidden', theme === 'light');
  el.iconMoon.classList.toggle('is-hidden', theme === 'dark');
}

function initThemeAndSound() {
  const currentTheme = document.documentElement.getAttribute('data-theme') || 'light';
  el.iconSun.classList.toggle('is-hidden', currentTheme === 'light');
  el.iconMoon.classList.toggle('is-hidden', currentTheme === 'dark');

  const savedSound = localStorage.getItem(STORAGE_KEYS.sound);
  const soundOn = savedSound !== 'off';
  sound.setEnabled(soundOn);
  el.btnSound.setAttribute('aria-pressed', String(soundOn));
  el.btnSound.title = soundOn ? 'Sound on' : 'Sound muted';
  el.iconSoundOn.classList.toggle('is-hidden', !soundOn);
  el.iconSoundOff.classList.toggle('is-hidden', soundOn);
}

function initInputs() {
  // Mode tabs
  el.modeClassicBtn.addEventListener('click', () => switchMode('classic'));
  el.modeDailyBtn.addEventListener('click', () => switchMode('daily'));

  // Utility buttons
  el.btnTheme.addEventListener('click', () => {
    const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    applyTheme(next);
  });

  el.btnSound.addEventListener('click', () => {
    const next = !sound.enabled;
    sound.setEnabled(next);
    localStorage.setItem(STORAGE_KEYS.sound, next ? 'on' : 'off');
    el.btnSound.setAttribute('aria-pressed', String(next));
    el.btnSound.title = next ? 'Sound on' : 'Sound muted';
    el.iconSoundOn.classList.toggle('is-hidden', !next);
    el.iconSoundOff.classList.toggle('is-hidden', next);
    if (next) sound.playSlide();
  });

  el.btnHelp.addEventListener('click', () => el.helpModal.classList.remove('is-hidden'));
  el.btnCloseHelp.addEventListener('click', () => el.helpModal.classList.add('is-hidden'));
  el.helpModal.addEventListener('click', (e) => {
    if (e.target === el.helpModal) el.helpModal.classList.add('is-hidden');
  });

  el.btnCloseIos.addEventListener('click', () => el.iosInstallModal.classList.add('is-hidden'));
  el.iosInstallModal.addEventListener('click', (e) => {
    if (e.target === el.iosInstallModal) el.iosInstallModal.classList.add('is-hidden');
  });

  // HUD controls
  el.btnNewGame.addEventListener('click', () => startFreshGame(activeMode));
  el.btnShareInline.addEventListener('click', () => shareDailyResult());
  el.btnCancelPowerup.addEventListener('click', () => cancelPowerUpMode());

  // Power-up dock
  el.puUndo.addEventListener('click', () => handleUndoAction());
  el.puSwap.addEventListener('click', () => toggleTargetingPowerUp('swap'));
  el.puHammer.addEventListener('click', () => toggleTargetingPowerUp('hammer'));

  // Tile click for Swap / Hammer targeting
  el.tileLayer.addEventListener('click', (e) => {
    if (!activePowerUp) return;
    const tileEl = e.target.closest('.tile:not(.is-retiring)');
    if (!tileEl) return;
    const tileId = Number(tileEl.dataset.id);
    if (Number.isFinite(tileId)) {
      handleTileClick(tileId);
    }
  });

  // Overlay buttons
  el.btnOverlayPrimary.addEventListener('click', () => {
    if (overlayState === 'win') {
      gameState.keepPlaying = true;
      persistCurrentState();
      hideOverlay();
    } else if (overlayState === 'daily_clear') {
      hideOverlay();
    } else if (overlayState === 'daily_crown') {
      shareDailyResult();
    } else if (overlayState === 'gameover') {
      if (hasAnyPowerUp(gameState)) {
        hideOverlay();
        showToast('Pick Undo, Swap, or Hammer below to rescue your board!');
      } else {
        startFreshGame(activeMode);
      }
    }
  });

  el.btnOverlaySecondary.addEventListener('click', () => {
    if (overlayState === 'win') {
      startFreshGame(activeMode);
    } else if (overlayState === 'daily_clear') {
      shareDailyResult();
    } else if (overlayState === 'daily_crown') {
      hideOverlay();
    } else if (overlayState === 'gameover') {
      if (hasAnyPowerUp(gameState)) {
        startFreshGame(activeMode);
      } else if (gameState.mode === 'daily') {
        shareDailyResult();
      } else {
        switchMode('daily');
      }
    }
  });

  el.btnOverlayTertiary.addEventListener('click', () => {
    if (overlayState === 'daily_clear') {
      startFreshGame('daily');
    }
  });

  // Keyboard Controls
  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;

    if (!el.helpModal.classList.contains('is-hidden')) {
      if (e.key === 'Escape') el.helpModal.classList.add('is-hidden');
      return;
    }
    if (!el.iosInstallModal.classList.contains('is-hidden')) {
      if (e.key === 'Escape') el.iosInstallModal.classList.add('is-hidden');
      return;
    }

    const key = e.key.toLowerCase();
    if (key === 'escape' && activePowerUp) {
      e.preventDefault();
      cancelPowerUpMode();
      return;
    }

    const dirMap = {
      arrowup: 'up',
      w: 'up',
      arrowdown: 'down',
      s: 'down',
      arrowleft: 'left',
      a: 'left',
      arrowright: 'right',
      d: 'right'
    };

    if (dirMap[key]) {
      e.preventDefault();
      handleSlide(dirMap[key]);
      return;
    }

    if (key === 'z') {
      e.preventDefault();
      handleUndoAction();
    } else if (key === 'x') {
      e.preventDefault();
      toggleTargetingPowerUp('swap');
    } else if (key === 'c') {
      e.preventDefault();
      toggleTargetingPowerUp('hammer');
    } else if (key === 'r') {
      e.preventDefault();
      startFreshGame(activeMode);
    }
  });

  // Touch & Pointer Swipe Controls on Board — fires immediately on drag threshold for instant feel
  let pointerStart = null;
  const SWIPE_MOVE_THRESHOLD = 24;
  const SWIPE_UP_THRESHOLD = 18;

  el.board.addEventListener('pointerdown', (e) => {
    if (activePowerUp || overlayState) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    pointerStart = { x: e.clientX, y: e.clientY, id: e.pointerId, triggered: false };
    try {
      el.board.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events without active pointer
    }
  });

  el.board.addEventListener('pointermove', (e) => {
    if (!pointerStart || pointerStart.triggered || e.pointerId !== pointerStart.id) return;
    const dx = e.clientX - pointerStart.x;
    const dy = e.clientY - pointerStart.y;
    if (Math.hypot(dx, dy) < SWIPE_MOVE_THRESHOLD) return;

    pointerStart.triggered = true;
    if (Math.abs(dx) > Math.abs(dy)) {
      handleSlide(dx > 0 ? 'right' : 'left');
    } else {
      handleSlide(dy > 0 ? 'down' : 'up');
    }
  });

  el.board.addEventListener('pointerup', (e) => {
    if (!pointerStart || e.pointerId !== pointerStart.id) return;
    const { x, y, triggered } = pointerStart;
    pointerStart = null;
    if (triggered) return;

    const dx = e.clientX - x;
    const dy = e.clientY - y;
    if (Math.hypot(dx, dy) < SWIPE_UP_THRESHOLD) return;
    if (Math.abs(dx) > Math.abs(dy)) {
      handleSlide(dx > 0 ? 'right' : 'left');
    } else {
      handleSlide(dy > 0 ? 'down' : 'up');
    }
  });

  el.board.addEventListener('pointercancel', () => {
    pointerStart = null;
  });

  // Keep Web Audio unlocked across desktop, mobile Safari/Chrome, and PWA background/resume cycles
  const unlockAudio = () => sound.unlock();
  window.addEventListener('pointerdown', unlockAudio, { passive: true });
  window.addEventListener('touchstart', unlockAudio, { passive: true });
  window.addEventListener('keydown', unlockAudio, { passive: true });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      sound.unlock();
    }
  });

  // Resize observer keeps tile pixel coordinates razor-sharp
  const ro = new ResizeObserver(() => repositionAllTiles());
  ro.observe(el.board);
}

function initPWA() {
  const updateOnlineStatus = () => {
    const online = navigator.onLine;
    el.offlineIndicator.textContent = online ? 'Offline ready' : 'Playing offline';
    el.offlineIndicator.classList.toggle('is-offline', !online);
  };
  window.addEventListener('online', updateOnlineStatus);
  window.addEventListener('offline', updateOnlineStatus);
  updateOnlineStatus();

  const isStandalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true;

  const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
  if (isIos && !isStandalone) {
    el.btnInstall.classList.remove('is-hidden');
  }

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    el.btnInstall.classList.remove('is-hidden');
  });

  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    el.btnInstall.classList.add('is-hidden');
    showToast('2048 installed! Ready offline.');
  });

  el.btnInstall.addEventListener('click', async () => {
    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      const { outcome } = await deferredInstallPrompt.userChoice;
      if (outcome === 'accepted') {
        deferredInstallPrompt = null;
        el.btnInstall.classList.add('is-hidden');
      }
    } else if (isIos) {
      el.iosInstallModal.classList.remove('is-hidden');
    }
  });

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker
      .register('/sw.js')
      .then((reg) => {
        if (reg.waiting) {
          waitingSw = reg.waiting;
          promptSwReload();
        }
        reg.addEventListener('updatefound', () => {
          const installing = reg.installing;
          if (!installing) return;
          installing.addEventListener('statechange', () => {
            if (installing.state === 'installed' && navigator.serviceWorker.controller) {
              waitingSw = installing;
              promptSwReload();
            }
          });
        });
      })
      .catch(() => {
        // Ignore service worker registration failures in restricted contexts
      });

    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    });
  }
}

function promptSwReload() {
  showToast('New version ready — tap to update', {
    duration: 0,
    onClick: () => {
      if (waitingSw) {
        waitingSw.postMessage({ type: 'SKIP_WAITING' });
      }
    }
  });
}

// ============================================================================
// Bootstrap
// ============================================================================

function init() {
  initThemeAndSound();
  initInputs();
  initPWA();

  // Support PWA shortcut URLs (?mode=daily or ?mode=classic)
  const params = new URLSearchParams(window.location.search);
  const initialMode = params.get('mode') === 'daily' ? 'daily' : 'classic';

  computeBoardMetrics();
  switchMode(initialMode);
}

init();
