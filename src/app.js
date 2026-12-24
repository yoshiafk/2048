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
  isScorchedTile,
  isStoneTile,
  serializeState,
  slideBoard,
  useDouble,
  useHammer,
  useSmelt,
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
import { profileStore } from './profile.js';
import {
  getBossIconName,
  getRelicIconName,
  getUpgradeIconName,
  renderIcon
} from './icons.js';
import {
  getBossActionLabel,
  renderMonsterPortrait,
  renderMonsterSvg
} from './monsters.js';
import {
  BOARD_SKINS,
  BOSS_TROPHIES,
  canClaimHallOfFame,
  getAllMilestoneGifts,
  getEffectiveBossKills,
  getHeroTitleDef,
  getNewlyUnlockedGifts,
  HERO_TITLES,
  isGiftUnlocked,
  resolveChampionCrest,
  resolveEquippedTitle,
  SOUND_PACKS
} from './rewards.js';
import { shareOrDownloadTrophyCard } from './trophy-card.js';
import {
  ASCENSION_TIERS,
  BASE_SHRINE_MAX,
  computeRunEndBonus,
  createQuestRun,
  FORGE_OFFERINGS,
  getAscensionDef,
  getMaxUnlockedAscension,
  getOfferingsCost,
  getRelicDef,
  getUpgradeCost,
  getXpProgress,
  resolveQuestTurn,
  selectRelicAndAdvanceFloor,
  SHRINE_UPGRADES
} from './quest.js';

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
  stageMain: document.querySelector('.stage-main'),
  combatFxLayer: document.getElementById('combat-fx-layer'),
  modeClassicBtn: document.getElementById('mode-classic-btn'),
  modeDailyBtn: document.getElementById('mode-daily-btn'),
  modeQuestBtn: document.getElementById('mode-quest-btn'),
  modeBattleBtn: document.getElementById('mode-battle-btn'),
  dailyDot: document.getElementById('daily-dot'),

  btnProfile: document.getElementById('btn-profile'),
  profileCloudDot: document.getElementById('profile-cloud-dot'),
  profileLevelLabel: document.getElementById('profile-level-label'),

  btnInstall: document.getElementById('btn-install'),
  btnVault: document.getElementById('btn-vault'),
  vaultBadgeDot: document.getElementById('vault-badge-dot'),
  btnSound: document.getElementById('btn-sound'),
  iconSoundOn: document.getElementById('icon-sound-on'),
  iconSoundOff: document.getElementById('icon-sound-off'),
  btnTheme: document.getElementById('btn-theme'),
  iconSun: document.getElementById('icon-theme-sun'),
  iconMoon: document.getElementById('icon-theme-moon'),
  btnHelp: document.getElementById('btn-help'),
  metaThemeColor: document.getElementById('meta-theme-color'),

  // Quest Camp & Active Boss HUD
  questLobby: document.getElementById('quest-lobby'),
  questRankBadge: document.getElementById('quest-rank-badge'),
  questXpFill: document.getElementById('quest-xp-fill'),
  questShardsDisplay: document.getElementById('quest-shards-display'),
  questBestFloor: document.getElementById('quest-best-floor'),
  campTabPlay: document.getElementById('camp-tab-play'),
  campTabShrine: document.getElementById('camp-tab-shrine'),
  shrineAvailDot: document.getElementById('shrine-avail-dot'),
  questPanelPlay: document.getElementById('quest-panel-play'),
  questPanelShrine: document.getElementById('quest-panel-shrine'),
  questAscensionRow: document.getElementById('quest-ascension-row'),
  ascensionBonusText: document.getElementById('ascension-bonus-text'),
  ascensionPills: document.getElementById('ascension-pills'),
  questOfferingsBlock: document.getElementById('quest-offerings-block'),
  offeringsCostHint: document.getElementById('offerings-cost-hint'),
  questOfferingsList: document.getElementById('quest-offerings-list'),
  shrineTitleLabel: document.getElementById('shrine-title-label'),
  btnQuestStart: document.getElementById('btn-quest-start'),
  btnQuestNewRun: document.getElementById('btn-quest-new-run'),
  shrineList: document.getElementById('shrine-list'),

  questHud: document.getElementById('quest-hud'),
  bossRow: document.getElementById('boss-row'),
  bossAvatarBox: document.getElementById('boss-avatar-box'),
  bossAvatar: document.getElementById('boss-avatar'),
  bossHitPopups: document.getElementById('boss-hit-popups'),
  bossFloorTag: document.getElementById('boss-floor-tag'),
  bossName: document.getElementById('boss-name'),
  bossPhaseTag: document.getElementById('boss-phase-tag'),
  bossArmorTag: document.getElementById('boss-armor-tag'),
  bossChainTag: document.getElementById('boss-chain-tag'),
  bossHpText: document.getElementById('boss-hp-text'),
  bossHpTrail: document.getElementById('boss-hp-trail'),
  bossHpFill: document.getElementById('boss-hp-fill'),
  questRelicStrip: document.getElementById('quest-relic-strip'),
  bossIntent: document.getElementById('boss-intent'),
  btnQuestCamp: document.getElementById('btn-quest-camp'),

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
  rivalTitleTag: document.getElementById('rival-title-tag'),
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
  statPrimaryLabel: document.getElementById('stat-primary-label'),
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
  boardTacticalLayer: document.getElementById('board-tactical-layer'),
  tileLayer: document.getElementById('tile-layer'),
  particleCanvas: document.getElementById('particle-canvas'),
  powerupDock: document.getElementById('powerup-dock'),

  boardOverlay: document.getElementById('board-overlay'),
  overlayKicker: document.getElementById('overlay-kicker'),
  overlayTitle: document.getElementById('overlay-title'),
  overlaySubtitle: document.getElementById('overlay-subtitle'),
  overlayGiftBanner: document.getElementById('overlay-gift-banner'),
  overlayStats: document.getElementById('overlay-stats'),
  relicDraftList: document.getElementById('relic-draft-list'),
  overlayActions: document.getElementById('overlay-actions'),
  btnOverlayPrimary: document.getElementById('btn-overlay-primary'),
  btnOverlaySecondary: document.getElementById('btn-overlay-secondary'),
  btnOverlayTertiary: document.getElementById('btn-overlay-tertiary'),

  puUndo: document.getElementById('pu-undo'),
  puSwap: document.getElementById('pu-swap'),
  puHammer: document.getElementById('pu-hammer'),
  puDouble: document.getElementById('pu-double'),
  puSmelt: document.getElementById('pu-smelt'),
  puUndoCount: document.getElementById('pu-undo-count'),
  puSwapCount: document.getElementById('pu-swap-count'),
  puHammerCount: document.getElementById('pu-hammer-count'),
  puDoubleCount: document.getElementById('pu-double-count'),
  puSmeltCount: document.getElementById('pu-smelt-count'),

  offlineIndicator: document.getElementById('offline-indicator'),
  toast: document.getElementById('toast'),

  // Hero Vault, Gifts & Hall of Fame Modal
  profileModal: document.getElementById('profile-modal'),
  btnCloseProfile: document.getElementById('btn-close-profile'),
  vaultTabHero: document.getElementById('vault-tab-hero'),
  vaultTabGifts: document.getElementById('vault-tab-gifts'),
  vaultTabHall: document.getElementById('vault-tab-hall'),
  vaultGiftsCount: document.getElementById('vault-gifts-count'),
  vaultPanelHero: document.getElementById('vault-panel-hero'),
  vaultPanelGifts: document.getElementById('vault-panel-gifts'),
  vaultPanelHall: document.getElementById('vault-panel-hall'),
  vaultSkinsList: document.getElementById('vault-skins-list'),
  vaultSoundsList: document.getElementById('vault-sounds-list'),
  vaultTitlesList: document.getElementById('vault-titles-list'),
  vaultTrophiesList: document.getElementById('vault-trophies-list'),
  hallCtaTitle: document.getElementById('hall-cta-title'),
  hallCtaDesc: document.getElementById('hall-cta-desc'),
  btnHallClaim: document.getElementById('btn-hall-claim'),
  hallList: document.getElementById('hall-list'),
  modalRankTitle: document.getElementById('modal-rank-title'),
  modalShardsCount: document.getElementById('modal-shards-count'),
  modalXpFill: document.getElementById('modal-xp-fill'),
  modalXpText: document.getElementById('modal-xp-text'),
  profileNicknameInput: document.getElementById('profile-nickname-input'),
  pstatFloor: document.getElementById('pstat-floor'),
  pstatClassic: document.getElementById('pstat-classic'),
  pstatBattles: document.getElementById('pstat-battles'),
  modalCloudStatus: document.getElementById('modal-cloud-status'),
  modalSyncCode: document.getElementById('modal-sync-code'),
  btnCopySyncCode: document.getElementById('btn-copy-sync-code'),
  linkSyncInput: document.getElementById('link-sync-input'),
  btnLinkSync: document.getElementById('btn-link-sync'),

  helpModal: document.getElementById('help-modal'),
  btnCloseHelp: document.getElementById('btn-close-help'),
  iosInstallModal: document.getElementById('ios-install-modal'),
  btnCloseIos: document.getElementById('btn-close-ios')
};

const particles = new ParticleSystem(el.particleCanvas);

// App Runtime State
let activeMode = 'classic'; // 'classic' | 'daily' | 'quest' | 'battle'
let todayKey = getLocalDateKey();
let gameState = null;
let classicBest = Number(localStorage.getItem(STORAGE_KEYS.classicBest) || 0);
let dailyMeta = loadDailyMeta();
let activePowerUp = null; // null | 'swap' | 'hammer' | 'double'
let swapFirstTileId = null;
let overlayState = null; // null | 'win' | 'daily_clear' | 'daily_crown' | 'gameover' | 'battle_countdown' | 'battle_result' | 'quest_relic_draft' | 'quest_gameover' | 'quest_run_summary'
let tileElements = new Map();
let retiringNodes = new Set();
let transitionTimers = new Set();
let mergeStreak = 0;
let boardMetrics = { cellSize: 80, gap: 11 };
let toastTimer = null;
let deferredInstallPrompt = null;
let waitingSw = null;

// Quest Roguelike Runtime State
let questPhase = 'camp'; // 'camp' | 'playing'
let questCampTab = 'play'; // 'play' | 'shrine'
let vaultTab = 'hero'; // 'hero' | 'gifts' | 'hall'
let hallChampions = null;
let hallLoading = false;
let questRun = null;
let selectedAscension = 0;
let selectedOfferings = new Set();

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
    if (gameState.mode === 'quest') {
      if (questRun) {
        questRun.boardState = gameState;
        profileStore.setActiveQuestRun(questRun);
      }
      return;
    }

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
        profileStore.recordStat('classicBest', classicBest);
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

function renderTacticalBoardLayer() {
  if (!el.boardTacticalLayer) return;
  el.board.classList.remove('lock-up', 'lock-down', 'lock-left', 'lock-right');

  if (activeMode !== 'quest' || questPhase !== 'playing' || !questRun) {
    el.boardTacticalLayer.innerHTML = '';
    return;
  }

  if (questRun.lockedDirection) {
    el.board.classList.add(`lock-${questRun.lockedDirection}`);
  }

  const wp = questRun.weakpoint;
  const targets = questRun.telegraph?.targets || [];
  const targetMap = new Map();
  for (const t of targets) {
    targetMap.set(`${t.row},${t.col}`, t.type);
  }

  let html = '';
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const isWp = wp && wp.row === r && wp.col === c;
      const tgType = targetMap.get(`${r},${c}`) || null;
      const cls = ['tactical-cell'];
      if (isWp) cls.push('is-weakpoint');
      if (tgType) cls.push('is-telegraph');

      let inner = '';
      if (isWp) {
        inner += '<span class="tactical-tag tactical-tag-weakpoint">2x</span>';
      }
      if (tgType) {
        const iconName =
          tgType === 'freeze' ? 'frost' :
          tgType === 'stone' ? 'stone' :
          tgType === 'scorch' ? 'scorch' :
          tgType === 'scramble' ? 'scramble' : 'boss_slime';
        inner += `<span class="tactical-tag tactical-tag-telegraph">${renderIcon(iconName, { size: 9 })}</span>`;
      }
      html += `<div class="${cls.join(' ')}"${tgType ? ` data-telegraph="${tgType}"` : ''}>${inner}</div>`;
    }
  }
  el.boardTacticalLayer.innerHTML = html;
}

function syncTileDecorations(node, tile) {
  const stone = isStoneTile(tile);
  const frozen = isFrozenTile(tile);
  const scorched = isScorchedTile(tile);

  node.classList.toggle('is-stone', stone);
  node.classList.toggle('is-frozen', frozen);
  node.classList.toggle('is-scorched', scorched);
  node.dataset.value = stone ? 'stone' : tile.value > 2048 ? 'super' : String(tile.value);

  const inner = node.firstElementChild;
  if (!inner) return;

  let label = inner.querySelector('.tile-face-label');
  if (!label) {
    label = document.createElement('span');
    label.className = 'tile-face-label';
    inner.prepend(label);
  }

  let badge = inner.querySelector('.tile-hazard-badge');
  let scorchBadge = inner.querySelector('.scorch-badge');

  if (stone) {
    label.innerHTML = renderIcon('stone', { size: 28 });
    if (!badge) {
      badge = document.createElement('span');
      badge.className = 'tile-hazard-badge';
      inner.appendChild(badge);
    }
    badge.textContent = String(tile.stoneTurns || 1);
    if (scorchBadge) scorchBadge.remove();
  } else {
    label.textContent = String(tile.value);
    if (frozen) {
      if (!badge) {
        badge = document.createElement('span');
        badge.className = 'tile-hazard-badge';
        inner.appendChild(badge);
      }
      badge.innerHTML = `${renderIcon('frost', { size: 10 })}<span>${tile.frozenTurns}</span>`;
    } else if (badge) {
      badge.remove();
    }

    if (scorched) {
      if (!scorchBadge) {
        scorchBadge = document.createElement('span');
        scorchBadge.className = 'scorch-badge';
        inner.appendChild(scorchBadge);
      }
      scorchBadge.innerHTML = `${renderIcon('scorch', { size: 9 })}<span>${tile.scorchedTurns}</span>`;
    } else if (scorchBadge) {
      scorchBadge.remove();
    }
  }
}

function createTileElement(tile) {
  const node = document.createElement('div');
  node.className = 'tile';
  node.dataset.id = String(tile.id);

  const inner = document.createElement('div');
  inner.className = 'tile-inner';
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

function awardHeroXp(amount) {
  const res = profileStore.grantXp(amount);
  if (res.leveledUp) {
    sound.playLevelUp(0.12);
    showToast(`Level Up! Lv.${res.newLevel} ${profileStore.getRank()}`);
  }
  return res;
}

function getBossSemanticKey(floor) {
  if (floor === 1) return 'slime';
  if (floor === 2) return 'frost';
  if (floor === 3) return 'golem';
  if (floor === 4) return 'sentinel';
  if (floor === 5) return 'dragon';
  return 'ascended';
}

function applyEquippedCosmetics(profile = profileStore.profile) {
  const skin = profile?.cosmetics?.skin || 'default';
  const soundPack = profile?.cosmetics?.soundPack || 'classic';
  const skinDef = BOARD_SKINS.find((s) => s.id === skin);
  const effectiveSkin = skinDef && isGiftUnlocked(skinDef, profile?.stats) ? skin : 'default';

  if (effectiveSkin === 'default') {
    document.documentElement.removeAttribute('data-skin');
  } else {
    document.documentElement.setAttribute('data-skin', effectiveSkin);
  }
  try {
    localStorage.setItem('y2048_skin_v1', effectiveSkin);
  } catch {}

  const soundDef = SOUND_PACKS.find((s) => s.id === soundPack);
  const effectivePack = soundDef && isGiftUnlocked(soundDef, profile?.stats) ? soundPack : 'classic';
  sound.setSoundPack(effectivePack);
}

function renderProfileUI() {
  const p = profileStore.profile;
  const status = profileStore.cloudStatus;
  const xpInfo = getXpProgress(p.xp);
  const rankTitle = resolveEquippedTitle(p);
  const pct = Math.round(xpInfo.ratio * 100);
  const shardSvg = renderIcon('shard', { size: 13 });

  applyEquippedCosmetics(p);

  // Topbar Hero Pill + Cloud Sync Dot
  if (el.profileLevelLabel) {
    el.profileLevelLabel.textContent = `Lv.${p.level}`;
  }
  if (el.profileCloudDot) {
    el.profileCloudDot.classList.remove('is-synced', 'is-syncing', 'is-offline');
    if (status === 'synced') el.profileCloudDot.classList.add('is-synced');
    else if (status === 'syncing') el.profileCloudDot.classList.add('is-syncing');
    else if (status === 'offline') el.profileCloudDot.classList.add('is-offline');
  }

  // Quest Camp / Shrine UI
  if (el.questRankBadge) {
    el.questRankBadge.textContent = `Lv.${p.level} ${rankTitle}`;
  }
  if (el.questXpFill) {
    el.questXpFill.style.width = `${pct}%`;
  }
  if (el.questShardsDisplay) {
    el.questShardsDisplay.innerHTML = `${shardSvg}<span>${p.shards.toLocaleString()}</span>`;
  }
  if (el.questBestFloor) {
    const bestAsc = p.stats.bestAscension || 0;
    el.questBestFloor.textContent = bestAsc > 0
      ? `Best F${p.stats.bestFloor || 0} | T${bestAsc}`
      : `Best F${p.stats.bestFloor || 0}`;
  }

  const resumable = Boolean(profileStore.activeQuestRun && !profileStore.activeQuestRun.finished);
  const maxAscUnlocked = getMaxUnlockedAscension(p.stats);
  if (selectedAscension > maxAscUnlocked) selectedAscension = maxAscUnlocked;

  // Ascension Tier Selector (unlocked once Floor 5 is reached!)
  if (el.questAscensionRow) {
    const showAsc = maxAscUnlocked > 0 && !resumable;
    el.questAscensionRow.classList.toggle('is-hidden', !showAsc);
    if (showAsc && el.ascensionPills) {
      const activeAsc = getAscensionDef(selectedAscension);
      if (el.ascensionBonusText) {
        el.ascensionBonusText.textContent =
          activeAsc.tier === 0
            ? 'Standard (1x)'
            : `${activeAsc.name}: ${Math.round(activeAsc.hpMult * 100)}% HP, ${activeAsc.shardMult}x sh`;
      }
      el.ascensionPills.innerHTML = '';
      for (const tierDef of ASCENSION_TIERS) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `asc-btn${selectedAscension === tierDef.tier ? ' is-active' : ''}`;
        btn.textContent = tierDef.label;
        btn.disabled = tierDef.tier > maxAscUnlocked;
        btn.title = `${tierDef.name}: ${Math.round(tierDef.hpMult * 100)}% Boss HP, ${tierDef.shardMult}x Shards`;
        btn.addEventListener('click', () => {
          sound.unlock();
          selectedAscension = tierDef.tier;
          renderProfileUI();
        });
        el.ascensionPills.appendChild(btn);
      }
    }
  }

  // Pre-Run Forge Offerings (consumable Shard sink before launching a fresh run)
  if (el.questOfferingsBlock && el.questOfferingsList) {
    el.questOfferingsBlock.classList.toggle('is-hidden', resumable);
    if (!resumable) {
      // Prune offerings if user spent shards at Shrine and can no longer afford total
      let totalCost = getOfferingsCost([...selectedOfferings]);
      if (totalCost > p.shards) {
        selectedOfferings.clear();
        totalCost = 0;
      }
      if (el.offeringsCostHint) {
        el.offeringsCostHint.textContent =
          totalCost > 0 ? `-${totalCost} sh on start` : 'Spend Shards for boost';
      }
      el.questOfferingsList.innerHTML = '';
      for (const off of FORGE_OFFERINGS) {
        const isSel = selectedOfferings.has(off.id);
        const wouldCost = isSel ? totalCost - off.cost : totalCost + off.cost;
        const canToggle = isSel || wouldCost <= p.shards;

        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = `offering-chip${isSel ? ' is-selected' : ''}`;
        chip.disabled = !canToggle;
        chip.title = off.desc;
        chip.innerHTML = `
          <span class="offering-top">
            <span class="offering-name">${off.name}</span>
            <span class="offering-cost">${off.cost}</span>
          </span>
          <span class="offering-desc">${off.shortDesc}</span>
        `;
        chip.addEventListener('click', () => {
          sound.unlock();
          if (selectedOfferings.has(off.id)) {
            selectedOfferings.delete(off.id);
          } else if (getOfferingsCost([...selectedOfferings, off.id]) <= p.shards) {
            selectedOfferings.add(off.id);
          }
          triggerHaptic(8);
          renderProfileUI();
        });
        el.questOfferingsList.appendChild(chip);
      }
    }
  }

  const offeringsCost = resumable ? 0 : getOfferingsCost([...selectedOfferings]);
  if (el.btnQuestStart) {
    if (resumable) {
      el.btnQuestStart.textContent = `Resume Floor ${profileStore.activeQuestRun.floor}`;
    } else if (offeringsCost > 0) {
      el.btnQuestStart.textContent = `Start Run (-${offeringsCost} sh)`;
    } else if (selectedAscension > 0) {
      el.btnQuestStart.textContent = `Start Quest (T${selectedAscension})`;
    } else {
      el.btnQuestStart.textContent = 'Start Quest Run';
    }
  }
  if (el.btnQuestNewRun) {
    el.btnQuestNewRun.classList.toggle('is-hidden', !resumable);
  }

  const anyOverforge = SHRINE_UPGRADES.some((u) => (p.upgrades[u.key] || 0) >= BASE_SHRINE_MAX);
  const anyAffordableUpgrade = SHRINE_UPGRADES.some((u) => {
    const lv = p.upgrades[u.key] || 0;
    return lv < u.maxLevel && p.shards >= getUpgradeCost(u.key, lv);
  });
  if (el.shrineAvailDot) {
    el.shrineAvailDot.classList.toggle('is-hidden', !anyAffordableUpgrade);
  }
  if (el.campTabPlay && el.campTabShrine && el.questPanelPlay && el.questPanelShrine) {
    const isPlay = questCampTab !== 'shrine';
    el.campTabPlay.classList.toggle('is-active', isPlay);
    el.campTabPlay.setAttribute('aria-selected', String(isPlay));
    el.campTabShrine.classList.toggle('is-active', !isPlay);
    el.campTabShrine.setAttribute('aria-selected', String(!isPlay));
    el.questPanelPlay.classList.toggle('is-hidden', !isPlay);
    el.questPanelShrine.classList.toggle('is-hidden', isPlay);
  }
  if (el.shrineTitleLabel) {
    el.shrineTitleLabel.textContent = anyOverforge
      ? 'Shrine & Overforge'
      : 'Shrine Upgrades';
  }

  if (el.shrineList) {
    el.shrineList.innerHTML = '';
    for (const upg of SHRINE_UPGRADES) {
      const lv = p.upgrades[upg.key] || 0;
      const maxed = lv >= upg.maxLevel;
      const isOverforge = lv >= BASE_SHRINE_MAX && !maxed;
      const cost = getUpgradeCost(upg.key, lv);
      const canBuy = !maxed && p.shards >= cost;
      const lvLabel =
        lv >= BASE_SHRINE_MAX ? `OF ${lv}/${upg.maxLevel}` : `Lv.${lv}/${BASE_SHRINE_MAX}`;
      const descText = lv >= BASE_SHRINE_MAX ? upg.overforgeDesc : upg.desc;

      const row = document.createElement('div');
      row.className = 'shrine-row';
      row.innerHTML = `
        <span class="shrine-icon" aria-hidden="true">${renderIcon(getUpgradeIconName(upg.key), { size: 19 })}</span>
        <div class="shrine-info">
          <div class="shrine-title-row">
            <span class="shrine-name">${upg.name}</span>
            <span class="shrine-lv${lv >= BASE_SHRINE_MAX ? ' is-overforge' : ''}">${lvLabel}</span>
          </div>
          <span class="shrine-desc">${descText}</span>
        </div>
      `;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `shrine-buy-btn${maxed ? ' is-maxed' : isOverforge ? ' is-overforge' : ''}`;
      btn.innerHTML = maxed
        ? 'MAX'
        : `${renderIcon('shard', { size: 12 })}<span>${cost}</span>`;
      btn.disabled = maxed || !canBuy;
      btn.addEventListener('click', () => {
        sound.unlock();
        const res = profileStore.buyUpgrade(upg.key);
        if (res.ok) {
          sound.playRelicPick(0);
          triggerHaptic(12);
          const tag = res.level > BASE_SHRINE_MAX ? `Overforged Lv.${res.level}` : `Lv.${res.level}`;
          showToast(`${upg.name} upgraded to ${tag}`);
        }
      });

      row.appendChild(btn);
      el.shrineList.appendChild(row);
    }
  }

  // Hero Profile & Cloud Save Modal
  if (el.modalRankTitle) {
    el.modalRankTitle.textContent = `Lv.${p.level} ${rankTitle}`;
  }
  if (el.modalShardsCount) {
    el.modalShardsCount.innerHTML = `${shardSvg}<span>${p.shards.toLocaleString()}</span>`;
  }
  if (el.modalXpFill) {
    el.modalXpFill.style.width = `${pct}%`;
  }
  if (el.modalXpText) {
    el.modalXpText.textContent = `${xpInfo.current.toLocaleString()} / ${xpInfo.needed.toLocaleString()} XP`;
  }
  if (el.pstatFloor) {
    el.pstatFloor.textContent = `F${p.stats.bestFloor || 0}`;
  }
  if (el.pstatClassic) {
    el.pstatClassic.textContent = Math.max(classicBest, p.stats.classicBest || 0).toLocaleString();
  }
  if (el.pstatBattles) {
    el.pstatBattles.textContent = String(p.stats.battleWins || 0);
  }
  if (el.modalSyncCode) {
    el.modalSyncCode.textContent = p.syncCode || 'Local only';
  }
  if (el.modalCloudStatus) {
    const labelMap = {
      synced: 'Cloud Synced',
      syncing: 'Syncing…',
      offline: 'Offline',
      local: 'Local Save'
    };
    el.modalCloudStatus.textContent = labelMap[status] || 'Local Save';
    el.modalCloudStatus.classList.toggle('is-local', status !== 'synced');
  }
  if (el.profileNicknameInput && document.activeElement !== el.profileNicknameInput) {
    el.profileNicknameInput.value = p.nickname || '';
  }
  if (el.battleNickname && document.activeElement !== el.battleNickname) {
    el.battleNickname.value = p.nickname || '';
  }

  renderVaultUI(p);
}

function equipMilestoneGift(gift) {
  if (!gift) return;
  sound.unlock();
  if (gift.kind === 'skin') {
    profileStore.setCosmetic('skin', gift.id);
    sound.playRelicPick(0);
    showToast(`Theme equipped: ${gift.name}`);
  } else if (gift.kind === 'sound') {
    profileStore.setCosmetic('soundPack', gift.id);
    sound.playPackPreview(gift.id);
    showToast(`Sound Pack equipped: ${gift.name}`);
  } else if (gift.kind === 'title') {
    profileStore.setCosmetic('titleId', gift.id);
    sound.playRelicPick(0);
    showToast(`Title equipped: ${gift.name}`);
  }
  triggerHaptic(10);
}

async function exportBossTrophyCard(payload) {
  try {
    const mode = await shareOrDownloadTrophyCard(payload);
    if (mode === 'shared') {
      showToast('Trophy Card shared!');
    } else if (mode === 'downloaded') {
      showToast('Trophy Card PNG saved!');
    }
  } catch {
    showToast('Could not generate Trophy Card PNG');
  }
}

function renderVaultUI(p = profileStore.profile) {
  const isHero = vaultTab === 'hero';
  const isGifts = vaultTab === 'gifts';
  const isHall = vaultTab === 'hall';

  if (el.vaultTabHero) {
    el.vaultTabHero.classList.toggle('is-active', isHero);
    el.vaultTabHero.setAttribute('aria-selected', String(isHero));
  }
  if (el.vaultTabGifts) {
    el.vaultTabGifts.classList.toggle('is-active', isGifts);
    el.vaultTabGifts.setAttribute('aria-selected', String(isGifts));
  }
  if (el.vaultTabHall) {
    el.vaultTabHall.classList.toggle('is-active', isHall);
    el.vaultTabHall.setAttribute('aria-selected', String(isHall));
  }
  if (el.vaultPanelHero) el.vaultPanelHero.classList.toggle('is-hidden', !isHero);
  if (el.vaultPanelGifts) el.vaultPanelGifts.classList.toggle('is-hidden', !isGifts);
  if (el.vaultPanelHall) el.vaultPanelHall.classList.toggle('is-hidden', !isHall);

  const unlockedCount = getAllMilestoneGifts().filter(
    (g) => (g.floorReq > 0 || g.ascReq > 0) && isGiftUnlocked(g, p.stats)
  ).length;
  if (el.vaultGiftsCount) {
    el.vaultGiftsCount.textContent = String(unlockedCount);
  }
  if (el.vaultBadgeDot) {
    el.vaultBadgeDot.classList.toggle('is-hidden', unlockedCount <= 0);
  }

  // Board Skins
  if (el.vaultSkinsList) {
    el.vaultSkinsList.innerHTML = '';
    const activeSkin = p.cosmetics?.skin || 'default';
    for (const skin of BOARD_SKINS) {
      const unlocked = isGiftUnlocked(skin, p.stats);
      const equipped = unlocked && activeSkin === skin.id;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `gift-card${equipped ? ' is-equipped' : ''}${unlocked ? '' : ' is-locked'}`;
      btn.disabled = !unlocked;
      const swatchHtml = (skin.swatches || [])
        .map((hex) => `<span class="gift-swatch" style="background:${hex}"></span>`)
        .join('');
      btn.innerHTML = `
        <span class="gift-card-top">
          <span class="gift-card-name">${skin.name}</span>
          <span class="gift-card-state">${equipped ? 'Active' : unlocked ? 'Equip' : skin.unlockLabel}</span>
        </span>
        <span class="gift-card-desc">${skin.desc}</span>
        <span class="gift-swatches" aria-hidden="true">${swatchHtml}</span>
      `;
      if (unlocked) {
        btn.addEventListener('click', () => equipMilestoneGift(skin));
      }
      el.vaultSkinsList.appendChild(btn);
    }
  }

  // 8-Bit Sound Packs
  if (el.vaultSoundsList) {
    el.vaultSoundsList.innerHTML = '';
    const activePack = p.cosmetics?.soundPack || 'classic';
    for (const pack of SOUND_PACKS) {
      const unlocked = isGiftUnlocked(pack, p.stats);
      const equipped = unlocked && activePack === pack.id;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `gift-card${equipped ? ' is-equipped' : ''}${unlocked ? '' : ' is-locked'}`;
      btn.disabled = !unlocked;
      btn.innerHTML = `
        <span class="gift-card-top">
          <span class="gift-card-name">${pack.name}</span>
          <span class="gift-card-state">${equipped ? 'Active' : unlocked ? 'Play' : pack.unlockLabel}</span>
        </span>
        <span class="gift-card-desc">${pack.desc}</span>
      `;
      if (unlocked) {
        btn.addEventListener('click', () => equipMilestoneGift(pack));
      }
      el.vaultSoundsList.appendChild(btn);
    }
  }

  // Hero Titles
  if (el.vaultTitlesList) {
    el.vaultTitlesList.innerHTML = '';
    const activeTitle = p.cosmetics?.titleId || 'auto';
    for (const t of HERO_TITLES) {
      const unlocked = isGiftUnlocked(t, p.stats);
      const equipped = unlocked && activeTitle === t.id;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `title-pill-btn${equipped ? ' is-equipped' : ''}${unlocked ? '' : ' is-locked'}`;
      btn.disabled = !unlocked;
      btn.title = t.desc;
      btn.innerHTML = unlocked
        ? `<span>${t.name}</span>`
        : `<span>${t.name}</span><span class="title-pill-req">${t.unlockLabel}</span>`;
      if (unlocked) {
        btn.addEventListener('click', () => equipMilestoneGift(t));
      }
      el.vaultTitlesList.appendChild(btn);
    }
  }

  // Boss Trophy Wall
  if (el.vaultTrophiesList) {
    el.vaultTrophiesList.innerHTML = '';
    const kills = getEffectiveBossKills(p.stats);
    const heroTitle = resolveEquippedTitle(p);
    for (const trophy of BOSS_TROPHIES) {
      const count = kills[trophy.archetype] || 0;
      const unlocked = count > 0;
      const card = document.createElement('div');
      card.className = `trophy-card${unlocked ? '' : ' is-locked'}`;
      card.innerHTML = `
        <div class="trophy-top">
          <div class="trophy-portrait" aria-hidden="true">${renderMonsterSvg(trophy.archetype, { enraged: trophy.floor >= 5 })}</div>
          <div class="trophy-meta">
            <span class="trophy-name">F${trophy.floor} ${trophy.name}</span>
            <span class="trophy-kills">${unlocked ? `Slain x${count}` : 'Undefeated'}</span>
          </div>
        </div>
        <p class="trophy-lore">${unlocked ? trophy.lore : trophy.giftHint}</p>
      `;
      const saveBtn = document.createElement('button');
      saveBtn.type = 'button';
      saveBtn.className = 'trophy-save-btn';
      saveBtn.disabled = !unlocked;
      saveBtn.textContent = unlocked ? 'Save Trophy Card' : `Clear Floor ${trophy.floor}`;
      if (unlocked) {
        saveBtn.addEventListener('click', () => {
          sound.unlock();
          exportBossTrophyCard({
            bossName: trophy.name,
            archetype: trophy.archetype,
            floor: trophy.floor,
            ascensionTier: p.stats.bestAscension || 0,
            heroName: p.nickname || 'Player',
            heroTitle,
            maxTile: Math.max(p.stats.maxTile || 0, 256),
            stat2Label: 'SLAIN',
            stat2Value: `x${count}`,
            stat3Label: 'BEST FLOOR',
            stat3Value: `F${p.stats.bestFloor || trophy.floor}`
          });
        });
      }
      card.appendChild(saveBtn);
      el.vaultTrophiesList.appendChild(card);
    }
  }

  // Hall of Fame CTA button state
  if (el.btnHallClaim && el.hallCtaDesc) {
    const eligible = canClaimHallOfFame(p.stats);
    el.btnHallClaim.disabled = !eligible;
    if (eligible) {
      const ascTag = (p.stats.bestAscension || 0) > 0 ? ` | T${p.stats.bestAscension}` : '';
      el.hallCtaDesc.textContent = `Eligible as ${p.nickname || 'Player'} (${resolveEquippedTitle(p)}, Best F${p.stats.bestFloor}${ascTag}).`;
      el.btnHallClaim.textContent = 'Etch My Name on Wall';
    } else {
      el.hallCtaDesc.textContent = 'Clear Floor 5 (2048 Dragon) in Quest mode to etch your name, Boss Crest, and Title onto the global wall.';
      el.btnHallClaim.textContent = 'Locked (Clear Floor 5)';
    }
  }
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderHallOfFame() {
  if (!el.hallList) return;
  if (hallLoading) {
    el.hallList.innerHTML = '<p class="hall-empty">Loading Champions…</p>';
    return;
  }
  if (!Array.isArray(hallChampions)) {
    el.hallList.innerHTML = '<p class="hall-empty">Hall of Fame is offline right now.</p>';
    return;
  }
  if (hallChampions.length === 0) {
    el.hallList.innerHTML = '<p class="hall-empty">No Champions etched yet. Clear Floor 5 to claim #1.</p>';
    return;
  }

  const myId = profileStore.profile.playerId;
  el.hallList.innerHTML = '';
  hallChampions.forEach((entry, idx) => {
    const row = document.createElement('div');
    row.className = `hall-row${entry.playerId === myId ? ' is-me' : ''}`;
    const titleDef = getHeroTitleDef(entry.titleId);
    const titleLabel = titleDef && titleDef.id !== 'auto' ? titleDef.name : `Lv.${entry.heroLevel}`;
    const floorTag = entry.bestAscension > 0 ? `F${entry.bestFloor} T${entry.bestAscension}` : `F${entry.bestFloor}`;
    row.innerHTML = `
      <span class="hall-rank">#${idx + 1}</span>
      <span class="hall-crest" aria-hidden="true">${renderMonsterSvg(entry.crestArchetype || 'dragon', { enraged: entry.bestAscension > 0 })}</span>
      <span class="hall-info">
        <span class="hall-name">${escapeHtml(entry.nickname)}</span>
        <span class="hall-title">${escapeHtml(titleLabel)} &middot; Lv.${entry.heroLevel}</span>
      </span>
      <span class="hall-score">
        <span class="hall-floor">${floorTag}</span>
        <span class="hall-tile">${entry.maxTile} tile</span>
      </span>
    `;
    el.hallList.appendChild(row);
  });
}

async function loadHallOfFame() {
  if (hallLoading) return;
  hallLoading = true;
  renderHallOfFame();
  try {
    const res = await fetch('/api/champions?limit=25');
    if (!res.ok) throw new Error('Hall unavailable');
    const data = await res.json();
    hallChampions = Array.isArray(data?.champions) ? data.champions : [];
  } catch {
    hallChampions = null;
  } finally {
    hallLoading = false;
    renderHallOfFame();
  }
}

async function claimHallOfFame() {
  const p = profileStore.profile;
  if (!canClaimHallOfFame(p.stats)) {
    showToast('Clear Floor 5 in Quest mode first.');
    return;
  }
  if (el.btnHallClaim) {
    el.btnHallClaim.disabled = true;
    el.btnHallClaim.textContent = 'Etching…';
  }
  try {
    await profileStore.syncToCloud();
    const res = await fetch('/api/champions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'claim',
        playerId: p.playerId,
        nickname: p.nickname || 'Player',
        titleId: p.cosmetics?.titleId || 'dragonslayer',
        crestArchetype: resolveChampionCrest(p),
        bestFloor: p.stats.bestFloor || 5,
        bestAscension: p.stats.bestAscension || 0,
        maxTile: Math.max(p.stats.maxTile || 0, 256),
        heroLevel: p.level || 1
      })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'Could not update Hall of Fame');
    }
    hallChampions = Array.isArray(data?.champions) ? data.champions : [];
    sound.playGiftUnlock(0);
    triggerHaptic([14, 18, 14]);
    renderHallOfFame();
    showToast('Etched onto the Wall of Champions!');
  } catch (err) {
    showToast(err?.message || 'Could not reach Hall of Fame');
  } finally {
    renderVaultUI();
  }
}

let lastRenderedBossKey = '';

function getCellCenterInStage(row, col) {
  if (!el.stageMain || !el.tileLayer) return null;
  const stageRect = el.stageMain.getBoundingClientRect();
  const layerRect = el.tileLayer.getBoundingClientRect();
  if (!layerRect.width) return null;
  const { x, y } = getTilePosition(row, col);
  return {
    x: layerRect.left - stageRect.left + x + boardMetrics.cellSize / 2,
    y: layerRect.top - stageRect.top + y + boardMetrics.cellSize / 2
  };
}

function getBossCenterInStage() {
  if (!el.stageMain || !el.bossAvatarBox) return null;
  const stageRect = el.stageMain.getBoundingClientRect();
  const bossRect = el.bossAvatarBox.getBoundingClientRect();
  if (!bossRect.width) return null;
  return {
    x: bossRect.left - stageRect.left + bossRect.width / 2,
    y: bossRect.top - stageRect.top + bossRect.height / 2
  };
}

function launchCombatBoltsToBoss(merges, { isCrit = false } = {}) {
  if (!el.combatFxLayer || !merges?.length) return;
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const target = getBossCenterInStage();
  if (!target) return;

  for (const m of merges.slice(0, 4)) {
    const start = getCellCenterInStage(m.row, m.col);
    if (!start) continue;
    const bolt = document.createElement('div');
    bolt.className = `combat-bolt${isCrit ? ' is-crit' : ''}`;
    bolt.style.setProperty('--sx', `${start.x.toFixed(1)}px`);
    bolt.style.setProperty('--sy', `${start.y.toFixed(1)}px`);
    bolt.style.setProperty('--tx', `${target.x.toFixed(1)}px`);
    bolt.style.setProperty('--ty', `${target.y.toFixed(1)}px`);
    el.combatFxLayer.appendChild(bolt);
    setTimeout(() => bolt.remove(), 220);
  }
}

function launchBossStrikeBoltToTile(row, col, type = 'freeze') {
  if (!el.combatFxLayer) return;
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const start = getBossCenterInStage();
  const target = getCellCenterInStage(row, col);
  if (!start || !target) return;

  const bolt = document.createElement('div');
  bolt.className = 'combat-bolt is-boss-strike';
  bolt.dataset.type = type;
  bolt.style.setProperty('--sx', `${start.x.toFixed(1)}px`);
  bolt.style.setProperty('--sy', `${start.y.toFixed(1)}px`);
  bolt.style.setProperty('--tx', `${target.x.toFixed(1)}px`);
  bolt.style.setProperty('--ty', `${target.y.toFixed(1)}px`);
  el.combatFxLayer.appendChild(bolt);
  setTimeout(() => bolt.remove(), 260);
}

function spawnBossDamageFloat(damage, { isCrit = false, customLabel = null } = {}) {
  if (!el.bossHitPopups) return;
  const tag = document.createElement('span');
  tag.className = `boss-dmg-float${isCrit ? ' is-crit' : ''}`;
  tag.textContent = customLabel || (isCrit ? `CRIT -${damage}!` : `-${damage}`);
  el.bossHitPopups.appendChild(tag);
  setTimeout(() => tag.remove(), 800);
}

function triggerBossHitAnim(isCrit = false, damage = 0) {
  if (!el.bossRow) return;
  el.bossRow.classList.remove('is-hit', 'is-crit');
  void el.bossRow.offsetWidth;
  const cls = isCrit ? 'is-crit' : 'is-hit';
  el.bossRow.classList.add(cls);
  if (damage > 0) {
    spawnBossDamageFloat(damage, { isCrit });
  }
  setTimeout(() => el.bossRow.classList.remove(cls), isCrit ? 290 : 230);
}

function triggerBossAttackLunge() {
  if (!el.bossRow) return;
  el.bossRow.classList.remove('is-attacking');
  void el.bossRow.offsetWidth;
  el.bossRow.classList.add('is-attacking');
  setTimeout(() => el.bossRow.classList.remove('is-attacking'), 300);
}

function triggerBossStunReact() {
  if (!el.bossRow) return;
  el.bossRow.classList.remove('is-stunned-react');
  void el.bossRow.offsetWidth;
  el.bossRow.classList.add('is-stunned-react');
  setTimeout(() => el.bossRow.classList.remove('is-stunned-react'), 460);
}

function updateQuestHud() {
  if (activeMode !== 'quest' || questPhase !== 'playing' || !questRun) return;
  const { boss, floor, relics, ascensionTier } = questRun;
  const bossKey = boss.archetype || getBossSemanticKey(floor);
  const isPhase2 = (boss.phase || 1) >= 2;
  const armorCount = boss.armor || 0;
  const isCharging = boss.ability && boss.cooldown > 0 && (boss.movesUntilCast <= 1 || Boolean(questRun.telegraph));

  if (el.bossRow) {
    el.bossRow.dataset.boss = bossKey;
    el.bossRow.classList.toggle('is-phase2', isPhase2);
    el.bossRow.classList.toggle('is-charging', Boolean(isCharging));
    if (boss.hp > 0) {
      el.bossRow.classList.remove('is-defeated');
    }
  }
  if (el.bossAvatarBox) {
    el.bossAvatarBox.dataset.boss = bossKey;
  }

  const renderKey = `${floor}:${bossKey}:${isPhase2 ? 2 : 1}:${armorCount > 0 ? 1 : 0}`;
  if (renderKey !== lastRenderedBossKey || !el.bossAvatar.innerHTML) {
    lastRenderedBossKey = renderKey;
    el.bossAvatar.innerHTML = renderMonsterPortrait(boss);
  }

  el.bossFloorTag.textContent = ascensionTier > 0 ? `F${floor}·T${ascensionTier}` : `F${floor}`;
  el.bossName.textContent = boss.name;
  el.bossHpText.textContent = `${boss.hp.toLocaleString()} / ${boss.maxHp.toLocaleString()}`;

  if (el.bossChainTag) {
    const showChain = mergeStreak >= 2;
    el.bossChainTag.classList.toggle('is-hidden', !showChain);
    el.bossChainTag.classList.toggle('is-hot', mergeStreak >= 4);
    if (showChain) {
      el.bossChainTag.innerHTML = `${renderIcon(mergeStreak >= 5 ? 'bolt' : 'flame', { size: 10 })}<span>${mergeStreak}x</span>`;
    }
  }

  if (el.bossPhaseTag) {
    el.bossPhaseTag.classList.toggle('is-hidden', !isPhase2);
    el.bossPhaseTag.textContent = 'P2';
  }
  if (el.bossArmorTag) {
    el.bossArmorTag.classList.toggle('is-hidden', armorCount <= 0);
    if (armorCount > 0) {
      el.bossArmorTag.innerHTML = `${renderIcon('armor', { size: 10 })}<span>${armorCount}</span>`;
    }
  }

  const hpPct = Math.max(0, Math.min(100, (boss.hp / Math.max(1, boss.maxHp)) * 100));
  el.bossHpFill.style.width = `${hpPct.toFixed(1)}%`;
  if (el.bossHpTrail) {
    el.bossHpTrail.style.width = `${hpPct.toFixed(1)}%`;
  }
  el.bossHpFill.classList.toggle('is-armored', armorCount > 0);
  el.bossHpFill.classList.toggle('is-phase2', isPhase2 && armorCount <= 0);

  el.bossIntent.classList.remove('is-danger', 'is-stunned');
  if (!boss.ability || boss.cooldown <= 0) {
    el.bossIntent.textContent = 'Warm-up';
  } else {
    const teleType = questRun.telegraph?.type || boss.ability;
    const iconName =
      teleType === 'stone' ? 'stone' :
      teleType === 'scorch' ? 'scorch' :
      teleType === 'scramble' ? 'scramble' :
      teleType === 'slime' ? 'boss_slime' :
      teleType === 'alternate' ? ((boss.castCount + 1) % 2 === 1 ? 'frost' : 'stone') :
      'frost';
    const actionLabel = getBossActionLabel(boss, questRun.telegraph);
    el.bossIntent.innerHTML = `${renderIcon(iconName, { size: 11 })}<span>${actionLabel}</span>`;
    if (isCharging) {
      el.bossIntent.classList.add('is-danger');
    } else if (boss.movesUntilCast > boss.cooldown) {
      el.bossIntent.classList.add('is-stunned');
    }
  }

  el.questRelicStrip.innerHTML = '';
  if (relics && relics.length > 0) {
    for (const r of relics) {
      const def = getRelicDef(r.id);
      if (!def) continue;
      const chip = document.createElement('span');
      chip.className = 'relic-chip';
      chip.title = `${def.name} (Lv.${r.level}): ${def.desc}`;
      chip.innerHTML = `${renderIcon(getRelicIconName(r.id), { size: 12 })}${r.level > 1 ? '<span>2</span>' : ''}`;
      el.questRelicStrip.appendChild(chip);
    }
  }

  renderTacticalBoardLayer();
}

function updateStageVisibility() {
  const inBattleLobby =
    activeMode === 'battle' && (battle.phase === 'lobby' || battle.phase === 'waiting');
  const inActiveBattle = activeMode === 'battle' && !inBattleLobby;
  const inQuestCamp = activeMode === 'quest' && questPhase === 'camp';
  const inActiveQuest = activeMode === 'quest' && questPhase === 'playing';
  const inLobby = inBattleLobby || inQuestCamp;

  el.appShell.classList.toggle('is-battle-active', inActiveBattle);
  el.appShell.classList.toggle('is-quest-active', inActiveQuest);

  el.battleLobby.classList.toggle('is-hidden', !inBattleLobby);
  el.battleHud.classList.toggle('is-hidden', !inActiveBattle);

  el.questLobby.classList.toggle('is-hidden', !inQuestCamp);
  el.questHud.classList.toggle('is-hidden', !inActiveQuest);

  // Hide score HUD bar in lobbies AND active Quest (where Boss Arena carries Combat HP)
  el.hudBar.classList.toggle('is-hidden', inLobby || inActiveQuest);
  if (inLobby) {
    el.statusBanner.classList.add('is-hidden');
  }
  el.boardFrame.classList.toggle('is-hidden', inLobby);
  el.powerupDock.classList.toggle('is-hidden', inLobby);

  // Hide New button during active Battle or Quest (they have Leave / Camp buttons)
  el.btnNewGame.classList.toggle('is-hidden', inActiveBattle || inActiveQuest);
}

function updateBattleHud() {
  if (activeMode !== 'battle') return;
  el.rivalName.textContent = battle.rival.name || 'Rival';
  if (el.rivalTitleTag) {
    const rivalTitle = battle.rival.title || '';
    el.rivalTitleTag.textContent = rivalTitle;
    el.rivalTitleTag.classList.toggle('is-hidden', !rivalTitle);
  }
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
  el.modeQuestBtn.classList.toggle('is-active', activeMode === 'quest');
  el.modeQuestBtn.setAttribute('aria-selected', String(activeMode === 'quest'));
  el.modeBattleBtn.classList.toggle('is-active', activeMode === 'battle');
  el.modeBattleBtn.setAttribute('aria-selected', String(activeMode === 'battle'));

  const todayCleared =
    dailyMeta.lastClearedDate === todayKey ||
    (gameState?.mode === 'daily' && gameState.dailyCleared);
  el.dailyDot.classList.toggle('is-cleared', Boolean(todayCleared));

  if (!gameState) return;

  if (el.statPrimaryLabel) {
    el.statPrimaryLabel.textContent = gameState.mode === 'quest' ? 'Damage' : 'Score';
  }
  el.statScore.textContent =
    gameState.mode === 'quest' && questRun
      ? questRun.totalDamage.toLocaleString()
      : gameState.score.toLocaleString();

  if (gameState.mode === 'quest' && questRun) {
    el.statSecondaryLabel.textContent = 'Run Shards';
    el.statSecondaryValue.textContent = `${questRun.shardsEarned} sh`;
    el.pillDailyMeta.classList.add('is-hidden');
    el.btnShareInline.classList.add('is-hidden');
    updateQuestHud();
  } else if (gameState.mode === 'battle') {
    el.statSecondaryLabel.textContent = 'Attacks';
    el.statSecondaryValue.textContent = `${battle.stats.attacksSent} sent`;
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
      el.dailyMetaLabel.textContent = 'Crown 2048';
    } else if (gameState.dailyCleared) {
      el.dailyMetaLabel.textContent = 'Cleared';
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
  const undo = gameState.charges.undo || 0;
  const swap = gameState.charges.swap || 0;
  const hammer = gameState.charges.hammer || 0;
  const dbl = gameState.charges.double || 0;
  const smelt = gameState.charges.smelt || 0;

  const battleLocked = gameState.mode === 'battle' && battle.phase !== 'playing';
  const questDraftLocked = gameState.mode === 'quest' && Boolean(questRun?.pendingDraft);
  const locked = battleLocked || questDraftLocked;

  el.puUndoCount.textContent = String(undo);
  el.puSwapCount.textContent = String(swap);
  el.puHammerCount.textContent = String(hammer);
  if (el.puDoubleCount) el.puDoubleCount.textContent = String(dbl);
  if (el.puSmeltCount) el.puSmeltCount.textContent = String(smelt);

  const canHammer =
    gameState.tiles.length > 1 ||
    gameState.tiles.some((t) => isFrozenTile(t) || isScorchedTile(t));
  const canDouble = gameState.tiles.some((t) => !isStoneTile(t) && t.value <= 512);
  const canSmelt =
    gameState.tiles.some((t) => isStoneTile(t) || isFrozenTile(t) || isScorchedTile(t)) ||
    (gameState.tiles.some((t) => !isStoneTile(t) && t.value === 2) && gameState.tiles.length >= 2);

  el.puUndo.disabled = locked || undo <= 0 || gameState.undoStack.length === 0;
  el.puSwap.disabled = locked || swap <= 0 || gameState.tiles.length < 2;
  el.puHammer.disabled = locked || hammer <= 0 || !canHammer;
  if (el.puDouble) el.puDouble.disabled = locked || dbl <= 0 || !canDouble;
  if (el.puSmelt) el.puSmelt.disabled = locked || smelt <= 0 || !canSmelt;

  el.puSwap.classList.toggle('is-armed', activePowerUp === 'swap');
  el.puHammer.classList.toggle('is-armed', activePowerUp === 'hammer');
  if (el.puDouble) el.puDouble.classList.toggle('is-armed', activePowerUp === 'double');

  el.board.classList.toggle('mode-swap', activePowerUp === 'swap');
  el.board.classList.toggle('mode-hammer', activePowerUp === 'hammer');
  el.board.classList.toggle('mode-double', activePowerUp === 'double');

  if (gameState.mode !== 'quest') {
    renderTacticalBoardLayer();
  }
}

function updateStatusBanner() {
  if (!gameState) return;
  el.statusBanner.classList.remove('is-targeting', 'is-targeting-hammer');
  el.btnCancelPowerup.classList.add('is-hidden');
  el.streakPill.classList.add('is-hidden');
  el.streakPill.classList.remove('is-hot');

  if (activePowerUp === 'swap') {
    el.statusBanner.classList.remove('is-hidden');
    el.statusBanner.classList.add('is-targeting');
    el.statusBadge.classList.remove('is-hidden');
    el.statusBadge.textContent = 'SWAP';
    el.statusText.textContent = swapFirstTileId
      ? 'Tap second tile to swap.'
      : 'Tap first tile to swap.';
    el.btnCancelPowerup.classList.remove('is-hidden');
    return;
  }

  if (activePowerUp === 'hammer') {
    el.statusBanner.classList.remove('is-hidden');
    el.statusBanner.classList.add('is-targeting-hammer');
    el.statusBadge.classList.remove('is-hidden');
    el.statusBadge.textContent = 'SMASH';
    el.statusText.textContent =
      gameState.mode === 'battle' || gameState.mode === 'quest'
        ? 'Tap tile/Stone to smash, or Ice/Scorch to clear.'
        : 'Tap any tile to remove it.';
    el.btnCancelPowerup.classList.remove('is-hidden');
    return;
  }

  if (activePowerUp === 'double') {
    el.statusBanner.classList.remove('is-hidden');
    el.statusBanner.classList.add('is-targeting');
    el.statusBadge.classList.remove('is-hidden');
    el.statusBadge.textContent = 'x2';
    el.statusText.textContent = 'Tap any tile (up to 512) to double it.';
    el.btnCancelPowerup.classList.remove('is-hidden');
    return;
  }

  // Contextual-only banner during Quest urgent 1-turn Boss Lock / Telegraph warning
  if (gameState.mode === 'quest' && questRun) {
    if (questRun.lockedDirection) {
      el.statusBanner.classList.remove('is-hidden');
      el.statusBanner.classList.add('is-targeting-hammer');
      el.statusBadge.classList.remove('is-hidden');
      el.statusBadge.textContent = `NO ${questRun.lockedDirection.toUpperCase()}`;
      el.statusText.textContent = `Direction locked for 1 move.`;
      return;
    }
    if (questRun.telegraph) {
      el.statusBanner.classList.remove('is-hidden');
      el.statusBadge.classList.remove('is-hidden');
      el.statusBadge.textContent = 'INCOMING';
      el.statusText.textContent = 'Dodge marked cell or Stun Boss!';
      return;
    }
  }

  // Hide the permanent tip strip during normal play for a clean, calm board
  el.statusBanner.classList.add('is-hidden');
}

function updateSwapSelectionVisuals() {
  for (const [id, node] of tileElements.entries()) {
    node.classList.toggle('is-swap-selected', activePowerUp === 'swap' && id === swapFirstTileId);
  }
}

function showOverlay(kind, meta = {}) {
  overlayState = kind;
  el.boardOverlay.classList.remove('is-hidden', 'is-relic-draft');
  el.overlayStats.classList.add('is-hidden');
  el.relicDraftList.classList.add('is-hidden');
  el.relicDraftList.innerHTML = '';
  if (el.overlayGiftBanner) {
    el.overlayGiftBanner.classList.add('is-hidden');
    el.overlayGiftBanner.innerHTML = '';
  }
  el.overlayActions.classList.remove('is-hidden');
  el.btnOverlayTertiary.classList.add('is-hidden');

  if (kind === 'quest_relic_draft' && questRun) {
    el.boardOverlay.classList.add('is-relic-draft');
    const isCrown = Boolean(meta.crownVictory);
    el.overlayKicker.textContent = isCrown
      ? 'FLOOR 5 DRAGON SLAIN'
      : `FLOOR ${questRun.floor} CLEARED`;
    el.overlayTitle.textContent = isCrown ? 'Crown Victory: Pick Relic' : 'Choose 1 Relic';
    const rewardLine =
      meta.shardsReward || meta.xpReward
        ? `+${meta.shardsReward || 0} Shards | +${meta.xpReward || 0} XP`
        : 'Pick a passive power for the next Floor Boss.';
    el.overlaySubtitle.textContent = rewardLine;

    // Milestone Gift Unlocked + Collectible Trophy Card Banner
    if (el.overlayGiftBanner && questRun.boss) {
      const gifts = Array.isArray(meta.newGifts) ? meta.newGifts : [];
      const primaryGift = gifts[0] || null;
      const boss = questRun.boss;
      const trophyPayload = {
        bossName: boss.name,
        archetype: boss.archetype || getBossSemanticKey(questRun.floor),
        floor: questRun.floor,
        ascensionTier: questRun.ascensionTier || 0,
        heroName: profileStore.profile.nickname || 'Player',
        heroTitle: resolveEquippedTitle(profileStore.profile),
        maxTile: getMaxTile(questRun.boardState.tiles),
        stat2Label: 'MOVES',
        stat2Value: String(questRun.boardState.moves || 0),
        stat3Label: 'DAMAGE',
        stat3Value: (questRun.totalDamage || boss.maxHp || 0).toLocaleString()
      };

      el.overlayGiftBanner.classList.remove('is-hidden');
      const kickerLabel = primaryGift
        ? gifts.length > 1
          ? `GIFT UNLOCKED (+${gifts.length - 1} MORE IN VAULT)`
          : 'GIFT UNLOCKED'
        : 'BOSS TROPHY STAMPED';
      const titleText = primaryGift
        ? `${primaryGift.name} (${primaryGift.kind === 'skin' ? 'Theme' : primaryGift.kind === 'sound' ? 'Sound' : 'Title'})`
        : `${boss.name} added to Trophy Wall`;

      el.overlayGiftBanner.innerHTML = `
        <div class="overlay-gift-info">
          <span class="overlay-gift-kicker">${kickerLabel}</span>
          <span class="overlay-gift-name">${titleText}</span>
        </div>
        <div class="overlay-gift-actions"></div>
      `;
      const actionsWrap = el.overlayGiftBanner.querySelector('.overlay-gift-actions');
      if (primaryGift && actionsWrap) {
        const equipBtn = document.createElement('button');
        equipBtn.type = 'button';
        equipBtn.className = 'overlay-gift-btn';
        equipBtn.textContent = 'Equip';
        equipBtn.addEventListener('click', () => {
          equipMilestoneGift(primaryGift);
          equipBtn.textContent = 'Equipped';
          equipBtn.disabled = true;
        });
        actionsWrap.appendChild(equipBtn);
      }
      if (actionsWrap) {
        const cardBtn = document.createElement('button');
        cardBtn.type = 'button';
        cardBtn.className = 'overlay-gift-btn is-secondary';
        cardBtn.textContent = 'Save Card';
        cardBtn.addEventListener('click', () => {
          sound.unlock();
          exportBossTrophyCard(trophyPayload);
        });
        actionsWrap.appendChild(cardBtn);
      }
    }

    const draft = questRun.pendingDraft || [];
    if (draft.length > 0) {
      el.relicDraftList.classList.remove('is-hidden');
      el.overlayActions.classList.add('is-hidden');
      for (const choice of draft) {
        const def = getRelicDef(choice.id);
        if (!def) continue;
        const card = document.createElement('button');
        card.type = 'button';
        card.className = 'relic-card';
        card.innerHTML = `
          <span class="relic-card-icon" aria-hidden="true">${renderIcon(getRelicIconName(choice.id), { size: 20 })}</span>
          <span class="relic-card-body">
            <span class="relic-card-top">
              <span class="relic-card-name">${def.name}</span>
              <span class="relic-card-badge">${choice.nextLevel >= 2 ? 'UPGRADE LV.2' : 'NEW'}</span>
            </span>
            <span class="relic-card-desc">${def.desc}</span>
          </span>
        `;
        card.addEventListener('click', () => {
          sound.unlock();
          pickQuestRelic(choice.id);
        });
        el.relicDraftList.appendChild(card);
      }
      if (isCrown) {
        el.btnOverlayTertiary.classList.remove('is-hidden');
        el.btnOverlayTertiary.textContent = 'Return to Camp & Bank Rewards';
      }
    } else {
      // All 4 relic slots are already Lv.2 maxed
      el.btnOverlayPrimary.textContent = `Enter Floor ${questRun.floor + 1}`;
      el.btnOverlaySecondary.textContent = 'Return to Camp';
    }
    return;
  }

  if (kind === 'quest_gameover' && questRun) {
    el.overlayKicker.textContent = `FLOOR ${questRun.floor} | BOARD LOCKED`;
    el.overlayTitle.textContent = 'Rescue Your Run';
    el.overlaySubtitle.textContent =
      'You still have power-ups left. Use Undo, Swap, or Hammer to stay alive.';
    el.overlayStats.classList.remove('is-hidden');
    el.overlayStats.innerHTML = `
      <div class="overlay-stat-box"><strong>F${questRun.floor}</strong><span>Floor</span></div>
      <div class="overlay-stat-box"><strong>${questRun.totalDamage.toLocaleString()}</strong><span>Damage</span></div>
      <div class="overlay-stat-box"><strong>${questRun.shardsEarned}</strong><span>Shards</span></div>
    `;
    el.btnOverlayPrimary.textContent = 'Use Power-Up';
    el.btnOverlaySecondary.textContent = 'End Run & Collect';
    return;
  }

  if (kind === 'quest_run_summary' && meta.summary) {
    const s = meta.summary;
    el.overlayKicker.textContent = s.crownCleared ? 'QUEST CONQUERED' : 'QUEST RUN COMPLETE';
    el.overlayTitle.textContent = `Reached Floor ${s.floor}`;
    el.overlaySubtitle.textContent = `Banked +${s.totalShards} Shards and +${s.totalXp} XP to cloud. Spend Shards at the Shrine.`;
    el.overlayStats.classList.remove('is-hidden');
    el.overlayStats.innerHTML = `
      <div class="overlay-stat-box"><strong>F${s.floor}</strong><span>Floor</span></div>
      <div class="overlay-stat-box"><strong>${s.totalShards}</strong><span>Shards</span></div>
      <div class="overlay-stat-box"><strong>${s.maxTile}</strong><span>Best Tile</span></div>
    `;
    el.btnOverlayPrimary.textContent = 'Upgrade Shrine';
    el.btnOverlaySecondary.textContent = 'Run Again';
    return;
  }

  if (kind === 'battle_countdown') {
    el.overlayKicker.textContent = `VS ${battle.rival.name.toUpperCase()}`;
    el.overlayTitle.textContent = String(meta.count ?? '3');
    el.overlaySubtitle.textContent = 'Same seed. First to 2048 or highest score in 3:00.';
    el.overlayActions.classList.add('is-hidden');
    return;
  }

  if (kind === 'battle_result') {
    const myScore = gameState?.score || 0;
    const rivalScore = battle.rival.score || 0;
    const outcome = meta.outcome || (myScore > rivalScore ? 'win' : myScore < rivalScore ? 'lose' : 'draw');
    el.overlayKicker.textContent = meta.reason || 'MATCH COMPLETE';
    el.overlayTitle.textContent =
      outcome === 'win' ? 'Victory' : outcome === 'lose' ? 'Defeat' : 'Draw Match';
    el.overlaySubtitle.textContent =
      outcome === 'win'
        ? `You outplayed ${battle.rival.name}. Sent ${battle.stats.attacksSent} attacks, blocked ${battle.stats.attacksBlocked}.`
        : outcome === 'lose'
          ? `${battle.rival.name} took this round. Ready for a rematch?`
          : `Dead even against ${battle.rival.name}.`;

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
    el.overlayTitle.textContent = '2048 Forged';
    el.overlaySubtitle.textContent = 'All power-ups recharged (+1 each). Keep pushing for 4096.';
    renderStats();
    el.btnOverlayPrimary.textContent = 'Keep Playing';
    el.btnOverlaySecondary.textContent = 'New Game';
    return;
  }

  if (kind === 'daily_clear') {
    const num = getDailyNumber(gameState.dateKey);
    el.overlayKicker.textContent = `DAILY #${num} CLEARED`;
    el.overlayTitle.textContent = '1024 Reached';
    el.overlaySubtitle.textContent = `Daily streak: ${dailyMeta.streak} day${dailyMeta.streak === 1 ? '' : 's'}. Keep going for the 2048 Crown.`;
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
    el.overlayTitle.textContent = '2048 Mastered';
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
    ? 'You still have power-ups left. Use Undo, Swap, or Hammer to rescue this run.'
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
  el.boardOverlay.classList.remove('is-relic-draft');
}

// ============================================================================
// 2048 Quest Roguelike Lifecycle
// ============================================================================

function startOrResumeQuestRun({ forceNew = false } = {}) {
  sound.unlock();
  if (document.activeElement && typeof document.activeElement.blur === 'function') {
    document.activeElement.blur();
  }
  window.scrollTo(0, 0);

  if (!forceNew && profileStore.activeQuestRun && !profileStore.activeQuestRun.finished) {
    questRun = profileStore.activeQuestRun;
    gameState = questRun.boardState;
  } else {
    const offerings = [...selectedOfferings];
    const cost = getOfferingsCost(offerings);
    if (cost > 0) {
      const spend = profileStore.spendShards(cost);
      if (!spend.ok) {
        showToast('Not enough Shards for selected Offerings');
        return;
      }
    }
    questRun = createQuestRun(profileStore.profile.upgrades, undefined, {
      ascensionTier: selectedAscension,
      offerings
    });
    selectedOfferings.clear();
    gameState = questRun.boardState;
    profileStore.recordStat('runsPlayed', 1, { mode: 'add' });
    profileStore.setActiveQuestRun(questRun, { immediate: true });
    if (offerings.length > 0) {
      showToast(`Forge Offerings active (-${cost} sh)`);
    }
  }

  questPhase = 'playing';
  mergeStreak = 0;
  cancelPowerUpMode();
  hideOverlay();
  updateHUD();

  requestAnimationFrame(() => {
    computeBoardMetrics();
    renderTilesFull();
    if (questRun.pendingDraft) {
      showOverlay('quest_relic_draft');
    } else if (gameState.gameOver) {
      showOverlay('quest_gameover');
    }
  });
}

function pickQuestRelic(relicId) {
  if (!questRun) return;
  selectRelicAndAdvanceFloor(questRun, relicId, profileStore.profile.upgrades);
  if (relicId) {
    profileStore.unlockRelics([relicId]);
  }
  profileStore.setActiveQuestRun(questRun, { immediate: true });

  sound.playRelicPick(0);
  triggerHaptic([12, 16, 12]);
  hideOverlay();
  renderTilesFull();
  updateHUD();

  const boss = questRun.boss;
  showToast(`Floor ${questRun.floor}: ${boss.name} (${boss.maxHp} HP)`);

  if (questRun.boardState.gameOver) {
    if (hasAnyPowerUp(gameState)) {
      showOverlay('quest_gameover');
    } else {
      finalizeQuestRun();
    }
  }
}

function finalizeQuestRun() {
  if (!questRun) return;
  const bonus = computeRunEndBonus(questRun);
  profileStore.grantShards(bonus.bonusShards);
  awardHeroXp(bonus.bonusXp);
  profileStore.recordStat('bestFloor', questRun.bossesDefeated);

  const summary = {
    floor: questRun.floor,
    totalShards: questRun.shardsEarned + bonus.bonusShards,
    totalXp: questRun.xpEarned + bonus.bonusXp,
    maxTile: bonus.maxTile,
    crownCleared: questRun.crownCleared
  };

  questRun.finished = true;
  profileStore.setActiveQuestRun(null, { immediate: true });
  sound.playGameOver(0.24);
  updateHUD();
  showOverlay('quest_run_summary', { summary });
}

function returnToQuestCamp() {
  if (questRun && !questRun.finished) {
    questRun.boardState = gameState;
    profileStore.setActiveQuestRun(questRun, { immediate: true });
  }
  questPhase = 'camp';
  hideOverlay();
  cancelPowerUpMode();
  renderProfileUI();
  updateHUD();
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
      title: resolveEquippedTitle(profileStore.profile),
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
  el.incomingText.innerHTML = isStone
    ? `${renderIcon('stone', { size: 13 })}<span>INCOMING STONE: Merge to BLOCK</span>`
    : `${renderIcon('frost', { size: 13 })}<span>INCOMING FREEZE: Merge to BLOCK</span>`;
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
    particles.spawnPopup(x, y - 16, 'STONE HIT', {
      color: '#FAF7F0',
      bg: '#4B4640',
      size: 13.5,
      rise: 34,
      duration: 850
    });
  } else if (res.type === 'freeze') {
    const node = tileElements.get(res.tile.id);
    if (node) syncTileDecorations(node, res.tile);
    const { x, y } = getTileCenterOnCanvas(res.tile.row, res.tile.col);
    particles.spawnRing(x, y, 2, { maxRadius: 56, lineWidth: 3 });
    particles.spawnPopup(x, y - 16, 'FROZEN', {
      color: '#F0F9FF',
      bg: '#146682',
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
    profileStore.recordStat('battleWins', 1, { mode: 'add' });
    awardHeroXp(45);
    sound.playVictory(0.05);
  } else if (outcome === 'lose') {
    awardHeroXp(20);
    sound.playGameOver(0.05);
  } else {
    awardHeroXp(25);
  }

  updateHUD();
  showOverlay('battle_result', { outcome, reason });
}

function beginBattleMatch({ kind, seed, rivalName, rivalTitle = '', roomCode = null, transportLabel = 'AI' }) {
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
    title: rivalTitle || '',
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
  const aiTitleMap = {
    rookie: 'Slimebreaker',
    pro: 'Stonebreaker',
    master: 'Dragonslayer'
  };
  const aiTitle = aiTitleMap[battleDifficulty] || 'Stonebreaker';
  const bot = new BattleBot({
    difficulty: battleDifficulty,
    seed,
    callbacks: {
      onRivalUpdate: (data) => {
        battle.rival = { ...data, title: aiTitle };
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
    rivalTitle: aiTitle,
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
  if (gameState.mode === 'quest' && (questPhase !== 'playing' || !questRun || questRun.pendingDraft)) return;
  if (activePowerUp) cancelPowerUpMode();

  // Boss Phase 2 Swipe Lock check (Iron Sentinel / Obsidian King)
  if (gameState.mode === 'quest' && questRun?.lockedDirection === direction) {
    bumpBoard(direction);
    sound.playBump(0);
    triggerHaptic([14, 14]);
    particles.spawnPopup(particles.width / 2, particles.height / 2, `NO ${direction.toUpperCase()}!`, {
      color: '#FFFFFF',
      bg: '#B42C24',
      size: 14,
      rise: 28,
      duration: 720
    });
    return;
  }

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

  if (result.burnedTiles?.length > 0) {
    scheduleCleanup(() => {
      for (const bt of result.burnedTiles) {
        const { x, y } = getTileCenterOnCanvas(bt.row, bt.col);
        particles.burst(x, y, 32, { count: 14, smash: true });
        particles.spawnPopup(x, y - 14, 'SCORCHED /2', {
          color: '#FFFFFF',
          bg: '#B42C24',
          size: 12.5,
          rise: 28,
          duration: 780
        });
      }
    }, 125);
  }

  if (result.merges.length > 0) {
    if (gameState.mode !== 'quest') {
      popScoreDelta(result.scoreGain);
    }
    if (result.merges.length >= 2 || result.highestMerged >= 32) {
      pulseScorePill();
    }
    sound.playMerge(result.highestMerged, result.merges.length, mergeStreak, 0.068);
    triggerHaptic(
      result.merges.length >= 2 || result.highestMerged >= 128 ? [12, 18, 14] : 10
    );

    // Subtle Hero XP progression on bigger merges in Classic & Daily
    if ((gameState.mode === 'classic' || gameState.mode === 'daily') && result.highestMerged >= 64) {
      awardHeroXp(Math.round(Math.log2(result.highestMerged) * 2));
    }

    // Battle Defense: landing ANY merge blocks an incoming warning attack!
    if (gameState.mode === 'battle' && battle.pendingAttack) {
      clearPendingAttack();
      battle.stats.attacksBlocked += 1;
      sound.playAttackBlock(0.05);
      const mid = particles.width / 2;
      particles.spawnPopup(mid, 46, 'BLOCKED', {
        color: '#FAF7F0',
        bg: '#226E47',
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
          color: '#FAF7F0',
          bg: atk.type === 'stone' ? '#B42C24' : '#146682',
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

  // Quest Roguelike Turn Resolution
  if (gameState.mode === 'quest' && questRun) {
    const qEvents = resolveQuestTurn(questRun, result, mergeStreak, profileStore.profile.upgrades);

    if (qEvents.damage > 0) {
      const mergesSnapshot = result.merges;
      const dmgVal = qEvents.damage;
      const isCritVal = qEvents.isCrit;

      // Immediately launch cross-board Forge bolts from merged tiles straight into the Monster!
      scheduleCleanup(() => {
        const pts = mergesSnapshot.map((m) => {
          const { x, y } = getTileCenterOnCanvas(m.row, m.col);
          return { x, y, value: m.value };
        });
        particles.fireBossBeams(pts, { damage: dmgVal, isCrit: isCritVal });
        launchCombatBoltsToBoss(mergesSnapshot, { isCrit: isCritVal });
      }, 75);

      // Monster reacts on bolt impact (~165ms) with recoil, white hit-flash, and floating -DMG!
      scheduleCleanup(() => {
        triggerBossHitAnim(isCritVal, dmgVal);

        const mid = particles.width / 2;
        if (qEvents.weakpointHit) {
          particles.spawnPopup(mid, 52, 'WEAKPOINT CRIT!', {
            color: '#141311',
            bg: '#DFAA3B',
            size: 14,
            rise: 34,
            duration: 860
          });
        } else if (qEvents.scorchCounter) {
          particles.spawnPopup(mid, 52, 'EMBER COUNTER +40%', {
            color: '#FAF7F0',
            bg: '#B83D1B',
            size: 13.5,
            rise: 32,
            duration: 820
          });
        }
        if (qEvents.armorShattered) {
          particles.spawnPopup(mid, 78, `ARMOR SHATTERED +${qEvents.armorShatterBonus}`, {
            color: '#FAF7F0',
            bg: '#146682',
            size: 14,
            rise: 36,
            duration: 940
          });
          triggerBoardJuice(4, 256, true);
        }
      }, 165);

      if (qEvents.armorShattered) {
        sound.playArmorShatter(0.08);
      } else if (qEvents.weakpointHit && !qEvents.bossDefeated) {
        sound.playWeakpointCrit(0.05);
      } else if (qEvents.isCrit && !qEvents.bossDefeated) {
        sound.playBossCrit(0.09);
      }
    }

    if (qEvents.interrupted) {
      sound.playInterrupt(0.06);
      triggerBossStunReact();
      spawnBossDamageFloat(0, { isCrit: true, customLabel: 'INTERRUPTED!' });
      scheduleCleanup(() => {
        particles.spawnPopup(particles.width / 2, 34, 'INTERRUPTED!', {
          color: '#141311',
          bg: '#DFAA3B',
          size: 14,
          rise: 30,
          duration: 840
        });
      }, 115);
    } else if (qEvents.isStun && !qEvents.bossDefeated && questRun.boss.ability) {
      triggerBossStunReact();
    }

    if (qEvents.phase2Triggered) {
      sound.playBossPhase2(0.14);
      triggerHaptic([20, 18, 28]);
      showToast(`Phase 2: ${qEvents.phase2Name}!`, { duration: 2400 });
      scheduleCleanup(() => {
        triggerBoardJuice(3, 128, true);
        spawnBossDamageFloat(0, { isCrit: false, customLabel: `PHASE 2!` });
        particles.spawnPopup(particles.width / 2, particles.height * 0.36, `PHASE 2: ${qEvents.phase2Name}`, {
          color: '#FFFFFF',
          bg: '#B42C24',
          size: 14.5,
          rise: 36,
          duration: 1050
        });
      }, 140);
    }

    if (qEvents.cleansedIce > 0 || qEvents.cleansedStone > 0 || qEvents.cleansedScorch > 0) {
      scheduleCleanup(() => {
        renderTilesFull();
        const mid = particles.width / 2;
        if (qEvents.cleansedIce > 0 || qEvents.cleansedScorch > 0) {
          particles.spawnPopup(mid, 56, 'HAZARDS CLEARED', {
            color: '#FAF7F0',
            bg: '#B83D1B',
            size: 13,
            rise: 26,
            duration: 760
          });
        }
        if (qEvents.cleansedStone > 0) {
          particles.spawnPopup(mid, 78, 'STONE SMASHED', {
            color: '#FAF7F0',
            bg: '#4B4640',
            size: 13,
            rise: 26,
            duration: 760
          });
        }
      }, 155);
    }

    if (qEvents.bossHazard) {
      if (qEvents.bossHazard.blocked) {
        triggerBossAttackLunge();
        sound.playAttackBlock(0.06);
        particles.spawnPopup(particles.width / 2, 48, 'AEGIS BLOCK', {
          color: '#FAF7F0',
          bg: '#226E47',
          size: 14,
          rise: 30,
          duration: 820
        });
      } else if (qEvents.bossHazard.dodged) {
        triggerBossAttackLunge();
        sound.playInterrupt(0.05);
        particles.spawnPopup(particles.width / 2, 48, 'DODGED!', {
          color: '#FAF7F0',
          bg: '#226E47',
          size: 14.5,
          rise: 32,
          duration: 860
        });
      } else if (Array.isArray(qEvents.bossHazard.strikes) && qEvents.bossHazard.strikes.length > 0) {
        const strikes = qEvents.bossHazard.strikes;
        triggerBossAttackLunge();
        for (const st of strikes) {
          if (st.tile) {
            launchBossStrikeBoltToTile(st.tile.row, st.tile.col, st.type);
          }
        }
        scheduleCleanup(() => {
          sound.playAttackHit(0);
          triggerHaptic([20, 18, 20]);
          let needsFullSync = false;
          for (const st of strikes) {
            if (!st.tile) continue;
            const { x, y } = getTileCenterOnCanvas(st.tile.row, st.tile.col);
            if (st.type === 'stone') {
              const node = createTileElement(st.tile);
              node.classList.add('is-new-instant');
              el.tileLayer.appendChild(node);
              tileElements.set(st.tile.id, node);
              particles.burst(x, y, 4, { count: 16, smash: true });
              particles.spawnPopup(x, y - 16, 'BOSS STONE', {
                color: '#FAF7F0',
                bg: '#4B4640',
                size: 13,
                rise: 30,
                duration: 820
              });
            } else if (st.type === 'slime') {
              const node = createTileElement(st.tile);
              node.classList.add('is-new-instant');
              el.tileLayer.appendChild(node);
              tileElements.set(st.tile.id, node);
              particles.burst(x, y, 2, { count: 12 });
              particles.spawnPopup(x, y - 14, 'OOZE SPLIT', {
                color: '#FAF7F0',
                bg: '#226E47',
                size: 12.5,
                rise: 28,
                duration: 780
              });
            } else if (st.type === 'freeze') {
              const node = tileElements.get(st.tile.id);
              if (node) syncTileDecorations(node, st.tile);
              particles.spawnRing(x, y, 2, { maxRadius: 52, lineWidth: 3 });
              particles.spawnPopup(x, y - 16, 'FROZEN', {
                color: '#F0F9FF',
                bg: '#146682',
                size: 13,
                rise: 30,
                duration: 820
              });
            } else if (st.type === 'scorch') {
              const node = tileElements.get(st.tile.id);
              if (node) syncTileDecorations(node, st.tile);
              particles.burst(x, y, 32, { count: 14 });
              particles.spawnPopup(x, y - 16, 'SCORCHED (2mv)', {
                color: '#FFFFFF',
                bg: '#B83D1B',
                size: 12.5,
                rise: 30,
                duration: 840
              });
            } else if (st.type === 'scramble') {
              needsFullSync = true;
              particles.spawnPopup(particles.width / 2, particles.height / 2, 'VOID SCRAMBLE', {
                color: '#141311',
                bg: '#DFAA3B',
                size: 13.5,
                rise: 32,
                duration: 840
              });
            }
          }
          if (needsFullSync) {
            renderTilesFull();
          }
        }, 185);
      }
    }

    if (qEvents.lockedDirection) {
      showToast(`Boss locked ${qEvents.lockedDirection.toUpperCase()} for 1 move!`, { duration: 2000 });
    }

    if (qEvents.phoenixSaved) {
      scheduleCleanup(() => {
        renderTilesFull();
        sound.playMilestone(0);
        triggerHaptic([16, 20, 16]);
        particles.spawnPopup(particles.width / 2, particles.height / 2, 'PHOENIX RESCUE', {
          color: '#1D1A17',
          bg: '#DFAA3B',
          size: 16,
          rise: 38,
          duration: 1000
        });
      }, 175);
      showToast('Phoenix Tile rescued your board.');
    }

    if (qEvents.bossDefeated) {
      if (el.bossRow) el.bossRow.classList.add('is-defeated');
      spawnBossDamageFloat(0, { isCrit: true, customLabel: 'DEFEATED!' });
      sound.playBossDefeat(0.1);
      triggerHaptic([16, 20, 24]);

      const prevStats = {
        bestFloor: profileStore.profile.stats.bestFloor || 0,
        bestAscension: profileStore.profile.stats.bestAscension || 0
      };
      profileStore.grantShards(qEvents.shardsReward);
      awardHeroXp(qEvents.xpReward);
      profileStore.recordStat('bestFloor', questRun.floor);
      profileStore.recordStat('maxTile', getMaxTile(questRun.boardState.tiles));
      profileStore.recordBossKill(questRun.boss?.archetype || getBossSemanticKey(questRun.floor));
      if (qEvents.crownVictory && (questRun.ascensionTier || 0) > 0) {
        profileStore.recordStat('bestAscension', questRun.ascensionTier);
      }
      const newGifts = getNewlyUnlockedGifts(prevStats, profileStore.profile.stats);
      if (newGifts.length > 0) {
        sound.playGiftUnlock(0.32);
      }

      profileStore.setActiveQuestRun(questRun, { immediate: true });
      updateHUD();

      setTimeout(() => {
        showOverlay('quest_relic_draft', {
          crownVictory: qEvents.crownVictory,
          shardsReward: qEvents.shardsReward,
          xpReward: qEvents.xpReward,
          newGifts
        });
      }, 360);
      return;
    }

    profileStore.setActiveQuestRun(questRun);
    updateHUD();

    if (questRun.boardState.gameOver) {
      if (hasAnyPowerUp(gameState)) {
        sound.playGameOver(0.24);
        setTimeout(() => showOverlay('quest_gameover'), 280);
      } else {
        setTimeout(() => finalizeQuestRun(), 280);
      }
    }
    return;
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
      finishBattleMatch('win', '2048 KNOCKOUT');
      return;
    }
    updateHUD();
    if (result.gameOver && !hasAnyPowerUp(gameState)) {
      finishBattleMatch('lose', 'BOARD LOCKED');
    } else if (result.gameOver) {
      showToast('No moves left. Use Undo, Swap, or Hammer to survive.');
    }
    return;
  }

  if (result.justDailyCleared) {
    recordDailyCleared(gameState.dateKey);
    profileStore.recordStat('dailyStreak', dailyMeta.streak);
    awardHeroXp(50);
    sound.playVictory(0.13);
    updateHUD();
    setTimeout(() => showOverlay('daily_clear'), 260);
    return;
  }

  if (result.justDailyCrown) {
    recordDailyCleared(gameState.dateKey);
    profileStore.recordStat('dailyStreak', dailyMeta.streak);
    awardHeroXp(100);
    sound.playVictory(0.13);
    updateHUD();
    setTimeout(() => showOverlay('daily_crown'), 260);
    return;
  }

  if (result.justWon && !gameState.keepPlaying) {
    awardHeroXp(60);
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
  if (gameState.mode === 'quest' && questRun?.pendingDraft) return;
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

function handleSmeltAction() {
  if (!gameState) return;
  if (gameState.mode === 'battle' && battle.phase !== 'playing') return;
  if (gameState.mode === 'quest' && questRun?.pendingDraft) return;
  if (activePowerUp) cancelPowerUpMode();
  sound.unlock();

  const res = useSmelt(gameState);
  if (!res.ok) {
    showToast(
      res.reason === 'no_charges'
        ? 'No Smelt charges left'
        : 'No hazards or 2-tiles to smelt right now'
    );
    return;
  }

  hideOverlay();
  for (const t of [...res.removedTwos, ...res.removedStones]) {
    const { x, y } = getTileCenterOnCanvas(t.row, t.col);
    particles.burst(x, y, 32, { count: 14, smash: true });
  }
  particles.spawnPopup(particles.width / 2, particles.height * 0.44, 'FORGE SMELT!', {
    color: '#FAF7F0',
    bg: '#B83D1B',
    size: 16,
    rise: 38,
    duration: 920
  });
  triggerBoardJuice(3, 128, true);
  sound.playSmelt(0);
  triggerHaptic([14, 18, 16]);

  renderTilesFull();
  persistCurrentState();
  broadcastBattleState();
  updateHUD();
}

function toggleTargetingPowerUp(type) {
  if (!gameState) return;
  if (gameState.mode === 'battle' && battle.phase !== 'playing') return;
  if (gameState.mode === 'quest' && questRun?.pendingDraft) return;

  if (overlayState === 'gameover' || overlayState === 'quest_gameover') {
    hideOverlay();
  } else if (overlayState) {
    return;
  }

  if (activePowerUp === type) {
    cancelPowerUpMode();
    return;
  }

  if (type === 'swap' && ((gameState.charges.swap || 0) <= 0 || gameState.tiles.length < 2)) return;
  if (
    type === 'hammer' &&
    ((gameState.charges.hammer || 0) <= 0 ||
      (gameState.tiles.length <= 1 && !gameState.tiles.some((t) => isFrozenTile(t) || isScorchedTile(t))))
  ) {
    return;
  }
  if (
    type === 'double' &&
    ((gameState.charges.double || 0) <= 0 ||
      !gameState.tiles.some((t) => !isStoneTile(t) && t.value <= 512))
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

  if (activePowerUp === 'double') {
    const targetTile = gameState.tiles.find((t) => t.id === tileId);
    if (!targetTile) return;

    const { x, y } = getTileCenterOnCanvas(targetTile.row, targetTile.col);
    const res = useDouble(gameState, tileId);
    if (!res.ok) {
      if (res.reason === 'stone_tile') {
        showToast('Cannot double a Stone blocker');
      } else if (res.reason === 'too_high') {
        showToast('x2 Forge works on tiles up to 512');
      }
      return;
    }

    const node = tileElements.get(tileId);
    if (node) {
      syncTileDecorations(node, res.tile);
      applyTileGeometry(node, res.tile);
      node.classList.remove('is-doubled');
      void node.offsetWidth;
      node.classList.add('is-doubled');
      scheduleCleanup(() => node.classList.remove('is-doubled'), 320);
    }

    particles.burst(x, y, res.newValue, { count: 22, power: 1.35 });
    particles.spawnRing(x, y, 2048, { maxRadius: 64, lineWidth: 2.6 });
    particles.spawnPopup(x, y - 16, `x2 -> ${res.newValue}`, {
      color: '#141311',
      bg: '#DFAA3B',
      size: 14,
      rise: 34,
      duration: 840
    });
    sound.playDouble(0);
    triggerHaptic([12, 16, 12]);

    cancelPowerUpMode();
    persistCurrentState();
    broadcastBattleState();
    updateHUD();

    if (res.gameOver && gameState.mode === 'quest') {
      if (hasAnyPowerUp(gameState)) {
        setTimeout(() => showOverlay('quest_gameover'), 240);
      } else {
        setTimeout(() => finalizeQuestRun(), 240);
      }
    } else if (res.gameOver && gameState.mode !== 'battle') {
      setTimeout(() => showOverlay('gameover'), 240);
    }
    return;
  }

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
      particles.spawnPopup(x, y - 14, 'ICE BROKEN', {
        color: '#F0F9FF',
        bg: '#146682',
        size: 13,
        rise: 30,
        duration: 720
      });
    } else if (res.quenched) {
      const node = tileElements.get(tileId);
      if (node) syncTileDecorations(node, res.quenched);
      particles.burst(x, y, 32, { count: 18, smash: true });
      particles.spawnPopup(x, y - 14, 'SCORCH QUENCHED', {
        color: '#FAF7F0',
        bg: '#B83D1B',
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

    if (res.gameOver && gameState.mode === 'quest') {
      if (hasAnyPowerUp(gameState)) {
        setTimeout(() => showOverlay('quest_gameover'), 240);
      } else {
        setTimeout(() => finalizeQuestRun(), 240);
      }
    } else if (res.gameOver && gameState.mode !== 'battle') {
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

    if (res.gameOver && gameState.mode === 'quest') {
      if (hasAnyPowerUp(gameState)) {
        setTimeout(() => showOverlay('quest_gameover'), 260);
      } else {
        setTimeout(() => finalizeQuestRun(), 260);
      }
    } else if (res.gameOver && gameState.mode !== 'battle') {
      setTimeout(() => showOverlay('gameover'), 260);
    }
  }
}

function startFreshGame(mode = activeMode) {
  if (mode === 'battle' || mode === 'quest') return;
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
  if (mode === activeMode && (mode === 'battle' || mode === 'quest' || gameState)) return;

  if (activeMode === 'battle' && mode !== 'battle') {
    teardownBattle({ returnToLobby: false });
  }
  if (activeMode === 'quest' && mode !== 'quest' && questRun && !questRun.finished) {
    questRun.boardState = gameState;
    profileStore.setActiveQuestRun(questRun);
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

  if (mode === 'quest') {
    questPhase = 'camp';
    gameState = null;
    renderProfileUI();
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
    showToast('Daily result copied to clipboard.');
  } catch {
    showToast('Share copied. Ready to paste.');
  }
}

// ============================================================================
// Theme, Sound, Inputs & PWA Lifecycle
// ============================================================================

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem(STORAGE_KEYS.theme, theme);
  el.metaThemeColor.setAttribute('content', theme === 'dark' ? '#141311' : '#F2EDE2');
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
  el.modeQuestBtn.addEventListener('click', () => switchMode('quest'));
  el.modeBattleBtn.addEventListener('click', () => switchMode('battle'));

  // Quest Camp & Active Boss Controls
  if (el.campTabPlay) {
    el.campTabPlay.addEventListener('click', () => {
      questCampTab = 'play';
      renderProfileUI();
    });
  }
  if (el.campTabShrine) {
    el.campTabShrine.addEventListener('click', () => {
      questCampTab = 'shrine';
      renderProfileUI();
    });
  }
  el.btnQuestStart.addEventListener('click', () => startOrResumeQuestRun({ forceNew: false }));
  el.btnQuestNewRun.addEventListener('click', () => startOrResumeQuestRun({ forceNew: true }));
  el.btnQuestCamp.addEventListener('click', () => returnToQuestCamp());

  // Hero Vault, Gifts & Global Hall of Fame Modal
  const switchVaultTab = (nextTab) => {
    vaultTab = nextTab;
    renderVaultUI();
    if (nextTab === 'hall') {
      loadHallOfFame();
    }
  };
  const openProfileModal = (targetTab = null) => {
    if (targetTab) vaultTab = targetTab;
    renderProfileUI();
    if (vaultTab === 'hall') loadHallOfFame();
    el.profileModal.classList.remove('is-hidden');
  };
  const closeProfileModal = () => el.profileModal.classList.add('is-hidden');

  el.btnProfile.addEventListener('click', () => openProfileModal('hero'));
  if (el.btnVault) {
    el.btnVault.addEventListener('click', () => openProfileModal('gifts'));
  }
  el.btnCloseProfile.addEventListener('click', closeProfileModal);
  el.profileModal.addEventListener('click', (e) => {
    if (e.target === el.profileModal) closeProfileModal();
  });
  if (el.vaultTabHero) el.vaultTabHero.addEventListener('click', () => switchVaultTab('hero'));
  if (el.vaultTabGifts) el.vaultTabGifts.addEventListener('click', () => switchVaultTab('gifts'));
  if (el.vaultTabHall) el.vaultTabHall.addEventListener('click', () => switchVaultTab('hall'));
  if (el.btnHallClaim) el.btnHallClaim.addEventListener('click', () => claimHallOfFame());

  el.profileNicknameInput.addEventListener('input', () => {
    const nick = el.profileNicknameInput.value.trim().slice(0, 16);
    profileStore.setNickname(nick || 'Player');
    if (el.battleNickname) el.battleNickname.value = nick;
  });

  el.btnCopySyncCode.addEventListener('click', async () => {
    const code = profileStore.profile.syncCode;
    if (!code) {
      showToast('Sync Code will appear once connected to cloud.');
      return;
    }
    try {
      await navigator.clipboard.writeText(code);
      showToast(`Sync Code copied (${code})`);
    } catch {
      showToast(`Your Sync Code: ${code}`);
    }
  });

  const handleLinkSync = async () => {
    const raw = el.linkSyncInput.value.trim().toUpperCase();
    if (raw.length < 8) {
      showToast('Enter an 8-character Sync Code (e.g. A7K2-9M4P)');
      return;
    }
    el.btnLinkSync.disabled = true;
    try {
      await profileStore.linkSyncCode(raw);
      el.linkSyncInput.value = '';
      if (profileStore.profile.stats.classicBest > classicBest) {
        classicBest = profileStore.profile.stats.classicBest;
        localStorage.setItem(STORAGE_KEYS.classicBest, String(classicBest));
      }
      renderProfileUI();
      if (activeMode === 'quest' && questPhase === 'playing') {
        returnToQuestCamp();
      } else {
        updateHUD();
      }
      showToast(`Profile loaded. Welcome back, ${profileStore.profile.nickname}.`);
    } catch (err) {
      showToast(err?.message || 'Sync Code not found');
    } finally {
      el.btnLinkSync.disabled = false;
    }
  };

  el.btnLinkSync.addEventListener('click', handleLinkSync);
  el.linkSyncInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleLinkSync();
    }
  });

  // Battle Lobby controls
  el.battleNickname.addEventListener('input', () => {
    const nick = el.battleNickname.value.trim().slice(0, 16);
    profileStore.setNickname(nick || 'Player');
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
  if (el.puDouble) el.puDouble.addEventListener('click', () => toggleTargetingPowerUp('double'));
  if (el.puSmelt) el.puSmelt.addEventListener('click', () => handleSmeltAction());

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
    if (overlayState === 'quest_relic_draft') {
      pickQuestRelic(null);
      return;
    }
    if (overlayState === 'quest_gameover') {
      hideOverlay();
      showToast('Pick Undo, Swap, or Hammer below to rescue your run!');
      return;
    }
    if (overlayState === 'quest_run_summary') {
      questCampTab = 'shrine';
      returnToQuestCamp();
      return;
    }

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
    if (overlayState === 'quest_relic_draft') {
      returnToQuestCamp();
      return;
    }
    if (overlayState === 'quest_gameover') {
      finalizeQuestRun();
      return;
    }
    if (overlayState === 'quest_run_summary') {
      startOrResumeQuestRun({ forceNew: true });
      return;
    }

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
    } else if (overlayState === 'quest_relic_draft') {
      returnToQuestCamp();
    }
  });

  // Keyboard Controls (ignore while typing in nickname / room code / sync code inputs!)
  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    if (!el.profileModal.classList.contains('is-hidden')) {
      if (e.key === 'Escape') closeProfileModal();
      return;
    }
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
    } else if (key === 'v') {
      e.preventDefault();
      toggleTargetingPowerUp('double');
    } else if (key === 'b') {
      e.preventDefault();
      handleSmeltAction();
    } else if (key === 'r' && activeMode !== 'battle' && activeMode !== 'quest') {
      e.preventDefault();
      startFreshGame(activeMode);
    }
  });

  // Touch & Pointer Swipe Controls on Board
  let pointerStart = null;
  const SWIPE_MOVE_THRESHOLD = 24;
  const SWIPE_UP_THRESHOLD = 18;

  el.board.addEventListener('pointerdown', (e) => {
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

  // Genuine user-activation events ONLY for iOS Safari & Chrome WebAudio unlock
  const unlockAudio = () => sound.unlock();
  window.addEventListener('touchstart', unlockAudio, { passive: true, capture: true });
  window.addEventListener('touchend', unlockAudio, { passive: true, capture: true });
  window.addEventListener('click', unlockAudio, { passive: true, capture: true });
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
    if (online) {
      profileStore.syncToCloud();
    }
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
  showToast('New version ready. Tap to update.', {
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

  profileStore.subscribe(() => renderProfileUI());
  renderProfileUI();
  profileStore.bootstrapCloud();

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
  } else if (modeParam === 'quest') {
    switchMode('quest');
  } else if (modeParam === 'battle') {
    switchMode('battle');
  } else {
    switchMode('classic');
  }
}

init();
