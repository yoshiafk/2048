import {
  applyBattleAttack,
  BATTLE_DURATION_SEC,
  buildDailyShareText,
  computeBattleAttack,
  createGameState,
  DAILY_TARGET_TILE,
  deserializeState,
  exportCompactBoard,
  getMaxTile,
  GRID_SIZE,
  hasAnyPowerUp,
  isFrozenTile,
  isStoneTile,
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
import { BattleBot } from './bot.js';
import { OnlineBattleClient } from './battle.js';

const STORAGE_KEYS = {
  classicState: 'y2048_classic_state_v1',
  classicBest: 'y2048_classic_best_v1',
  dailyStatePrefix: 'y2048_daily_state_v1_',
  dailyMeta: 'y2048_daily_meta_v1',
  nickname: 'y2048_nickname_v1',
  theme: 'y2048_theme',
  sound: 'y2048_sound'
};

// DOM References
const el = {
  appShell: document.querySelector('.app-shell'),
  modeClassicBtn: document.getElementById('mode-classic-btn'),
  modeDailyBtn: document.getElementById('mode-daily-btn'),
  modeBattleBtn: document.getElementById('mode-battle-btn'),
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

  // Battle Lobby & HUD
  battleLobby: document.getElementById('battle-lobby'),
  battleNickname: document.getElementById('battle-nickname'),
  diffBtns: Array.from(document.querySelectorAll('.diff-btn')),
  btnBattleAi: document.getElementById('btn-battle-ai'),
  lobbyOnlineControls: document.getElementById('lobby-online-controls'),
  btnBattleCreate: document.getElementById('btn-battle-create'),
  battleCodeInput: document.getElementById('battle-code-input'),
  btnBattleJoin: document.getElementById('btn-battle-join'),
  lobbyWaiting: document.getElementById('lobby-waiting'),
  waitingRoomCode: document.getElementById('waiting-room-code'),
  waitingStatus: document.getElementById('waiting-status'),
  btnCopyInvite: document.getElementById('btn-copy-invite'),
  btnCancelRoom: document.getElementById('btn-cancel-room'),

  battleHud: document.getElementById('battle-hud'),
  rivalMiniboard: document.getElementById('rival-miniboard'),
  rivalName: document.getElementById('rival-name'),
  battleTransport: document.getElementById('battle-transport'),
  rivalScore: document.getElementById('rival-score'),
  battleLead: document.getElementById('battle-lead'),
  battleTimer: document.getElementById('battle-timer'),
  btnBattleLeave: document.getElementById('btn-battle-leave'),
  incomingBar: document.getElementById('incoming-attack-bar'),
  incomingText: document.getElementById('incoming-attack-text'),
  incomingFill: document.getElementById('incoming-attack-fill'),

  // Standard HUD & Board
  hudBar: document.getElementById('hud-bar'),
  statScore: document.getElementById('stat-score'),
  scoreDelta: document.getElementById('score-delta'),
  scorePill: document.getElementById('stat-score')?.closest('.stat-pill'),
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

  boardFrame: document.getElementById('board-frame'),
  board: document.getElementById('board'),
  tileLayer: document.getElementById('tile-layer'),
  particleCanvas: document.getElementById('particle-canvas'),
  powerupDock: document.getElementById('powerup-dock'),

  boardOverlay: document.getElementById('board-overlay'),
  overlayKicker: document.getElementById('overlay-kicker'),
  overlayTitle: document.getElementById('overlay-title'),
  overlaySubtitle: document.getElementById('overlay-subtitle'),
  overlayStats: document.getElementById('overlay-stats'),
  overlayActions: document.getElementById('overlay-actions'),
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
let activeMode = 'classic'; // 'classic' | 'daily' | 'battle'
let todayKey = getLocalDateKey();
let gameState = null;
let classicBest = Number(localStorage.getItem(STORAGE_KEYS.classicBest) || 0);
let dailyMeta = loadDailyMeta();
let activePowerUp = null; // null | 'swap' | 'hammer'
let swapFirstTileId = null;
let overlayState = null; // null | 'win' | 'daily_clear' | 'daily_crown' | 'gameover' | 'battle_countdown' | 'battle_result'
let tileElements = new Map();
let retiringNodes = new Set();
let transitionTimers = new Set();
let mergeStreak = 0;
let boardMetrics = { cellSize: 80, gap: 11 };
let toastTimer = null;
let deferredInstallPrompt = null;
let waitingSw = null;

// Battle Runtime State
let battleDifficulty = 'pro';
let battle = {
  phase: 'lobby', // 'lobby' | 'waiting' | 'countdown' | 'playing' | 'finished'
  kind: null, // 'ai' | 'online'
  roomCode: null,
  seed: null,
  bot: null,
  online: null,
  rival: { name: 'Rival', score: 0, maxTile: 2, board: new Array(16).fill(0) },
  timeLeft: BATTLE_DURATION_SEC,
  clockTimer: null,
  countdownTimers: [],
  pendingAttack: null, // { id, type, label, timerId, rafId, startedAt, durationMs }
  stats: { attacksSent: 0, attacksBlocked: 0 }
};

function initMiniBoardDOM() {
  el.rivalMiniboard.innerHTML = '';
  for (let i = 0; i < 16; i++) {
    const cell = document.createElement('div');
    cell.className = 'mini-cell';
    el.rivalMiniboard.appendChild(cell);
  }
}

function renderRivalMiniBoard(cells) {
  const nodes = el.rivalMiniboard.children;
  for (let i = 0; i < 16; i++) {
    const node = nodes[i];
    if (!node) continue;
    const v = cells?.[i] || 0;
    if (v === 0) {
      delete node.dataset.tier;
    } else if (v === -1) {
      node.dataset.tier = 'stone';
    } else if (v < -1) {
      node.dataset.tier = 'frozen';
    } else if (v <= 4) {
      node.dataset.tier = 'low';
    } else if (v <= 16) {
      node.dataset.tier = 'mid';
    } else if (v <= 64) {
      node.dataset.tier = 'high';
    } else {
      node.dataset.tier = 'gold';
    }
  }
}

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
  } catch {}
  return { streak: 0, lastClearedDate: null, bestByDate: {} };
}

function saveDailyMeta() {
  try {
    localStorage.setItem(STORAGE_KEYS.dailyMeta, JSON.stringify(dailyMeta));
  } catch {}
}

function recordDailyCleared(dateKey) {
  if (dailyMeta.lastClearedDate === dateKey) return;
  const yesterday = getPreviousDateKey(dateKey);
  dailyMeta.streak = dailyMeta.lastClearedDate === yesterday ? dailyMeta.streak + 1 : 1;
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
  if (!gameState || gameState.mode === 'battle') return;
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
  } catch {}
}

// ============================================================================
// Board Geometry & Tile Rendering
// ============================================================================

function computeBoardMetrics() {
  const layerRect = el.tileLayer.getBoundingClientRect();
  if (!layerRect.width) return;
  const styles = getComputedStyle(document.documentElement);
  const gap = parseFloat(styles.getPropertyValue('--board-gap')) || 11;
  const cellSize = (layerRect.width - gap * (GRID_SIZE - 1)) / GRID_SIZE;
  boardMetrics = { cellSize, gap };
  particles.resize();
}

function getTilePosition(row, col) {
  return {
    x: col * (boardMetrics.cellSize + boardMetrics.gap),
    y: row * (boardMetrics.cellSize + boardMetrics.gap)
  };
}

function getTileFontSize(tile) {
  const base = boardMetrics.cellSize;
  if (isStoneTile(tile)) return `${Math.round(base * 0.42)}px`;
  const digits = String(tile.value).length;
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

function syncTileDecorations(node, tile) {
  const stone = isStoneTile(tile);
  const frozen = isFrozenTile(tile);

  node.classList.toggle('is-stone', stone);
  node.classList.toggle('is-frozen', frozen);
  node.dataset.value = stone ? 'stone' : tile.value > 2048 ? 'super' : String(tile.value);

  const inner = node.firstElementChild;
  if (!inner) return;

  let badge = inner.querySelector('.tile-hazard-badge');
  if (stone) {
    inner.childNodes[0].textContent = '🪨';
    if (!badge) {
      badge = document.createElement('span');
      badge.className = 'tile-hazard-badge';
      inner.appendChild(badge);
    }
    badge.textContent = String(tile.stoneTurns || 1);
  } else {
    inner.childNodes[0].textContent = String(tile.value);
    if (frozen) {
      if (!badge) {
        badge = document.createElement('span');
        badge.className = 'tile-hazard-badge';
        inner.appendChild(badge);
      }
      badge.textContent = `❄${tile.frozenTurns}`;
    } else if (badge) {
      badge.remove();
    }
  }
}

function createTileElement(tile) {
  const node = document.createElement('div');
  node.className = 'tile';
  node.dataset.id = String(tile.id);

  const inner = document.createElement('div');
  inner.className = 'tile-inner';
  inner.appendChild(document.createTextNode(''));
  node.appendChild(inner);

  syncTileDecorations(node, tile);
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
    inner.style.fontSize = getTileFontSize(tile);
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
  if (!gameState) return;
  for (const tile of gameState.tiles) {
    const node = createTileElement(tile);
    if (tile.isNew) node.classList.add('is-new-instant');
    el.tileLayer.appendChild(node);
    tileElements.set(tile.id, node);
  }
  updateSwapSelectionVisuals();
}

function triggerBoardJuice(mergeCount, highestValue, forceHeavy = false) {
  el.board.classList.remove('shake-light', 'shake-medium', 'shake-heavy', 'rim-flash');
  void el.board.offsetWidth;

  let shakeClass = null;
  let duration = 220;
  if (forceHeavy || highestValue >= 1024 || mergeCount >= 4) {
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
  flushPendingTransitions();

  const isHorizontal = direction === 'left' || direction === 'right';
  const mergeAxisClass = isHorizontal ? 'is-merged-h' : 'is-merged-v';

  // 1. Glide retiring merge source tiles cleanly into destination
  const batchRetired = [];
  for (const retired of result.retiredTiles) {
    const node = tileElements.get(retired.id);
    if (node) {
      node.classList.remove(
        'is-new', 'is-new-instant', 'is-merged', 'is-merged-h',
        'is-merged-v', 'is-sheen', 'is-swapped', 'is-swapping'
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

  // 2. Burst crumbled stones cleanly
  if (result.crumbledStones?.length > 0) {
    for (const stone of result.crumbledStones) {
      const { x, y } = getTileCenterOnCanvas(stone.row, stone.col);
      particles.burst(x, y, 4, { count: 14, smash: true });
    }
  }

  // 3. Remove stale DOM nodes (e.g. crumbled stones)
  const activeIds = new Set(gameState.tiles.map((t) => t.id));
  for (const [id, node] of tileElements.entries()) {
    if (!activeIds.has(id)) {
      node.remove();
      tileElements.delete(id);
    }
  }

  // 4. Glide surviving tiles & mount new merged/spawned tiles
  for (const tile of gameState.tiles) {
    let node = tileElements.get(tile.id);
    if (!node) {
      node = createTileElement(tile);
      if (tile.mergedFrom) {
        node.classList.add('is-merged', mergeAxisClass);
        if (tile.value >= 64) node.classList.add('is-sheen');
      } else if (tile.isNew) {
        node.classList.add('is-new');
      }
      el.tileLayer.appendChild(node);
      tileElements.set(tile.id, node);
    } else {
      node.classList.remove(
        'is-new', 'is-new-instant', 'is-merged', 'is-merged-h',
        'is-merged-v', 'is-sheen', 'is-swapped', 'is-swapping'
      );
      syncTileDecorations(node, tile);
      applyTileGeometry(node, tile);
    }
  }

  // 5. Multi-merge & milestone visual choreography timed at tile collision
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

function pulseScorePill() {
  if (!el.scorePill) return;
  el.scorePill.classList.remove('is-pulsing');
  void el.scorePill.offsetWidth;
  el.scorePill.classList.add('is-pulsing');
  setTimeout(() => el.scorePill.classList.remove('is-pulsing'), 280);
}

function updateStageVisibility() {
  const inBattleLobby =
    activeMode === 'battle' && (battle.phase === 'lobby' || battle.phase === 'waiting');
  const inActiveBattle = activeMode === 'battle' && !inBattleLobby;

  el.appShell.classList.toggle('is-battle-active', inActiveBattle);
  el.battleLobby.classList.toggle('is-hidden', !inBattleLobby);
  el.battleHud.classList.toggle('is-hidden', !inActiveBattle);

  // Hide board & classic HUD when inside Battle Lobby
  el.hudBar.classList.toggle('is-hidden', inBattleLobby);
  el.statusBanner.classList.toggle('is-hidden', inBattleLobby);
  el.boardFrame.classList.toggle('is-hidden', inBattleLobby);
  el.powerupDock.classList.toggle('is-hidden', inBattleLobby);

  // In Battle mode, hide the New Game button inside HUD bar (Battle has Leave button)
  el.btnNewGame.classList.toggle('is-hidden', inActiveBattle);
}

function updateBattleHud() {
  if (activeMode !== 'battle') return;
  el.rivalName.textContent = battle.rival.name || 'Rival';
  el.rivalScore.textContent = (battle.rival.score || 0).toLocaleString();

  const myScore = gameState?.score || 0;
  const diff = myScore - (battle.rival.score || 0);
  el.battleLead.classList.remove('is-ahead', 'is-behind');
  if (diff > 0) {
    el.battleLead.textContent = `+${diff.toLocaleString()}`;
    el.battleLead.classList.add('is-ahead');
  } else if (diff < 0) {
    el.battleLead.textContent = diff.toLocaleString();
    el.battleLead.classList.add('is-behind');
  } else {
    el.battleLead.textContent = 'TIED';
  }

  const mins = Math.floor(battle.timeLeft / 60);
  const secs = String(battle.timeLeft % 60).padStart(2, '0');
  el.battleTimer.textContent = `${mins}:${secs}`;
  el.battleTimer.classList.toggle('is-urgent', battle.timeLeft <= 20);

  renderRivalMiniBoard(battle.rival.board);
}

function updateHUD() {
  updateStageVisibility();

  // Mode tabs
  el.modeClassicBtn.classList.toggle('is-active', activeMode === 'classic');
  el.modeClassicBtn.setAttribute('aria-selected', String(activeMode === 'classic'));
  el.modeDailyBtn.classList.toggle('is-active', activeMode === 'daily');
  el.modeDailyBtn.setAttribute('aria-selected', String(activeMode === 'daily'));
  el.modeBattleBtn.classList.toggle('is-active', activeMode === 'battle');
  el.modeBattleBtn.setAttribute('aria-selected', String(activeMode === 'battle'));

  const todayCleared =
    dailyMeta.lastClearedDate === todayKey ||
    (gameState?.mode === 'daily' && gameState.dailyCleared);
  el.dailyDot.classList.toggle('is-cleared', Boolean(todayCleared));

  if (!gameState) return;

  el.statScore.textContent = gameState.score.toLocaleString();

  if (gameState.mode === 'battle') {
    el.statSecondaryLabel.textContent = 'Attacks';
    el.statSecondaryValue.textContent = `${battle.stats.attacksSent} ⚔`;
    el.pillDailyMeta.classList.add('is-hidden');
    el.btnShareInline.classList.add('is-hidden');
    updateBattleHud();
  } else if (gameState.mode === 'daily') {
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

  updatePowerUpDock();
  updateStatusBanner();
}

function updatePowerUpDock() {
  if (!gameState) return;
  const { undo, swap, hammer } = gameState.charges;
  const battleLocked = gameState.mode === 'battle' && battle.phase !== 'playing';

  el.puUndoCount.textContent = String(undo);
  el.puSwapCount.textContent = String(swap);
  el.puHammerCount.textContent = String(hammer);

  el.puUndo.disabled = battleLocked || undo <= 0 || gameState.undoStack.length === 0;
  el.puSwap.disabled = battleLocked || swap <= 0 || gameState.tiles.length < 2;
  el.puHammer.disabled =
    battleLocked ||
    hammer <= 0 ||
    (gameState.tiles.length <= 1 && !gameState.tiles.some((t) => isFrozenTile(t)));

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
    el.statusText.textContent =
      gameState.mode === 'battle'
        ? 'Tap a Stone/tile to smash, or Frozen tile to melt ice!'
        : 'Tap any tile to shatter it off the board.';
    el.btnCancelPowerup.classList.remove('is-hidden');
    return;
  }

  if (mergeStreak >= 2) {
    el.streakPill.classList.remove('is-hidden');
    el.streakPill.textContent =
      mergeStreak >= 5 ? `⚡ ${mergeStreak}× HOT` : `🔥 ${mergeStreak}× CHAIN`;
    if (mergeStreak >= 4) el.streakPill.classList.add('is-hot');
  }

  if (gameState.mode === 'battle') {
    el.statusBadge.classList.remove('is-hidden');
    el.statusBadge.textContent = battle.roomCode ? `ROOM ${battle.roomCode}` : '1v1';
    el.statusText.textContent = 'Double/64 = ❄️ Freeze • Triple/128 = 🪨 Stone';
  } else if (gameState.mode === 'daily') {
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

function showOverlay(kind, meta = {}) {
  overlayState = kind;
  el.boardOverlay.classList.remove('is-hidden');
  el.overlayStats.classList.add('is-hidden');
  el.overlayActions.classList.remove('is-hidden');
  el.btnOverlayTertiary.classList.add('is-hidden');

  if (kind === 'battle_countdown') {
    el.overlayKicker.textContent = `VS ${battle.rival.name.toUpperCase()}`;
    el.overlayTitle.textContent = String(meta.count ?? '3');
    el.overlaySubtitle.textContent = 'Same seed • First to 2048 or highest score in 3:00!';
    el.overlayActions.classList.add('is-hidden');
    return;
  }

  if (kind === 'battle_result') {
    const myScore = gameState?.score || 0;
    const rivalScore = battle.rival.score || 0;
    const outcome = meta.outcome || (myScore > rivalScore ? 'win' : myScore < rivalScore ? 'lose' : 'draw');
    el.overlayKicker.textContent = meta.reason || 'MATCH COMPLETE';
    el.overlayTitle.textContent =
      outcome === 'win' ? 'Victory!' : outcome === 'lose' ? 'Defeat' : 'Draw Match';
    el.overlaySubtitle.textContent =
      outcome === 'win'
        ? `You outplayed ${battle.rival.name}! Sent ${battle.stats.attacksSent} attacks, blocked ${battle.stats.attacksBlocked}.`
        : outcome === 'lose'
          ? `${battle.rival.name} took this round. Ready for revenge?`
          : `Dead even against ${battle.rival.name}!`;

    el.overlayStats.classList.remove('is-hidden');
    el.overlayStats.innerHTML = `
      <div class="overlay-stat-box"><strong>${myScore.toLocaleString()}</strong><span>You</span></div>
      <div class="overlay-stat-box"><strong>${rivalScore.toLocaleString()}</strong><span>Rival</span></div>
      <div class="overlay-stat-box"><strong>${battle.stats.attacksSent}/${battle.stats.attacksBlocked}</strong><span>Atk/Blk</span></div>
    `;
    el.btnOverlayPrimary.textContent = battle.kind === 'ai' ? 'Rematch AI' : 'New Room';
    el.btnOverlaySecondary.textContent = 'Lobby';
    return;
  }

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
// Battle 2048 Match Lifecycle & Attack Defense
// ============================================================================

function clearPendingAttack() {
  if (battle.pendingAttack) {
    clearTimeout(battle.pendingAttack.timerId);
    cancelAnimationFrame(battle.pendingAttack.rafId);
    battle.pendingAttack = null;
  }
  el.incomingBar.classList.add('is-hidden');
}

function teardownBattle({ returnToLobby = true } = {}) {
  clearPendingAttack();
  clearInterval(battle.clockTimer);
  battle.clockTimer = null;
  battle.countdownTimers.forEach((t) => clearTimeout(t));
  battle.countdownTimers = [];

  if (battle.bot) {
    battle.bot.stop();
    battle.bot = null;
  }
  if (battle.online) {
    battle.online.close();
    battle.online = null;
  }

  battle.phase = 'lobby';
  battle.kind = null;
  battle.roomCode = null;
  battle.timeLeft = BATTLE_DURATION_SEC;

  el.lobbyOnlineControls.classList.remove('is-hidden');
  el.lobbyWaiting.classList.add('is-hidden');

  if (returnToLobby && activeMode === 'battle') {
    hideOverlay();
    cancelPowerUpMode();
    updateHUD();
  }
}

function getLocalNickname() {
  const val = el.battleNickname.value.trim().slice(0, 16);
  return val || 'Player';
}

function broadcastBattleState() {
  if (activeMode !== 'battle' || !gameState) return;
  if (battle.kind === 'online' && battle.online) {
    battle.online.sendState({
      score: gameState.score,
      maxTile: getMaxTile(gameState.tiles),
      moves: gameState.moves,
      board: exportCompactBoard(gameState.tiles)
    });
  }
}

function queueIncomingAttack(attack) {
  if (activeMode !== 'battle' || battle.phase !== 'playing') return;

  // If an older attack is already warning, apply it right away before queueing the new one
  if (battle.pendingAttack) {
    const prevType = battle.pendingAttack.type;
    clearPendingAttack();
    landIncomingAttack(prevType);
    if (battle.phase !== 'playing') return;
  }

  const durationMs = 1850;
  const startedAt = performance.now();
  const isStone = attack.type === 'stone';
  el.incomingText.textContent = isStone
    ? '⚠️ INCOMING 🪨 STONE — Merge to BLOCK!'
    : '⚠️ INCOMING ❄️ FREEZE — Merge to BLOCK!';
  el.incomingBar.classList.remove('is-hidden');

  const animateBar = (now) => {
    if (!battle.pendingAttack) return;
    const remaining = Math.max(0, 1 - (now - startedAt) / durationMs);
    el.incomingFill.style.transform = `scaleX(${remaining.toFixed(3)})`;
    if (remaining > 0) {
      battle.pendingAttack.rafId = requestAnimationFrame(animateBar);
    }
  };

  const timerId = setTimeout(() => {
    if (!battle.pendingAttack) return;
    const type = battle.pendingAttack.type;
    clearPendingAttack();
    landIncomingAttack(type);
  }, durationMs);

  battle.pendingAttack = {
    id: attack.id,
    type: attack.type,
    label: attack.label,
    timerId,
    rafId: requestAnimationFrame(animateBar),
    startedAt,
    durationMs
  };
}

function landIncomingAttack(attackType) {
  if (activeMode !== 'battle' || battle.phase !== 'playing' || !gameState) return;
  const res = applyBattleAttack(gameState, attackType);
  if (!res.ok) return;

  sound.playAttackHit(0);
  triggerHaptic([24, 24, 24]);
  triggerBoardJuice(3, 256, true);

  if (res.type === 'stone') {
    const node = createTileElement(res.tile);
    node.classList.add('is-new-instant');
    el.tileLayer.appendChild(node);
    tileElements.set(res.tile.id, node);
    const { x, y } = getTileCenterOnCanvas(res.tile.row, res.tile.col);
    particles.burst(x, y, 4, { count: 16, smash: true });
    particles.spawnPopup(x, y - 16, '🪨 STONE HIT!', {
      color: '#FFFDF5',
      bg: '#524C45',
      size: 13.5,
      rise: 34,
      duration: 850
    });
  } else if (res.type === 'freeze') {
    const node = tileElements.get(res.tile.id);
    if (node) syncTileDecorations(node, res.tile);
    const { x, y } = getTileCenterOnCanvas(res.tile.row, res.tile.col);
    particles.spawnRing(x, y, 2, { maxRadius: 56, lineWidth: 3 });
    particles.spawnPopup(x, y - 16, '❄️ FROZEN!', {
      color: '#E0F2FE',
      bg: '#0E7490',
      size: 13.5,
      rise: 34,
      duration: 850
    });
  }

  broadcastBattleState();
  updateHUD();

  if (res.gameOver && !hasAnyPowerUp(gameState)) {
    finishBattleMatch('lose', 'BOARD LOCKED');
  }
}

function finishBattleMatch(outcome, reason) {
  if (battle.phase === 'finished') return;
  battle.phase = 'finished';
  clearPendingAttack();
  clearInterval(battle.clockTimer);
  battle.clockTimer = null;

  if (battle.bot) {
    battle.bot.stop();
  }
  if (battle.kind === 'online' && battle.online) {
    battle.online.sendFinish({
      won: outcome === 'win',
      gameOver: outcome === 'lose',
      score: gameState?.score || 0,
      maxTile: gameState ? getMaxTile(gameState.tiles) : 2
    });
  }

  if (outcome === 'win') {
    sound.playVictory(0.05);
  } else if (outcome === 'lose') {
    sound.playGameOver(0.05);
  }

  updateHUD();
  showOverlay('battle_result', { outcome, reason });
}

function beginBattleMatch({ kind, seed, rivalName, roomCode = null, transportLabel = 'AI' }) {
  if (document.activeElement && typeof document.activeElement.blur === 'function') {
    document.activeElement.blur();
  }
  window.scrollTo(0, 0);

  clearPendingAttack();
  clearInterval(battle.clockTimer);
  battle.countdownTimers.forEach((t) => clearTimeout(t));
  battle.countdownTimers = [];

  battle.phase = 'countdown';
  battle.kind = kind;
  battle.seed = seed;
  battle.roomCode = roomCode;
  battle.timeLeft = BATTLE_DURATION_SEC;
  battle.stats = { attacksSent: 0, attacksBlocked: 0 };
  battle.rival = {
    name: rivalName || 'Rival',
    score: 0,
    maxTile: 2,
    board: new Array(16).fill(0)
  };
  el.battleTransport.textContent = transportLabel;

  mergeStreak = 0;
  gameState = createGameState({ mode: 'battle', seed });
  cancelPowerUpMode();
  updateHUD();

  // Re-measure board once visible in Battle layout
  requestAnimationFrame(() => {
    computeBoardMetrics();
    renderTilesFull();
    broadcastBattleState();
  });

  // 3 - 2 - 1 - FIGHT! countdown
  showOverlay('battle_countdown', { count: '3' });
  sound.playCountdown(false);

  battle.countdownTimers.push(
    setTimeout(() => {
      if (battle.phase !== 'countdown') return;
      showOverlay('battle_countdown', { count: '2' });
      sound.playCountdown(false);
    }, 750),
    setTimeout(() => {
      if (battle.phase !== 'countdown') return;
      showOverlay('battle_countdown', { count: '1' });
      sound.playCountdown(false);
    }, 1500),
    setTimeout(() => {
      if (battle.phase !== 'countdown') return;
      battle.phase = 'playing';
      hideOverlay();
      sound.playCountdown(true);
      updateHUD();

      if (kind === 'ai' && battle.bot) {
        battle.bot.start();
      }

      battle.clockTimer = setInterval(() => {
        if (battle.phase !== 'playing') return;
        battle.timeLeft = Math.max(0, battle.timeLeft - 1);
        updateBattleHud();
        if (battle.timeLeft <= 0) {
          const myScore = gameState?.score || 0;
          const rScore = battle.rival.score || 0;
          const outcome = myScore > rScore ? 'win' : myScore < rScore ? 'lose' : 'draw';
          finishBattleMatch(outcome, 'TIME UP');
        }
      }, 1000);
    }, 2250)
  );
}

function startAiBattle() {
  sound.unlock();
  teardownBattle({ returnToLobby: false });
  const seed = ((Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0);
  const bot = new BattleBot({
    difficulty: battleDifficulty,
    seed,
    callbacks: {
      onRivalUpdate: (data) => {
        battle.rival = data;
        updateBattleHud();
      },
      onIncomingAttack: (atk) => queueIncomingAttack(atk),
      onRivalFinish: (fin) => {
        if (battle.phase !== 'playing') return;
        if (fin.won) {
          finishBattleMatch('lose', 'RIVAL FORGED 2048');
        } else if (fin.gameOver) {
          finishBattleMatch('win', 'RIVAL KNOCKED OUT');
        }
      }
    }
  });
  battle.bot = bot;
  beginBattleMatch({
    kind: 'ai',
    seed,
    rivalName: bot.profile.name,
    transportLabel: 'AI'
  });
}

async function createOnlineBattleRoom() {
  sound.unlock();
  teardownBattle({ returnToLobby: false });
  battle.phase = 'waiting';
  el.lobbyOnlineControls.classList.add('is-hidden');
  el.lobbyWaiting.classList.remove('is-hidden');
  el.waitingRoomCode.textContent = '····';
  el.waitingStatus.textContent = 'Creating room…';

  const client = new OnlineBattleClient({
    onMatched: ({ code, seed, rivalName, transport }) => {
      beginBattleMatch({
        kind: 'online',
        seed,
        rivalName,
        roomCode: code,
        transportLabel: transport === 'p2p' ? 'P2P' : 'LIVE'
      });
    },
    onTransportChange: (t) => {
      el.battleTransport.textContent = t === 'p2p' ? 'P2P' : 'LIVE';
    },
    onRivalUpdate: (data) => {
      battle.rival = data;
      updateBattleHud();
    },
    onIncomingAttack: (atk) => queueIncomingAttack(atk),
    onRivalFinish: (fin) => {
      if (battle.phase !== 'playing') return;
      if (fin.won) {
        finishBattleMatch('lose', 'RIVAL FORGED 2048');
      } else if (fin.gameOver) {
        finishBattleMatch('win', 'RIVAL KNOCKED OUT');
      }
    }
  });
  battle.online = client;

  try {
    const { code } = await client.createRoom(getLocalNickname());
    battle.roomCode = code;
    el.waitingRoomCode.textContent = code;
    el.waitingStatus.textContent = 'Waiting for your friend to join…';
  } catch (err) {
    showToast(err?.message || 'Could not create online room');
    teardownBattle({ returnToLobby: true });
  }
}

async function joinOnlineBattleRoom(codeRaw) {
  const code = String(codeRaw || '').trim().toUpperCase();
  if (code.length < 4) {
    showToast('Enter a 4-character room code');
    return;
  }

  sound.unlock();
  teardownBattle({ returnToLobby: false });
  showToast(`Joining room ${code}…`, { duration: 1800 });

  const client = new OnlineBattleClient({
    onMatched: ({ code: matchedCode, seed, rivalName, transport }) => {
      beginBattleMatch({
        kind: 'online',
        seed,
        rivalName,
        roomCode: matchedCode,
        transportLabel: transport === 'p2p' ? 'P2P' : 'LIVE'
      });
    },
    onTransportChange: (t) => {
      el.battleTransport.textContent = t === 'p2p' ? 'P2P' : 'LIVE';
    },
    onRivalUpdate: (data) => {
      battle.rival = data;
      updateBattleHud();
    },
    onIncomingAttack: (atk) => queueIncomingAttack(atk),
    onRivalFinish: (fin) => {
      if (battle.phase !== 'playing') return;
      if (fin.won) {
        finishBattleMatch('lose', 'RIVAL FORGED 2048');
      } else if (fin.gameOver) {
        finishBattleMatch('win', 'RIVAL KNOCKED OUT');
      }
    }
  });
  battle.online = client;

  try {
    await client.joinRoom(code, getLocalNickname());
  } catch (err) {
    showToast(err?.message || 'Room not found');
    teardownBattle({ returnToLobby: true });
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

function handleSlide(direction) {
  if (!gameState || overlayState) return;
  if (gameState.mode === 'battle' && battle.phase !== 'playing') return;
  if (activePowerUp) cancelPowerUpMode();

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
    sound.playMerge(result.highestMerged, result.merges.length, mergeStreak, 0.068);
    triggerHaptic(
      result.merges.length >= 2 || result.highestMerged >= 128 ? [12, 18, 14] : 10
    );

    // Battle Defense: landing ANY merge blocks an incoming warning attack!
    if (gameState.mode === 'battle' && battle.pendingAttack) {
      clearPendingAttack();
      battle.stats.attacksBlocked += 1;
      sound.playAttackBlock(0.05);
      const mid = particles.width / 2;
      particles.spawnPopup(mid, 46, '🛡️ BLOCKED!', {
        color: '#FFFDF5',
        bg: '#2E8B57',
        size: 15,
        rise: 32,
        duration: 820
      });
    }

    // Battle Offense: big combos / chains launch Freeze or Stone attacks!
    if (gameState.mode === 'battle' && battle.phase === 'playing') {
      const atk = computeBattleAttack(result, mergeStreak);
      if (atk) {
        battle.stats.attacksSent += 1;
        sound.playAttackSend(0.09);
        particles.spawnPopup(particles.width / 2, 28, atk.label, {
          color: '#FFFDF5',
          bg: atk.type === 'stone' ? '#C64133' : '#0284C7',
          size: 13.5,
          rise: 30,
          duration: 840
        });
        if (battle.kind === 'ai' && battle.bot) {
          battle.bot.receiveAttack(atk.type);
        } else if (battle.kind === 'online' && battle.online) {
          battle.online.sendAttack(atk.type, atk.label);
        }
      }
    }
  } else {
    triggerHaptic(5);
  }

  if (gameState.mode === 'battle') {
    broadcastBattleState();
  }

  if (result.unlockedRewards.length > 0) {
    showToast(result.unlockedRewards[result.unlockedRewards.length - 1].label);
    if (!result.justWon) {
      sound.playMilestone(0.15);
    }
  }

  if (gameState.mode === 'battle') {
    if (result.justWon) {
      finishBattleMatch('win', '👑 2048 KNOCKOUT');
      return;
    }
    updateHUD();
    if (result.gameOver && !hasAnyPowerUp(gameState)) {
      finishBattleMatch('lose', 'BOARD LOCKED');
    } else if (result.gameOver) {
      showToast('No moves left — use Undo, Swap, or Hammer to survive!');
    }
    return;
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
  if (!gameState) return;
  if (gameState.mode === 'battle' && battle.phase !== 'playing') return;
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
  broadcastBattleState();
  updateHUD();
}

function toggleTargetingPowerUp(type) {
  if (!gameState) return;
  if (gameState.mode === 'battle' && battle.phase !== 'playing') return;

  if (overlayState === 'gameover') {
    hideOverlay();
  } else if (overlayState) {
    return;
  }

  if (activePowerUp === type) {
    cancelPowerUpMode();
    return;
  }

  if (type === 'swap' && (gameState.charges.swap <= 0 || gameState.tiles.length < 2)) return;
  if (
    type === 'hammer' &&
    (gameState.charges.hammer <= 0 ||
      (gameState.tiles.length <= 1 && !gameState.tiles.some((t) => isFrozenTile(t))))
  ) {
    return;
  }

  sound.unlock();
  activePowerUp = type;
  swapFirstTileId = null;
  updateSwapSelectionVisuals();
  updatePowerUpDock();
  updateStatusBanner();
  triggerHaptic(8);
}

function handleTileClick(tileId) {
  if (!activePowerUp || !gameState) return;
  sound.unlock();

  if (activePowerUp === 'hammer') {
    const targetTile = gameState.tiles.find((t) => t.id === tileId);
    if (!targetTile) return;

    const { x, y } = getTileCenterOnCanvas(targetTile.row, targetTile.col);
    const val = isStoneTile(targetTile) ? 4 : targetTile.value;
    const res = useHammer(gameState, tileId);
    if (!res.ok) {
      showToast('Cannot smash the last tile on the board');
      cancelPowerUpMode();
      return;
    }

    if (res.unfrozen) {
      const node = tileElements.get(tileId);
      if (node) syncTileDecorations(node, res.unfrozen);
      particles.burst(x, y, 2, { count: 18, smash: true });
      particles.spawnPopup(x, y - 14, '❄️ ICE BROKEN!', {
        color: '#E0F2FE',
        bg: '#0284C7',
        size: 13,
        rise: 30,
        duration: 720
      });
    } else if (res.removed) {
      const node = tileElements.get(tileId);
      if (node) {
        node.remove();
        tileElements.delete(tileId);
      }
      particles.burst(x, y, val, { count: 22, smash: true });
    }

    sound.playHammer(0);
    triggerHaptic([16, 20, 10]);

    cancelPowerUpMode();
    persistCurrentState();
    broadcastBattleState();
    updateHUD();

    if (res.gameOver && gameState.mode !== 'battle') {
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

    sound.playSwap(0);
    triggerHaptic([10, 16, 10]);

    cancelPowerUpMode();
    persistCurrentState();
    broadcastBattleState();
    updateHUD();

    if (res.gameOver && gameState.mode !== 'battle') {
      setTimeout(() => showOverlay('gameover'), 260);
    }
  }
}

function startFreshGame(mode = activeMode) {
  if (mode === 'battle') return;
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
  if (mode === activeMode && (mode === 'battle' || gameState)) return;

  if (activeMode === 'battle' && mode !== 'battle') {
    teardownBattle({ returnToLobby: false });
  }

  activeMode = mode;
  mergeStreak = 0;
  hideOverlay();

  if (mode === 'battle') {
    battle.phase = 'lobby';
    gameState = null;
    updateHUD();
    return;
  }

  gameState = loadStateForMode(mode);
  cancelPowerUpMode();
  persistCurrentState();
  updateHUD();
  requestAnimationFrame(() => {
    computeBoardMetrics();
    renderTilesFull();
  });

  if (gameState.gameOver) {
    showOverlay('gameover');
  }
}

async function shareDailyResult() {
  const text = buildDailyShareText(gameState, dailyMeta.streak);
  try {
    if (navigator.share) {
      await navigator.share({ title: '2048 Daily Challenge', text });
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
  el.btnSound.title = soundOn ? '8-bit sound on' : 'Sound muted';
  el.iconSoundOn.classList.toggle('is-hidden', !soundOn);
  el.iconSoundOff.classList.toggle('is-hidden', soundOn);

  const savedNick = localStorage.getItem(STORAGE_KEYS.nickname);
  if (savedNick) {
    el.battleNickname.value = savedNick;
  }
}

function initInputs() {
  // Mode tabs
  el.modeClassicBtn.addEventListener('click', () => switchMode('classic'));
  el.modeDailyBtn.addEventListener('click', () => switchMode('daily'));
  el.modeBattleBtn.addEventListener('click', () => switchMode('battle'));

  // Battle Lobby controls
  el.battleNickname.addEventListener('input', () => {
    try {
      localStorage.setItem(STORAGE_KEYS.nickname, el.battleNickname.value.trim().slice(0, 16));
    } catch {}
  });

  el.diffBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      battleDifficulty = btn.dataset.diff || 'pro';
      el.diffBtns.forEach((b) => b.classList.toggle('is-active', b === btn));
    });
  });

  el.btnBattleAi.addEventListener('click', () => startAiBattle());
  el.btnBattleCreate.addEventListener('click', () => createOnlineBattleRoom());
  el.btnBattleJoin.addEventListener('click', () => joinOnlineBattleRoom(el.battleCodeInput.value));
  el.battleCodeInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      joinOnlineBattleRoom(el.battleCodeInput.value);
    }
  });

  el.btnCopyInvite.addEventListener('click', async () => {
    if (!battle.roomCode) return;
    const url = `${window.location.origin}/?battle=${battle.roomCode}`;
    try {
      if (navigator.share) {
        await navigator.share({
          title: '2048 Battle 1v1 Invite',
          text: `Fight me in Battle 2048! Room: ${battle.roomCode}`,
          url
        });
        return;
      }
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
    try {
      await navigator.clipboard.writeText(url);
      showToast(`Invite link copied! (${battle.roomCode})`);
    } catch {
      showToast(`Share code: ${battle.roomCode}`);
    }
  });

  el.btnCancelRoom.addEventListener('click', () => teardownBattle({ returnToLobby: true }));
  el.btnBattleLeave.addEventListener('click', () => teardownBattle({ returnToLobby: true }));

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
    el.btnSound.title = next ? '8-bit sound on' : 'Sound muted';
    el.iconSoundOn.classList.toggle('is-hidden', !next);
    el.iconSoundOff.classList.toggle('is-hidden', next);
    if (next) sound.playSlide(0);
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
    if (overlayState === 'battle_result') {
      if (battle.kind === 'ai') {
        startAiBattle();
      } else {
        createOnlineBattleRoom();
      }
      return;
    }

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
    if (overlayState === 'battle_result') {
      teardownBattle({ returnToLobby: true });
      return;
    }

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

  // Keyboard Controls (ignore while typing in nickname / room code input!)
  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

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
      arrowup: 'up', w: 'up',
      arrowdown: 'down', s: 'down',
      arrowleft: 'left', a: 'left',
      arrowright: 'right', d: 'right'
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
    } else if (key === 'r' && activeMode !== 'battle') {
      e.preventDefault();
      startFreshGame(activeMode);
    }
  });

  // Touch & Pointer Swipe Controls on Board
  let pointerStart = null;
  const SWIPE_MOVE_THRESHOLD = 24;
  const SWIPE_UP_THRESHOLD = 18;

  el.board.addEventListener('pointerdown', (e) => {
    sound.unlock();
    if (activePowerUp || overlayState) return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    pointerStart = { x: e.clientX, y: e.clientY, id: e.pointerId, triggered: false };
    try {
      el.board.setPointerCapture(e.pointerId);
    } catch {}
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

  // Prevent accidental pinch-zoom and double-tap zoom while playing on mobile
  const preventZoom = (e) => e.preventDefault();
  document.addEventListener('gesturestart', preventZoom, { passive: false });
  document.addEventListener('gesturechange', preventZoom, { passive: false });
  document.addEventListener('gestureend', preventZoom, { passive: false });
  document.addEventListener(
    'touchmove',
    (e) => {
      if (e.touches.length > 1) e.preventDefault();
    },
    { passive: false }
  );

  let lastTapAt = 0;
  document.addEventListener(
    'touchend',
    (e) => {
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const now = Date.now();
      if (now - lastTapAt < 300) {
        e.preventDefault();
      }
      lastTapAt = now;
    },
    { passive: false }
  );

  // Persistent iOS Safari & Chrome audio unlock across touch, click, keyboard, and app resume
  const unlockAudio = () => sound.unlock();
  window.addEventListener('touchstart', unlockAudio, { passive: true, capture: true });
  window.addEventListener('touchend', unlockAudio, { passive: true, capture: true });
  window.addEventListener('pointerdown', unlockAudio, { passive: true, capture: true });
  window.addEventListener('keydown', unlockAudio, { passive: true, capture: true });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      sound.unlock();
    }
  });
  window.addEventListener('pageshow', () => sound.unlock());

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
      .catch(() => {});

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
  initMiniBoardDOM();
  initThemeAndSound();
  initInputs();
  initPWA();

  const params = new URLSearchParams(window.location.search);
  const battleInvite = params.get('battle');
  const modeParam = params.get('mode');

  computeBoardMetrics();

  if (battleInvite) {
    switchMode('battle');
    el.battleCodeInput.value = battleInvite.toUpperCase();
    joinOnlineBattleRoom(battleInvite);
  } else if (modeParam === 'daily') {
    switchMode('daily');
  } else if (modeParam === 'battle') {
    switchMode('battle');
  } else {
    switchMode('classic');
  }
}

init();
