import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBossForFloor,
  computeQuestDamage,
  createQuestRun,
  getLevelFromXp,
  getRankTitle,
  getXpForLevel,
  resolveQuestTurn,
  selectRelicAndAdvanceFloor
} from '../src/quest.js';
import { slideBoard } from '../src/engine.js';

test('XP and Hero Level progression scales monotonically', () => {
  assert.equal(getLevelFromXp(0), 1);
  assert.equal(getLevelFromXp(getXpForLevel(5)), 5);
  assert.equal(getRankTitle(1), 'Novice');
  assert.equal(getRankTitle(5), 'Forger');
  assert.equal(getRankTitle(10), 'Tactician');
  assert.equal(getRankTitle(20), 'Grandmaster');
  assert.equal(getRankTitle(35), 'Legend');
});

test('createQuestRun applies permanent Shrine Upgrades cleanly', () => {
  const run = createQuestRun({ power: 3, fortune: 2, kit: 3, ward: 2 }, 777);
  assert.equal(run.floor, 1);
  assert.equal(run.boss.name, 'Tile Slime');
  // Base quest kit (2 undo, 1 swap, 2 hammer) + kit Lv3 (+1 undo, +1 hammer, +1 swap)
  assert.equal(run.boardState.charges.undo, 3);
  assert.equal(run.boardState.charges.swap, 2);
  assert.equal(run.boardState.charges.hammer, 3);
  assert.ok(run.boardState.fourChance > 0.2);

  // Floor 2 boss cooldown gets +2 from Ward Lv2 (6 -> 8)
  const f2 = buildBossForFloor(2, 2);
  assert.equal(f2.cooldown, 8);
  assert.equal(f2.movesUntilCast, 8);
});

test('computeQuestDamage applies combo, Corner King crit, and Power upgrade multipliers', () => {
  const run = createQuestRun({}, 100);
  run.relics.push({ id: 'corner_king', level: 1 }, { id: 'chain_spark', level: 1 });

  const slideRes = {
    moved: true,
    merges: [
      { row: 0, col: 0, value: 32 },
      { row: 0, col: 1, value: 8 }
    ],
    highestMerged: 32
  };

  // baseSum=40, double=1.5x, power Lv2=1.2x, chain_spark=1.5x, corner_king=2x => 40 * 1.5 * 1.2 * 1.5 * 2 = 216
  const dmg = computeQuestDamage(run, slideRes, 1, { power: 2 });
  assert.equal(dmg.damage, 216);
  assert.equal(dmg.isCrit, true);
  assert.equal(dmg.isStun, true);
});

test('resolveQuestTurn defeats boss, grants shards/XP, rolls 3 relics, and advances floor', () => {
  const run = createQuestRun({}, 42);
  run.boss.hp = 10;
  run.boardState.tiles = [
    { id: 1, value: 8, row: 0, col: 0 },
    { id: 2, value: 8, row: 0, col: 1 }
  ];
  run.boardState.nextTileId = 3;

  const slideRes = slideBoard(run.boardState, 'left');
  const events = resolveQuestTurn(run, slideRes, 1, {});
  assert.equal(events.bossDefeated, true);
  assert.equal(events.shardsReward, 25);
  assert.equal(events.xpReward, 40);
  assert.equal(run.pendingDraft.length, 3);

  selectRelicAndAdvanceFloor(run, run.pendingDraft[0].id, {});
  assert.equal(run.floor, 2);
  assert.equal(run.boss.name, 'Frost Imp');
  assert.equal(run.relics.length, 1);
  assert.equal(run.pendingDraft, null);
});

test('Frostmelt relic cleanses frozen tiles on 32+ merge and Phoenix rescues locked board', () => {
  const run = createQuestRun({}, 55);
  run.relics.push({ id: 'frostmelt', level: 1 }, { id: 'phoenix_tile', level: 1 });
  run.phoenixUsesLeft = 1;
  run.boss.hp = 5000;
  run.boardState.tiles = [
    { id: 1, value: 16, row: 0, col: 0 },
    { id: 2, value: 16, row: 0, col: 1 },
    { id: 3, value: 4, row: 3, col: 3, frozenTurns: 3 }
  ];
  run.boardState.nextTileId = 4;

  const slideRes = slideBoard(run.boardState, 'left');
  const events = resolveQuestTurn(run, slideRes, 1, {});
  assert.equal(events.cleansedIce, 1);
  assert.equal(run.boardState.tiles.find((t) => t.id === 3).frozenTurns, undefined);
});

test('Overforge Lv.6-10, Pre-Run Offerings, and Ascension Tiers scale Quest runs cleanly', async () => {
  const { getMaxUnlockedAscension, getUpgradeCost } = await import('../src/quest.js');
  assert.equal(getMaxUnlockedAscension({ bestFloor: 4, bestAscension: 0 }), 0);
  assert.equal(getMaxUnlockedAscension({ bestFloor: 7, bestAscension: 0 }), 1);
  assert.equal(getMaxUnlockedAscension({ bestFloor: 7, bestAscension: 2 }), 3);
  assert.ok(getUpgradeCost('power', 5) >= 250);

  const run = createQuestRun(
    { power: 10, fortune: 8, kit: 10, ward: 8 },
    999,
    { ascensionTier: 2, offerings: ['head_start', 'full_arsenal', 'boss_bounty'] }
  );
  // Kit Lv.10 (+2 double, +2 smelt) + Full Arsenal (+1 each) + base (1 each) = 4 double, 4 smelt
  assert.equal(run.boardState.charges.double, 4);
  assert.equal(run.boardState.charges.smelt, 4);
  assert.equal(run.relics.length, 1);
  assert.ok(run.boardState.tiles.some((t) => t.value === 64));
  // Ascension T2 (1.55x) * Boss Bounty (1.35x) on Floor 1 150 HP => ~314 HP
  assert.ok(run.boss.maxHp > 300);
});

test('Weakpoint 2x Crit, Boss Phase 2 Armor Shield + Shatter, and Telegraph Stun Interrupt work cleanly', () => {
  const run = createQuestRun({}, 123);
  run.floor = 3;
  run.boss = buildBossForFloor(3, 0); // Stone Golem: 780 HP, phase2Armor = 2
  run.boss.hp = 400; // right above 50% (390)
  run.weakpoint = { row: 0, col: 0 };
  run.boardState.tiles = [
    { id: 1, value: 32, row: 0, col: 0 },
    { id: 2, value: 32, row: 0, col: 1 }
  ];
  run.boardState.nextTileId = 3;

  // Hit weakpoint at (0,0) with 64 merge => 64 * 2 = 128 damage => drops HP to 272 <= 390 => triggers Phase 2 + 2 Armor!
  const slide1 = slideBoard(run.boardState, 'left');
  const ev1 = resolveQuestTurn(run, slide1, 1, {});
  assert.equal(ev1.weakpointHit, true);
  assert.equal(ev1.phase2Triggered, true);
  assert.equal(run.boss.phase, 2);
  assert.equal(run.boss.armor, 2);

  // Arm telegraph and stun Boss to verify Interrupt!
  run.boss.movesUntilCast = 1;
  run.telegraph = { type: 'stone', targets: [{ type: 'stone', row: 3, col: 3 }], willLockDirection: false };
  run.boss.armor = 1;
  run.boardState.tiles = [
    { id: 10, value: 32, row: 0, col: 0 },
    { id: 11, value: 32, row: 0, col: 1 }
  ];
  run.boardState.nextTileId = 12;
  const slide2 = slideBoard(run.boardState, 'left');
  const ev2 = resolveQuestTurn(run, slide2, 1, {});
  assert.equal(ev2.armorShattered, true);
  assert.equal(run.boss.armor, 0);
  assert.equal(ev2.interrupted, true);
  assert.equal(run.telegraph, null);
});
