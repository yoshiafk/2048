/**
 * 2048 Quest: Tactical Roguelike RPG Engine.
 * - Every merge attacks the Floor Boss; Weakpoint Runes grant 2x Critical hits.
 * - Bosses telegraph danger cells 1 turn early (dodgeable or interruptible via Stun).
 * - At 50% HP, Bosses shift into Phase 2 (Armor Shield, Flash Freeze, Swipe Lock, Dragonfire Scorch).
 * - Endgame Shard Sink: Overforge Shrine Lv.6-10, Pre-Run Forge Offerings, and Ascension Tiers (T0-T5).
 */

import {
  applyBattleAttack,
  createGameState,
  getLegalDirections,
  getMaxTile,
  GRID_SIZE,
  hasAvailableMoves,
  isFrozenTile,
  isImmovableTile,
  isScorchedTile,
  isStoneTile
} from './engine.js';

export const MAX_RELIC_SLOTS = 4;
export const BASE_SHRINE_MAX = 5;
export const OVERFORGE_SHRINE_MAX = 10;

const OVERFORGE_COSTS = [250, 420, 650, 950, 1350];

export const SHRINE_UPGRADES = [
  {
    key: 'power',
    name: 'Attack Power',
    desc: '+10% merge damage per level',
    overforgeDesc: 'Overforge: +10% more merge damage (up to +100%)',
    baseMax: BASE_SHRINE_MAX,
    maxLevel: OVERFORGE_SHRINE_MAX,
    baseCost: 35,
    costStep: 35
  },
  {
    key: 'fortune',
    name: 'Lucky Spawns',
    desc: '+6% chance for 4-tiles to spawn',
    overforgeDesc: 'Overforge: +4% extra 4-tile chance per rank',
    baseMax: BASE_SHRINE_MAX,
    maxLevel: OVERFORGE_SHRINE_MAX,
    baseCost: 40,
    costStep: 40
  },
  {
    key: 'kit',
    name: 'Starting Kit',
    desc: 'Bonus Undo, Swap & Hammer each run',
    overforgeDesc: 'Overforge: Bonus Double (x2) & Smelt each run',
    baseMax: BASE_SHRINE_MAX,
    maxLevel: OVERFORGE_SHRINE_MAX,
    baseCost: 45,
    costStep: 45
  },
  {
    key: 'ward',
    name: 'Ward Shield',
    desc: '+1 extra move before Boss hazards',
    overforgeDesc: 'Overforge: +15% Weakpoint Crit damage per rank',
    baseMax: BASE_SHRINE_MAX,
    maxLevel: OVERFORGE_SHRINE_MAX,
    baseCost: 35,
    costStep: 35
  }
];

export const FORGE_OFFERINGS = [
  {
    id: 'head_start',
    name: 'Head Start',
    cost: 150,
    shortDesc: '64 tile + 1 Relic',
    desc: 'Begin the run with a forged 64 tile and 1 random Relic.'
  },
  {
    id: 'full_arsenal',
    name: 'Full Arsenal',
    cost: 120,
    shortDesc: '+1 all 5 Power-Ups',
    desc: 'Gain +1 charge to Undo, Swap, Hammer, Double, and Smelt.'
  },
  {
    id: 'boss_bounty',
    name: 'Boss Bounty',
    cost: 200,
    shortDesc: '2x Shards & XP',
    desc: 'Bosses gain +35% HP, but drop 2x Shards and 2x XP.'
  }
];

export const ASCENSION_TIERS = [
  { tier: 0, label: 'T0', name: 'Standard', hpMult: 1.0, cdPenalty: 0, shardMult: 1.0, xpMult: 1.0 },
  { tier: 1, label: 'T1', name: 'Tempered', hpMult: 1.25, cdPenalty: 0, shardMult: 1.3, xpMult: 1.25 },
  { tier: 2, label: 'T2', name: 'Hardened', hpMult: 1.55, cdPenalty: 1, shardMult: 1.65, xpMult: 1.5 },
  { tier: 3, label: 'T3', name: 'Crucible', hpMult: 1.9, cdPenalty: 1, shardMult: 2.0, xpMult: 1.8 },
  { tier: 4, label: 'T4', name: 'Obsidian', hpMult: 2.3, cdPenalty: 2, shardMult: 2.5, xpMult: 2.2 },
  { tier: 5, label: 'T5', name: 'Apex', hpMult: 2.8, cdPenalty: 2, shardMult: 3.0, xpMult: 2.75 }
];

export function getAscensionDef(tier = 0) {
  const idx = Math.max(0, Math.min(ASCENSION_TIERS.length - 1, Math.floor(Number(tier) || 0)));
  return ASCENSION_TIERS[idx];
}

export function getMaxUnlockedAscension(stats = {}) {
  if ((stats?.bestFloor || 0) < 5) return 0;
  const bestCleared = Math.max(0, Math.floor(Number(stats?.bestAscension) || 0));
  return Math.min(ASCENSION_TIERS.length - 1, Math.max(1, bestCleared + 1));
}

export function getOfferingDef(id) {
  return FORGE_OFFERINGS.find((o) => o.id === id) || null;
}

export function getOfferingsCost(offeringIds = []) {
  const unique = [...new Set(offeringIds || [])];
  return unique.reduce((sum, id) => sum + (getOfferingDef(id)?.cost || 0), 0);
}

export function getUpgradeCost(key, currentLevel) {
  const def = SHRINE_UPGRADES.find((u) => u.key === key);
  if (!def) return 9999;
  if (currentLevel < BASE_SHRINE_MAX) {
    return def.baseCost + currentLevel * def.costStep;
  }
  const overIdx = currentLevel - BASE_SHRINE_MAX;
  return OVERFORGE_COSTS[overIdx] ?? 1800;
}

/**
 * Simple progressive XP curve: Lv 1 -> 2 takes 125 XP, scaling gently.
 */
export function getXpForLevel(level) {
  if (level <= 1) return 0;
  let total = 0;
  for (let l = 1; l < level; l++) {
    total += 80 + l * 45;
  }
  return total;
}

export function getLevelFromXp(xp) {
  let level = 1;
  while (level < 99 && xp >= getXpForLevel(level + 1)) {
    level++;
  }
  return level;
}

export function getXpProgress(xp) {
  const level = getLevelFromXp(xp);
  const start = getXpForLevel(level);
  const next = getXpForLevel(level + 1);
  return {
    level,
    current: xp - start,
    needed: Math.max(1, next - start),
    ratio: Math.min(1, (xp - start) / Math.max(1, next - start))
  };
}

export function getRankTitle(level) {
  if (level >= 35) return 'Legend';
  if (level >= 20) return 'Grandmaster';
  if (level >= 10) return 'Tactician';
  if (level >= 5) return 'Forger';
  return 'Novice';
}

export const RELIC_CATALOG = [
  {
    id: 'chain_spark',
    name: 'Chain Spark',
    desc: 'Multi-merges deal +50% damage (+90% at Lv 2).'
  },
  {
    id: 'corner_king',
    name: 'Corner King',
    desc: 'Merges in any corner deal 2x Critical Damage (2.5x at Lv 2).'
  },
  {
    id: 'lucky_four',
    name: 'Lucky Four',
    desc: '+25% chance new tiles spawn as 4 (+40% at Lv 2).'
  },
  {
    id: 'frostmelt',
    name: 'Frostmelt',
    desc: 'Merging 32+ melts all Frozen tiles and quenches Scorch (16+ at Lv 2).'
  },
  {
    id: 'quarry_breaker',
    name: 'Quarry Breaker',
    desc: 'Merging 32+ shatters 1 Stone blocker and cracks 1 Boss Armor (16+ at Lv 2).'
  },
  {
    id: 'forge_anvil',
    name: 'Forge Anvil',
    desc: 'Gain +1 Hammer after every Boss (+1 Double too at Lv 2).'
  },
  {
    id: 'aegis_ward',
    name: 'Aegis Ward',
    desc: 'Auto-block every 2nd Boss hazard (2 of 3 at Lv 2).'
  },
  {
    id: 'shard_magnet',
    name: 'Shard Magnet',
    desc: 'Earn +40% Shards from every Boss (+80% at Lv 2).'
  },
  {
    id: 'time_loop',
    name: 'Time Loop',
    desc: '+1 Undo after every Boss & +15% Chain damage (+30% at Lv 2).'
  },
  {
    id: 'phoenix_tile',
    name: 'Phoenix Tile',
    desc: 'Once per run (twice at Lv 2), rescue a locked board by smashing 3 lowest tiles.'
  }
];

export function getRelicDef(id) {
  return RELIC_CATALOG.find((r) => r.id === id) || null;
}

const CORE_BOSSES = [
  {
    floor: 1,
    name: 'Tile Slime',
    archetype: 'slime',
    hp: 150,
    ability: 'slime',
    phase2Name: 'SPLIT ENRAGE',
    phase2Armor: 0,
    phase2Multi: 2,
    phase2LockDir: false,
    cooldown: 5,
    shards: 25,
    xp: 40
  },
  {
    floor: 2,
    name: 'Frost Imp',
    archetype: 'frost',
    hp: 360,
    ability: 'freeze',
    phase2Name: 'FLASH FREEZE',
    phase2Armor: 0,
    phase2Multi: 2,
    phase2LockDir: false,
    cooldown: 6,
    shards: 45,
    xp: 65
  },
  {
    floor: 3,
    name: 'Stone Golem',
    archetype: 'golem',
    hp: 780,
    ability: 'stone',
    phase2Name: 'IRON BULWARK',
    phase2Armor: 2,
    phase2Multi: 1,
    phase2LockDir: false,
    cooldown: 6,
    shards: 75,
    xp: 95
  },
  {
    floor: 4,
    name: 'Iron Sentinel',
    archetype: 'sentinel',
    hp: 1550,
    ability: 'alternate',
    phase2Name: 'TACTICAL LOCK',
    phase2Armor: 1,
    phase2Multi: 1,
    phase2LockDir: true,
    cooldown: 5,
    shards: 120,
    xp: 140
  },
  {
    floor: 5,
    name: '2048 Dragon',
    archetype: 'dragon',
    hp: 3000,
    ability: 'scorch',
    phase2Name: 'DRAGONFIRE',
    phase2Armor: 2,
    phase2Multi: 2,
    phase2LockDir: false,
    cooldown: 4,
    shards: 250,
    xp: 240
  }
];

const ASCENDED_BOSSES = [
  {
    name: 'Void Titan',
    archetype: 'ascended',
    ability: 'scramble',
    phase2Name: 'VOID RIFT',
    phase2Armor: 2,
    phase2Multi: 2,
    phase2LockDir: false
  },
  {
    name: 'Prism Wyrm',
    archetype: 'dragon',
    ability: 'prism',
    phase2Name: 'PRISM FLARE',
    phase2Armor: 1,
    phase2Multi: 2,
    phase2LockDir: false
  },
  {
    name: 'Obsidian King',
    archetype: 'sentinel',
    ability: 'stone',
    phase2Name: 'ROYAL LOCK',
    phase2Armor: 3,
    phase2Multi: 1,
    phase2LockDir: true
  },
  {
    name: 'Astral Colossus',
    archetype: 'golem',
    ability: 'astral',
    phase2Name: 'STARFALL',
    phase2Armor: 2,
    phase2Multi: 2,
    phase2LockDir: false
  }
];

export function buildBossForFloor(floor, wardLevel = 0, opts = {}) {
  const safeFloor = Math.max(1, Math.floor(floor));
  const wardDelay = Math.min(BASE_SHRINE_MAX, Math.max(0, Math.floor(Number(wardLevel) || 0)));
  const asc = getAscensionDef(opts?.ascensionTier || 0);
  const bountyActive = Boolean(opts?.bountyActive);
  const hpMult = asc.hpMult * (bountyActive ? 1.35 : 1.0);
  const shardMult = asc.shardMult * (bountyActive ? 2.0 : 1.0);
  const xpMult = asc.xpMult * (bountyActive ? 2.0 : 1.0);

  if (safeFloor <= CORE_BOSSES.length) {
    const base = CORE_BOSSES[safeFloor - 1];
    const scaledHp = Math.round(base.hp * hpMult);
    const cd = base.cooldown > 0 ? Math.max(3, base.cooldown - asc.cdPenalty) + wardDelay : 0;
    return {
      floor: safeFloor,
      name: base.name,
      archetype: base.archetype,
      maxHp: scaledHp,
      hp: scaledHp,
      phase: 1,
      phase2Name: base.phase2Name,
      phase2Armor: base.phase2Armor,
      phase2Multi: base.phase2Multi,
      phase2LockDir: base.phase2LockDir,
      armor: 0,
      maxArmor: base.phase2Armor,
      ability: base.ability,
      cooldown: cd,
      movesUntilCast: cd,
      castCount: 0,
      shards: Math.round(base.shards * shardMult),
      xp: Math.round(base.xp * xpMult)
    };
  }

  // Endless Ascension scaling beyond Floor 5
  const extra = safeFloor - CORE_BOSSES.length;
  const baseHp = Math.round(3000 * Math.pow(1.55, extra));
  const scaledHp = Math.round(baseHp * hpMult);
  const baseCd = Math.max(3, 4 - Math.floor(extra / 3) - asc.cdPenalty);
  const cd = baseCd + wardDelay;
  const spec = ASCENDED_BOSSES[(extra - 1) % ASCENDED_BOSSES.length];
  return {
    floor: safeFloor,
    name: spec.name,
    archetype: spec.archetype,
    maxHp: scaledHp,
    hp: scaledHp,
    phase: 1,
    phase2Name: spec.phase2Name,
    phase2Armor: spec.phase2Armor,
    phase2Multi: spec.phase2Multi,
    phase2LockDir: spec.phase2LockDir,
    armor: 0,
    maxArmor: spec.phase2Armor,
    ability: spec.ability,
    cooldown: cd,
    movesUntilCast: cd,
    castCount: 0,
    shards: Math.round((250 + extra * 75) * shardMult),
    xp: Math.round((240 + extra * 60) * xpMult)
  };
}

export function getRelicLevel(run, relicId) {
  const found = (run.relics || []).find((r) => r.id === relicId);
  return found ? found.level : 0;
}

export function computeFourChance(upgrades, relics = []) {
  const fortuneLv = Math.max(0, Math.floor(Number(upgrades?.fortune) || 0));
  const basePart = Math.min(BASE_SHRINE_MAX, fortuneLv) * 0.06;
  const overPart = Math.max(0, fortuneLv - BASE_SHRINE_MAX) * 0.04;
  let chance = 0.1 + basePart + overPart;
  const lucky = relics.find((r) => r.id === 'lucky_four');
  if (lucky) {
    chance += lucky.level >= 2 ? 0.4 : 0.25;
  }
  return Math.min(0.8, chance);
}

/**
 * Picks a fresh Weakpoint cell on the 4x4 board (prefers interior cells, avoids repeating).
 */
export function pickWeakpointCell(boardState, prevCell = null) {
  const interior = [
    { row: 1, col: 1 },
    { row: 1, col: 2 },
    { row: 2, col: 1 },
    { row: 2, col: 2 }
  ];
  const outer = [
    { row: 0, col: 1 },
    { row: 0, col: 2 },
    { row: 1, col: 0 },
    { row: 1, col: 3 },
    { row: 2, col: 0 },
    { row: 2, col: 3 },
    { row: 3, col: 1 },
    { row: 3, col: 2 }
  ];
  const stones = new Set(
    (boardState?.tiles || []).filter((t) => isStoneTile(t)).map((t) => `${t.row},${t.col}`)
  );
  const filterPool = (list) =>
    list.filter(
      (c) =>
        !stones.has(`${c.row},${c.col}`) &&
        (!prevCell || c.row !== prevCell.row || c.col !== prevCell.col)
    );

  const pool = filterPool(interior);
  const candidates = pool.length > 0 ? pool : filterPool(outer);
  if (candidates.length === 0) return { row: 2, col: 2 };
  return candidates[Math.floor(Math.random() * candidates.length)];
}

/**
 * Resolves which attack type(s) a boss intends to cast next.
 */
function resolveNextAttackTypes(boss) {
  const nextCast = (boss.castCount || 0) + 1;
  const isP2 = boss.phase >= 2;
  switch (boss.ability) {
    case 'slime':
      return isP2 ? ['slime', 'slime'] : ['slime'];
    case 'freeze':
      return isP2 ? ['freeze', 'freeze'] : ['freeze'];
    case 'stone':
      return ['stone'];
    case 'alternate':
      return [nextCast % 2 === 1 ? 'freeze' : 'stone'];
    case 'scorch':
      return isP2 ? ['scorch', 'stone'] : ['scorch'];
    case 'scramble':
      return isP2 ? ['scramble', 'scorch'] : ['scramble'];
    case 'prism':
      return isP2 ? ['freeze', 'scorch'] : [nextCast % 2 === 1 ? 'freeze' : 'scorch'];
    case 'astral': {
      const cycle = ['scorch', 'scramble', 'stone'];
      const main = cycle[(nextCast - 1) % cycle.length];
      return isP2 ? [main, 'scorch'] : [main];
    }
    default:
      return [];
  }
}

/**
 * Picks concrete telegraphed danger cells 1 move before a Boss casts so players can dodge or stun!
 */
export function planBossTelegraph(run) {
  const boss = run?.boss;
  const boardState = run?.boardState;
  if (!boss || !boardState || !boss.ability) return null;

  const types = resolveNextAttackTypes(boss);
  if (types.length === 0) return null;

  const occupied = new Set(boardState.tiles.map((t) => `${t.row},${t.col}`));
  const emptyCells = [];
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      if (!occupied.has(`${r},${c}`)) emptyCells.push({ row: r, col: c });
    }
  }
  const movableTiles = boardState.tiles.filter((t) => !isImmovableTile(t));

  const targets = [];
  const usedKeys = new Set();

  const pickEmpty = () => {
    const avail = emptyCells.filter((c) => !usedKeys.has(`${c.row},${c.col}`));
    if (avail.length === 0) return null;
    const picked = avail[Math.floor(Math.random() * avail.length)];
    usedKeys.add(`${picked.row},${picked.col}`);
    return picked;
  };

  const pickTileCell = (preferMid = true) => {
    const avail = movableTiles.filter((t) => !usedKeys.has(`${t.row},${t.col}`));
    if (avail.length === 0) return null;
    const mid = preferMid ? avail.filter((t) => t.value >= 4 && t.value <= 256) : avail;
    const pool = mid.length > 0 ? mid : avail;
    const picked = pool[Math.floor(Math.random() * pool.length)];
    usedKeys.add(`${picked.row},${picked.col}`);
    return { row: picked.row, col: picked.col };
  };

  for (const type of types) {
    if (type === 'slime' || type === 'stone') {
      const cell = pickEmpty();
      if (cell) {
        targets.push({ type, row: cell.row, col: cell.col });
      } else if (type === 'stone') {
        const fallback = pickTileCell(true);
        if (fallback) targets.push({ type: 'freeze', row: fallback.row, col: fallback.col });
      }
    } else if (type === 'freeze' || type === 'scorch') {
      const cell = pickTileCell(true);
      if (cell) targets.push({ type, row: cell.row, col: cell.col });
    } else if (type === 'scramble') {
      const c1 = pickTileCell(false);
      const c2 = pickTileCell(false);
      if (c1 && c2) {
        targets.push({ type: 'scramble', row: c1.row, col: c1.col });
        targets.push({ type: 'scramble', row: c2.row, col: c2.col });
      }
    }
  }

  if (targets.length === 0) return null;
  const primaryType = targets[0].type;
  return {
    type: primaryType,
    targets,
    willLockDirection: Boolean(boss.phase >= 2 && boss.phase2LockDir)
  };
}

/**
 * Starts a brand-new Quest Roguelike run with permanent Shrine Upgrades, Offerings, and Ascension Tier.
 */
export function createQuestRun(upgrades = {}, seed, opts = {}) {
  const ascensionTier = getAscensionDef(opts?.ascensionTier || 0).tier;
  const offerings = Array.isArray(opts?.offerings) ? [...new Set(opts.offerings)] : [];
  const bountyActive = offerings.includes('boss_bounty');

  const fourChance = computeFourChance(upgrades, []);
  const boardState = createGameState({ mode: 'quest', seed, fourChance });

  // Apply Starting Kit Shrine Upgrade (Lv 1..5 base + Lv 6..10 Overforge)
  const kit = Math.max(0, Math.floor(Number(upgrades?.kit) || 0));
  if (kit >= 1) boardState.charges.undo += 1;
  if (kit >= 2) boardState.charges.hammer += 1;
  if (kit >= 3) boardState.charges.swap += 1;
  if (kit >= 4) boardState.charges.hammer += 1;
  if (kit >= 5) boardState.charges.undo += 1;
  if (kit >= 6) boardState.charges.double = (boardState.charges.double || 0) + 1;
  if (kit >= 7) boardState.charges.smelt = (boardState.charges.smelt || 0) + 1;
  if (kit >= 8) boardState.charges.swap += 1;
  if (kit >= 9) boardState.charges.double = (boardState.charges.double || 0) + 1;
  if (kit >= 10) boardState.charges.smelt = (boardState.charges.smelt || 0) + 1;

  // Apply Pre-Run Offering: Full Arsenal (+1 all 5 Power-Ups)
  if (offerings.includes('full_arsenal')) {
    boardState.charges.undo += 1;
    boardState.charges.swap += 1;
    boardState.charges.hammer += 1;
    boardState.charges.double = (boardState.charges.double || 0) + 1;
    boardState.charges.smelt = (boardState.charges.smelt || 0) + 1;
  }

  const relics = [];
  let phoenixUsesLeft = 0;

  // Apply Pre-Run Offering: Head Start (forged 64 tile + 1 random Relic)
  if (offerings.includes('head_start')) {
    if (boardState.tiles.length > 0) {
      boardState.tiles[0].value = 64;
    }
    const starterPool = RELIC_CATALOG.filter((r) => r.id !== 'shard_magnet');
    const chosen = starterPool[Math.floor(Math.random() * starterPool.length)];
    if (chosen) {
      relics.push({ id: chosen.id, level: 1 });
      if (chosen.id === 'phoenix_tile') phoenixUsesLeft += 1;
      boardState.fourChance = computeFourChance(upgrades, relics);
    }
  }

  const boss = buildBossForFloor(1, upgrades?.ward || 0, { ascensionTier, bountyActive });

  return {
    version: 2,
    floor: 1,
    ascensionTier,
    offerings,
    boss,
    boardState,
    relics, // Array<{ id, level }>
    weakpoint: { row: 2, col: 2 },
    telegraph: null, // null | { type, targets: [{type, row, col}], willLockDirection }
    lockedDirection: null, // null | 'up' | 'down' | 'left' | 'right'
    pendingDraft: null, // Array<{ id, nextLevel }> when choosing a relic between floors
    crownCleared: false,
    phoenixUsesLeft,
    aegisCounter: 0,
    shardsEarned: 0,
    xpEarned: 0,
    bossesDefeated: 0,
    totalDamage: 0,
    finished: false
  };
}

function isCornerCell(row, col) {
  return (row === 0 || row === 3) && (col === 0 || col === 3);
}

/**
 * Computes Quest RPG damage from a slide result, applying ATK upgrade,
 * Combo multipliers, Chain streaks, Weakpoint Rune Crit, Scorch Counter, Boss Armor, and Relics.
 */
export function computeQuestDamage(run, slideResult, streak = 1, upgrades = {}) {
  if (!slideResult || !slideResult.moved || slideResult.merges.length === 0) {
    return {
      damage: 0,
      isCrit: false,
      isStun: false,
      weakpointHit: false,
      scorchCounter: false,
      armorMitigated: false,
      notes: []
    };
  }

  const baseSum = slideResult.merges.reduce((acc, m) => acc + m.value, 0);
  const mergeCount = slideResult.merges.length;
  const notes = [];
  let isCrit = false;

  // Base multi-merge combo multiplier
  let mult =
    mergeCount >= 4 ? 2.5 :
    mergeCount === 3 ? 2.0 :
    mergeCount === 2 ? 1.5 : 1.0;

  // Shrine Power Upgrade (+10% per level, up to Lv.10 = +100%)
  const powerBonus = 1 + (upgrades?.power || 0) * 0.1;
  mult *= powerBonus;

  // Chain Streak bonus (+15% per streak step above 2, boosted by Time Loop relic)
  if (streak >= 3) {
    const timeLoopLv = getRelicLevel(run, 'time_loop');
    const stepBonus = 0.15 + (timeLoopLv >= 2 ? 0.3 : timeLoopLv === 1 ? 0.15 : 0);
    mult *= 1 + (streak - 2) * stepBonus;
  }

  // Relic: Chain Spark (multi-merge boost)
  const sparkLv = getRelicLevel(run, 'chain_spark');
  if (sparkLv > 0 && mergeCount >= 2) {
    mult *= sparkLv >= 2 ? 1.9 : 1.5;
    notes.push('SPARK');
  }

  // Relic: Corner King (2x crit on corner merge!)
  const cornerLv = getRelicLevel(run, 'corner_king');
  if (cornerLv > 0 && slideResult.merges.some((m) => isCornerCell(m.row, m.col))) {
    mult *= cornerLv >= 2 ? 2.5 : 2.0;
    isCrit = true;
    notes.push('CORNER CRIT!');
  }

  // Board Weakpoint Rune (2x Crit, scaled by Overforge Ward Lv.6-10!)
  let weakpointHit = false;
  if (
    run?.weakpoint &&
    slideResult.merges.some(
      (m) => m.row === run.weakpoint.row && m.col === run.weakpoint.col
    )
  ) {
    const wardOverforge = Math.max(0, (upgrades?.ward || 0) - BASE_SHRINE_MAX);
    const wpMult = 2.0 + wardOverforge * 0.15;
    mult *= wpMult;
    weakpointHit = true;
    isCrit = true;
    notes.push(wardOverforge > 0 ? `WEAKPOINT ${wpMult.toFixed(1)}x!` : 'WEAKPOINT 2x!');
  }

  // Extinguishing a Scorched tile by merging deals +40% Ember Counter damage!
  let scorchCounter = false;
  if ((slideResult.extinguishedScorches || 0) > 0) {
    mult *= 1.4;
    scorchCounter = true;
    isCrit = true;
    notes.push('EMBER COUNTER!');
  }

  if (mergeCount >= 3 || slideResult.highestMerged >= 128) {
    isCrit = true;
  }

  let damage = Math.max(1, Math.round(baseSum * mult));
  let armorMitigated = false;

  // Boss Armor Shield cuts damage by 50% while active!
  if ((run?.boss?.armor || 0) > 0) {
    damage = Math.max(1, Math.round(damage * 0.5));
    armorMitigated = true;
  }

  const isStun = mergeCount >= 2 || slideResult.highestMerged >= 64;

  return {
    damage,
    isCrit,
    isStun,
    weakpointHit,
    scorchCounter,
    armorMitigated,
    notes
  };
}

/**
 * Generates 3 distinct Relic draft choices after defeating a Boss.
 */
export function rollRelicDraft(run) {
  const ownedMap = new Map((run.relics || []).map((r) => [r.id, r.level]));
  const atSlotCap = ownedMap.size >= MAX_RELIC_SLOTS;

  const eligible = RELIC_CATALOG.filter((def) => {
    const lv = ownedMap.get(def.id) || 0;
    if (lv >= 2) return false;
    if (atSlotCap && lv === 0) return false;
    return true;
  });

  const pool = [...eligible];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  return pool.slice(0, 3).map((r) => ({
    id: r.id,
    nextLevel: (ownedMap.get(r.id) || 0) + 1
  }));
}

/**
 * Picks a safe swipe direction to lock for 1 turn (only if >= 2 legal directions exist).
 */
function pickSafeLockDirection(tiles) {
  const legal = getLegalDirections(tiles);
  if (legal.length < 2) return null;
  return legal[Math.floor(Math.random() * legal.length)];
}

/**
 * Resolves a Quest turn AFTER slideBoard() has executed on run.boardState:
 * - Clears any previous 1-turn Swipe Lock
 * - Applies Frostmelt / Quarry Breaker relic cleanses
 * - Deals damage to Boss, checks Weakpoint hit, Boss Armor crack/shatter, 50% HP Phase 2 shift
 * - Ticks Boss hazard countdown -> telegraphs at 1mv -> casts telegraphed strike (dodgeable / interruptible!)
 * - Checks Phoenix Tile clutch revival if board locked out
 */
export function resolveQuestTurn(run, slideResult, streak = 1, upgrades = {}) {
  const events = {
    damage: 0,
    isCrit: false,
    isStun: false,
    weakpointHit: false,
    scorchCounter: false,
    armorCracked: false,
    armorShattered: false,
    armorShatterBonus: 0,
    phase2Triggered: false,
    phase2Name: null,
    interrupted: false,
    lockedDirection: null,
    notes: [],
    cleansedIce: 0,
    cleansedStone: 0,
    cleansedScorch: 0,
    bossDefeated: false,
    crownVictory: false,
    shardsReward: 0,
    xpReward: 0,
    bossHazard: null, // null | { blocked: true } | { dodged: true } | { blocked: false, strikes: [...], type }
    phoenixSaved: false,
    runEnded: false
  };

  if (!slideResult.moved) return events;

  // Previous 1-turn direction lock expires after completing a valid slide
  run.lockedDirection = null;

  // 1. Offensive cleansing relics (Frostmelt & Quarry Breaker)
  const frostLv = getRelicLevel(run, 'frostmelt');
  if (frostLv > 0 && slideResult.highestMerged >= (frostLv >= 2 ? 16 : 32)) {
    for (const t of run.boardState.tiles) {
      if (isFrozenTile(t)) {
        delete t.frozenTurns;
        events.cleansedIce += 1;
      }
      if (isScorchedTile(t)) {
        delete t.scorchedTurns;
        events.cleansedScorch += 1;
      }
    }
  }

  // Frost Imp Phase 2 counterplay: merging 64+ melts all Frozen tiles!
  if (run.boss.archetype === 'frost' && run.boss.phase >= 2 && slideResult.highestMerged >= 64) {
    for (const t of run.boardState.tiles) {
      if (isFrozenTile(t)) {
        delete t.frozenTurns;
        events.cleansedIce += 1;
      }
    }
  }

  let quarryCrackedArmor = false;
  const quarryLv = getRelicLevel(run, 'quarry_breaker');
  if (quarryLv > 0 && slideResult.highestMerged >= (quarryLv >= 2 ? 16 : 32)) {
    const stoneIdx = run.boardState.tiles.findIndex((t) => isStoneTile(t));
    if (stoneIdx !== -1) {
      run.boardState.tiles.splice(stoneIdx, 1);
      events.cleansedStone += 1;
    }
    if ((run.boss.armor || 0) > 0) {
      quarryCrackedArmor = true;
    }
  }

  // 2. Compute & deal Boss damage
  const dmgInfo = computeQuestDamage(run, slideResult, streak, upgrades);
  events.damage = dmgInfo.damage;
  events.isCrit = dmgInfo.isCrit;
  events.isStun = dmgInfo.isStun;
  events.weakpointHit = dmgInfo.weakpointHit;
  events.scorchCounter = dmgInfo.scorchCounter;
  events.notes = [...dmgInfo.notes];

  if (dmgInfo.weakpointHit) {
    run.weakpoint = pickWeakpointCell(run.boardState, run.weakpoint);
  }

  // Boss Armor crack check (Weakpoint hit, 64+ merge, or Quarry Breaker)
  if ((run.boss.armor || 0) > 0 && (dmgInfo.weakpointHit || slideResult.highestMerged >= 64 || quarryCrackedArmor)) {
    run.boss.armor = Math.max(0, run.boss.armor - 1);
    events.armorCracked = true;
    if (run.boss.armor === 0) {
      events.armorShattered = true;
      const shatterBonus = Math.max(120, Math.round(run.boss.maxHp * 0.12));
      events.armorShatterBonus = shatterBonus;
      events.damage += shatterBonus;
      events.isStun = true;
      events.isCrit = true;
      events.notes.push(`SHATTER +${shatterBonus}!`);
    } else {
      events.notes.push('ARMOR CRACK');
    }
  }

  if (events.damage > 0) {
    run.boss.hp = Math.max(0, run.boss.hp - events.damage);
    run.totalDamage += events.damage;
  }

  // 3. Boss Defeated!
  if (run.boss.hp <= 0) {
    events.bossDefeated = true;
    run.bossesDefeated += 1;
    run.telegraph = null;
    run.lockedDirection = null;

    const magnetLv = getRelicLevel(run, 'shard_magnet');
    const shardMult = magnetLv >= 2 ? 1.8 : magnetLv === 1 ? 1.4 : 1.0;
    const shardsReward = Math.round(run.boss.shards * shardMult);
    const xpReward = run.boss.xp;

    run.shardsEarned += shardsReward;
    run.xpEarned += xpReward;
    events.shardsReward = shardsReward;
    events.xpReward = xpReward;

    // Post-boss sustain relics
    const anvilLv = getRelicLevel(run, 'forge_anvil');
    if (anvilLv >= 1) run.boardState.charges.hammer += 1;
    if (anvilLv >= 2) run.boardState.charges.double = (run.boardState.charges.double || 0) + 1;

    const loopLv = getRelicLevel(run, 'time_loop');
    if (loopLv >= 1) run.boardState.charges.undo += 1;

    if (run.floor === 5 && !run.crownCleared) {
      run.crownCleared = true;
      events.crownVictory = true;
    }

    run.pendingDraft = rollRelicDraft(run);
    run.boardState.gameOver = !hasAvailableMoves(run.boardState.tiles);
    return events;
  }

  // 3b. Check 50% HP Phase 2 Shift!
  if (run.boss.phase < 2 && run.boss.hp <= run.boss.maxHp * 0.5) {
    run.boss.phase = 2;
    events.phase2Triggered = true;
    events.phase2Name = run.boss.phase2Name || 'ENRAGED';
    if (run.boss.phase2Armor > 0) {
      run.boss.armor = run.boss.phase2Armor;
    }
    // Re-plan telegraph if boss was about to strike so P2 multi-attack shows accurately
    if (run.telegraph) {
      run.telegraph = planBossTelegraph(run);
    }
  }

  // 4. Boss Intent Countdown / Interrupt / Telegraph / Cast
  if (run.boss.ability && run.boss.cooldown > 0) {
    if (events.isStun) {
      const wasTelegraphing = Boolean(run.telegraph);
      run.boss.movesUntilCast = Math.min(run.boss.cooldown + 2, run.boss.movesUntilCast + 2);
      run.telegraph = null;
      if (wasTelegraphing) {
        events.interrupted = true;
        events.notes.push('INTERRUPTED!');
      } else {
        events.notes.push('STUN +2');
      }
    } else {
      run.boss.movesUntilCast -= 1;
      if (run.boss.movesUntilCast <= 0) {
        run.boss.movesUntilCast = run.boss.cooldown;
        run.boss.castCount += 1;

        const planned = run.telegraph || planBossTelegraph(run);
        run.telegraph = null;

        // Aegis Ward auto-block check
        const aegisLv = getRelicLevel(run, 'aegis_ward');
        let blocked = false;
        if (aegisLv > 0) {
          run.aegisCounter += 1;
          blocked = aegisLv >= 2 ? run.aegisCounter % 3 !== 0 : run.aegisCounter % 2 === 0;
        }

        if (blocked) {
          events.bossHazard = { blocked: true, strikes: [] };
        } else if (planned && planned.targets.length > 0) {
          const strikes = [];
          const scrambleCells = planned.targets.filter((t) => t.type === 'scramble');
          const normalTargets = planned.targets.filter((t) => t.type !== 'scramble');

          if (scrambleCells.length >= 2) {
            const res = applyBattleAttack(run.boardState, 'scramble', {
              cells: scrambleCells.slice(0, 2)
            });
            if (res.ok) strikes.push(res);
          }

          for (const tgt of normalTargets) {
            const res = applyBattleAttack(run.boardState, tgt.type, {
              targetCell: { row: tgt.row, col: tgt.col }
            });
            if (res.ok) strikes.push(res);
          }

          if (strikes.length > 0) {
            events.bossHazard = {
              blocked: false,
              dodged: false,
              type: strikes[0].type,
              tile: strikes[0].tile,
              strikes
            };
          } else {
            // Player actively dodged / filled all telegraphed cells!
            events.bossHazard = { blocked: false, dodged: true, strikes: [] };
            events.notes.push('DODGED!');
          }

          // Phase 2 Swipe Lock (Iron Sentinel / Obsidian King) - strictly safe-checked!
          if (planned.willLockDirection) {
            const lockDir = pickSafeLockDirection(run.boardState.tiles);
            if (lockDir) {
              run.lockedDirection = lockDir;
              events.lockedDirection = lockDir;
            }
          }
        }
      } else if (run.boss.movesUntilCast === 1 && !run.telegraph) {
        // Arm 1-turn Telegraph warning on the board!
        run.telegraph = planBossTelegraph(run);
      }
    }
  }

  // 5. Check board lock + Phoenix Tile automatic clutch rescue!
  run.boardState.gameOver = !hasAvailableMoves(run.boardState.tiles);
  if (run.boardState.gameOver && run.phoenixUsesLeft > 0) {
    const removable = run.boardState.tiles
      .filter((t) => !isStoneTile(t))
      .sort((a, b) => a.value - b.value)
      .slice(0, 3);
    const removeIds = new Set(removable.map((t) => t.id));
    if (removeIds.size > 0 && run.boardState.tiles.length - removeIds.size >= 1) {
      run.boardState.tiles = run.boardState.tiles.filter((t) => !removeIds.has(t.id));
      run.phoenixUsesLeft -= 1;
      run.boardState.gameOver = !hasAvailableMoves(run.boardState.tiles);
      events.phoenixSaved = true;
    }
  }

  return events;
}

/**
 * Applies a chosen Relic from the draft and advances the run to the next Floor Boss.
 */
export function selectRelicAndAdvanceFloor(run, relicId, upgrades = {}) {
  if (relicId) {
    const existing = run.relics.find((r) => r.id === relicId);
    if (existing) {
      existing.level = Math.min(2, existing.level + 1);
      if (relicId === 'phoenix_tile') run.phoenixUsesLeft += 1;
    } else if (run.relics.length < MAX_RELIC_SLOTS) {
      run.relics.push({ id: relicId, level: 1 });
      if (relicId === 'phoenix_tile') run.phoenixUsesLeft += 1;
    }
  }

  run.pendingDraft = null;
  run.telegraph = null;
  run.lockedDirection = null;
  run.floor += 1;
  run.boss = buildBossForFloor(run.floor, upgrades?.ward || 0, {
    ascensionTier: run.ascensionTier || 0,
    bountyActive: Array.isArray(run.offerings) && run.offerings.includes('boss_bounty')
  });
  run.weakpoint = pickWeakpointCell(run.boardState, run.weakpoint);
  run.boardState.fourChance = computeFourChance(upgrades, run.relics);

  // Cleanly thaw any leftover ice & quench leftover scorch when stepping onto a fresh floor
  for (const t of run.boardState.tiles) {
    delete t.frozenTurns;
    delete t.scorchedTurns;
  }
  run.boardState.gameOver = !hasAvailableMoves(run.boardState.tiles);
  return run;
}

/**
 * Computes consolation Shards & XP when a Quest run ends before beating the current boss.
 */
export function computeRunEndBonus(run) {
  const maxTile = getMaxTile(run.boardState.tiles);
  const progressRatio = run.boss.maxHp > 0 ? 1 - run.boss.hp / run.boss.maxHp : 0;
  const bonusShards = Math.max(5, Math.round(progressRatio * run.boss.shards * 0.4));
  const bonusXp = Math.max(15, Math.round(run.boardState.score / 25) + Math.round(maxTile / 8));
  return { bonusShards, bonusXp, maxTile };
}
