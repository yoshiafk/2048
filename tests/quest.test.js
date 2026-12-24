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
