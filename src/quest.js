/**
 * 2048 Quest — Simple, Punchy Roguelike RPG Engine.
 * - Every merge deals damage directly to the current Floor Boss.
 * - Multi-merges, chains, and corner merges trigger critical multipliers & boss stuns.
 * - Defeating a boss opens a 1-of-3 Relic Draft (Balatro-style synergies, max 4 slots).
 * - Permanent meta-progression: Hero XP/Levels + 4 Shrine Upgrades funded by Shards (✦).
 */

import {
  applyBattleAttack,
  createGameState,
  getMaxTile,
  hasAvailableMoves,
  isFrozenTile,
  isStoneTile
} from './engine.js';

export const MAX_RELIC_SLOTS = 4;

export const SHRINE_UPGRADES = [
  {
    key: 'power',
    icon: '⚔️',
    name: 'Attack Power',
    desc: '+10% merge damage per level',
    maxLevel: 5,
    baseCost: 35,
    costStep: 35
  },
  {
    key: 'fortune',
    icon: '🍀',
    name: 'Lucky Spawns',
    desc: '+6% chance for 4-tiles to spawn',
    maxLevel: 5,
    baseCost: 40,
    costStep: 40
  },
  {
    key: 'kit',
    icon: '🎒',
    name: 'Starting Kit',
    desc: 'Bonus Undo, Swap & Hammer each run',
    maxLevel: 5,
    baseCost: 45,
    costStep: 45
  },
  {
    key: 'ward',
    icon: '🛡️',
    name: 'Ward Shield',
    desc: '+1 extra move before Boss hazards',
    maxLevel: 5,
    baseCost: 35,
    costStep: 35
  }
];

export function getUpgradeCost(key, currentLevel) {
  const def = SHRINE_UPGRADES.find((u) => u.key === key);
  if (!def) return 9999;
  return def.baseCost + currentLevel * def.costStep;
}

/**
 * Simple progressive XP curve: Lv 1 -> 2 takes 100 XP, scaling gently.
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
    icon: '⚡',
    name: 'Chain Spark',
    desc: 'Multi-merges deal +50% damage (+90% at Lv 2).'
  },
  {
    id: 'corner_king',
    icon: '🧲',
    name: 'Corner King',
    desc: 'Merges in any corner deal 2× Critical Damage (2.5× at Lv 2).'
  },
  {
    id: 'lucky_four',
    icon: '🍀',
    name: 'Lucky Four',
    desc: '+25% chance new tiles spawn as 4 (+40% at Lv 2).'
  },
  {
    id: 'frostmelt',
    icon: '🔥',
    name: 'Frostmelt',
    desc: 'Merging 32+ melts all Frozen tiles (16+ at Lv 2).'
  },
  {
    id: 'quarry_breaker',
    icon: '⛏️',
    name: 'Quarry Breaker',
    desc: 'Merging 32+ shatters 1 Stone blocker (16+ at Lv 2).'
  },
  {
    id: 'forge_anvil',
    icon: '🔨',
    name: 'Forge Anvil',
    desc: 'Gain +1 Hammer after every Boss (+1 Swap too at Lv 2).'
  },
  {
    id: 'aegis_ward',
    icon: '🛡️',
    name: 'Aegis Ward',
    desc: 'Auto-block every 2nd Boss hazard (every hazard at Lv 2: 2 of 3).'
  },
  {
    id: 'shard_magnet',
    icon: '💎',
    name: 'Shard Magnet',
    desc: 'Earn +40% Shards (✦) from every Boss (+80% at Lv 2).'
  },
  {
    id: 'time_loop',
    icon: '⏳',
    name: 'Time Loop',
    desc: '+1 Undo after every Boss & +15% Chain damage (+30% at Lv 2).'
  },
  {
    id: 'phoenix_tile',
    icon: '✨',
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
    avatar: '🟢',
    hp: 150,
    ability: null,
    cooldown: 0,
    shards: 25,
    xp: 40
  },
  {
    floor: 2,
    name: 'Frost Imp',
    avatar: '❄️',
    hp: 360,
    ability: 'freeze',
    cooldown: 6,
    shards: 45,
    xp: 65
  },
  {
    floor: 3,
    name: 'Stone Golem',
    avatar: '🪨',
    hp: 780,
    ability: 'stone',
    cooldown: 6,
    shards: 75,
    xp: 95
  },
  {
    floor: 4,
    name: 'Iron Sentinel',
    avatar: '⚔️',
    hp: 1550,
    ability: 'alternate',
    cooldown: 5,
    shards: 120,
    xp: 140
  },
  {
    floor: 5,
    name: '2048 Dragon',
    avatar: '🐉',
    hp: 3000,
    ability: 'alternate',
    cooldown: 4,
    shards: 250,
    xp: 240
  }
];

export function buildBossForFloor(floor, wardLevel = 0) {
  const safeFloor = Math.max(1, Math.floor(floor));
  if (safeFloor <= CORE_BOSSES.length) {
    const base = CORE_BOSSES[safeFloor - 1];
    const cd = base.cooldown > 0 ? base.cooldown + wardLevel : 0;
    return {
      floor: safeFloor,
      name: base.name,
      avatar: base.avatar,
      maxHp: base.hp,
      hp: base.hp,
      ability: base.ability,
      cooldown: cd,
      movesUntilCast: cd,
      castCount: 0,
      shards: base.shards,
      xp: base.xp
    };
  }

  // Endless Ascension scaling beyond Floor 5
  const extra = safeFloor - CORE_BOSSES.length;
  const hp = Math.round(3000 * Math.pow(1.55, extra));
  const cd = Math.max(3, 4 - Math.floor(extra / 3)) + wardLevel;
  const ascendedNames = ['Void Titan', 'Prism Wyrm', 'Obsidian King', 'Astral Colossus'];
  const ascendedAvatars = ['👾', '👑', '🌋', '⭐'];
  return {
    floor: safeFloor,
    name: ascendedNames[(extra - 1) % ascendedNames.length],
    avatar: ascendedAvatars[(extra - 1) % ascendedAvatars.length],
    maxHp: hp,
    hp,
    ability: 'alternate',
    cooldown: cd,
    movesUntilCast: cd,
    castCount: 0,
    shards: 250 + extra * 75,
    xp: 240 + extra * 60
  };
}

export function getRelicLevel(run, relicId) {
  const found = (run.relics || []).find((r) => r.id === relicId);
  return found ? found.level : 0;
}

export function computeFourChance(upgrades, relics = []) {
  let chance = 0.1 + (upgrades?.fortune || 0) * 0.06;
  const lucky = relics.find((r) => r.id === 'lucky_four');
  if (lucky) {
    chance += lucky.level >= 2 ? 0.4 : 0.25;
  }
  return Math.min(0.75, chance);
}

/**
 * Starts a brand-new Quest Roguelike run with permanent Shrine Upgrades applied.
 */
export function createQuestRun(upgrades = {}, seed) {
  const fourChance = computeFourChance(upgrades, []);
  const boardState = createGameState({ mode: 'quest', seed, fourChance });

  // Apply Starting Kit Shrine Upgrade (Lv 1..5)
  const kit = upgrades?.kit || 0;
  if (kit >= 1) boardState.charges.undo += 1;
  if (kit >= 2) boardState.charges.hammer += 1;
  if (kit >= 3) boardState.charges.swap += 1;
  if (kit >= 4) boardState.charges.hammer += 1;
  if (kit >= 5) boardState.charges.undo += 1;

  const boss = buildBossForFloor(1, upgrades?.ward || 0);

  return {
    version: 1,
    floor: 1,
    boss,
    boardState,
    relics: [], // Array<{ id, level }>
    pendingDraft: null, // Array<relicId> when choosing a relic between floors
    crownCleared: false,
    phoenixUsesLeft: 0,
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
 * Combo multipliers, Chain streaks, and active Relics.
 */
export function computeQuestDamage(run, slideResult, streak = 1, upgrades = {}) {
  if (!slideResult || !slideResult.moved || slideResult.merges.length === 0) {
    return { damage: 0, isCrit: false, isStun: false, notes: [] };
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

  // Shrine Power Upgrade (+10% per level)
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
    notes.push('⚡ SPARK');
  }

  // Relic: Corner King (2x crit on corner merge!)
  const cornerLv = getRelicLevel(run, 'corner_king');
  if (cornerLv > 0 && slideResult.merges.some((m) => isCornerCell(m.row, m.col))) {
    mult *= cornerLv >= 2 ? 2.5 : 2.0;
    isCrit = true;
    notes.push('🧲 CORNER CRIT!');
  }

  if (mergeCount >= 3 || slideResult.highestMerged >= 128) {
    isCrit = true;
  }

  const damage = Math.max(1, Math.round(baseSum * mult));
  const isStun = mergeCount >= 2 || slideResult.highestMerged >= 64;

  return { damage, isCrit, isStun, notes };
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

  // Shuffle copy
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
 * Resolves a Quest turn AFTER slideBoard() has executed on run.boardState:
 * - Applies Frostmelt / Quarry Breaker relic cleanses
 * - Deals damage to Boss & checks stun / defeat / relic draft
 * - Ticks Boss hazard countdown & casts Freeze/Stone (respecting Aegis Ward)
 * - Checks Phoenix Tile clutch revival if board locked out
 */
export function resolveQuestTurn(run, slideResult, streak = 1, upgrades = {}) {
  const events = {
    damage: 0,
    isCrit: false,
    isStun: false,
    notes: [],
    cleansedIce: 0,
    cleansedStone: 0,
    bossDefeated: false,
    crownVictory: false,
    shardsReward: 0,
    xpReward: 0,
    bossHazard: null, // null | { blocked: true } | { type: 'freeze'|'stone', tile }
    phoenixSaved: false,
    runEnded: false
  };

  if (!slideResult.moved) return events;

  // 1. Offensive cleansing relics (Frostmelt & Quarry Breaker)
  const frostLv = getRelicLevel(run, 'frostmelt');
  if (frostLv > 0 && slideResult.highestMerged >= (frostLv >= 2 ? 16 : 32)) {
    for (const t of run.boardState.tiles) {
      if (isFrozenTile(t)) {
        delete t.frozenTurns;
        events.cleansedIce += 1;
      }
    }
  }

  const quarryLv = getRelicLevel(run, 'quarry_breaker');
  if (quarryLv > 0 && slideResult.highestMerged >= (quarryLv >= 2 ? 16 : 32)) {
    const stoneIdx = run.boardState.tiles.findIndex((t) => isStoneTile(t));
    if (stoneIdx !== -1) {
      run.boardState.tiles.splice(stoneIdx, 1);
      events.cleansedStone += 1;
    }
  }

  // 2. Compute & deal Boss damage
  const dmgInfo = computeQuestDamage(run, slideResult, streak, upgrades);
  events.damage = dmgInfo.damage;
  events.isCrit = dmgInfo.isCrit;
  events.isStun = dmgInfo.isStun;
  events.notes = dmgInfo.notes;

  if (dmgInfo.damage > 0) {
    run.boss.hp = Math.max(0, run.boss.hp - dmgInfo.damage);
    run.totalDamage += dmgInfo.damage;
  }

  // 3. Boss Defeated!
  if (run.boss.hp <= 0) {
    events.bossDefeated = true;
    run.bossesDefeated += 1;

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
    if (anvilLv >= 2) run.boardState.charges.swap += 1;

    const loopLv = getRelicLevel(run, 'time_loop');
    if (loopLv >= 1) run.boardState.charges.undo += 1;

    if (run.floor === 5 && !run.crownCleared) {
      run.crownCleared = true;
      events.crownVictory = true;
    }

    run.pendingDraft = rollRelicDraft(run);
    // Keep board safe when advancing
    run.boardState.gameOver = !hasAvailableMoves(run.boardState.tiles);
    return events;
  }

  // 4. Boss Intent Countdown / Stun / Hazard Cast
  if (run.boss.ability && run.boss.cooldown > 0) {
    if (dmgInfo.isStun) {
      run.boss.movesUntilCast = Math.min(run.boss.cooldown + 2, run.boss.movesUntilCast + 2);
      events.notes.push('💫 STUN +2');
    } else {
      run.boss.movesUntilCast -= 1;
      if (run.boss.movesUntilCast <= 0) {
        run.boss.movesUntilCast = run.boss.cooldown;
        run.boss.castCount += 1;

        // Aegis Ward auto-block check
        const aegisLv = getRelicLevel(run, 'aegis_ward');
        let blocked = false;
        if (aegisLv > 0) {
          run.aegisCounter += 1;
          blocked = aegisLv >= 2 ? run.aegisCounter % 3 !== 0 : run.aegisCounter % 2 === 0;
        }

        if (blocked) {
          events.bossHazard = { blocked: true };
        } else {
          const hazardType =
            run.boss.ability === 'alternate'
              ? run.boss.castCount % 2 === 1
                ? 'freeze'
                : 'stone'
              : run.boss.ability;
          const applied = applyBattleAttack(run.boardState, hazardType);
          if (applied.ok) {
            events.bossHazard = { blocked: false, type: applied.type, tile: applied.tile };
          }
        }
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
  run.floor += 1;
  run.boss = buildBossForFloor(run.floor, upgrades?.ward || 0);
  run.boardState.fourChance = computeFourChance(upgrades, run.relics);

  // Cleanly thaw any leftover ice when stepping onto a fresh floor
  for (const t of run.boardState.tiles) {
    delete t.frozenTurns;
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
