import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOARD_SKINS,
  canClaimHallOfFame,
  getEffectiveBossKills,
  getNewlyUnlockedGifts,
  HERO_TITLES,
  isGiftUnlocked,
  resolveChampionCrest,
  resolveEquippedTitle,
  sanitizeCosmetics,
  SOUND_PACKS
} from '../src/rewards.js';

test('Milestone Gifts unlock accurately on Boss floor clears and honor Ascension T1', () => {
  const f0 = { bestFloor: 0, bestAscension: 0 };
  const f1 = { bestFloor: 1, bestAscension: 0 };
  const f2 = { bestFloor: 2, bestAscension: 0 };
  const f5 = { bestFloor: 5, bestAscension: 0 };
  const t1 = { bestFloor: 5, bestAscension: 1 };

  // Defaults unlocked at Floor 0
  assert.equal(isGiftUnlocked(BOARD_SKINS.find((s) => s.id === 'default'), f0), true);
  assert.equal(isGiftUnlocked(SOUND_PACKS.find((s) => s.id === 'classic'), f0), true);
  assert.equal(isGiftUnlocked(BOARD_SKINS.find((s) => s.id === 'frost'), f0), false);
  assert.equal(canClaimHallOfFame(f2), false);

  // Floor 1 unlocks GameBoy Pulse sound + Slimebreaker title (Sound prioritized before Title)
  const giftsF1 = getNewlyUnlockedGifts(f0, f1);
  assert.equal(giftsF1[0].id, 'gameboy');
  assert.equal(giftsF1[0].kind, 'sound');
  assert.ok(giftsF1.some((g) => g.id === 'slimebreaker'));

  // Floor 2 unlocks Glacier Slate theme + Frostbane title (Theme prioritized first)
  const giftsF2 = getNewlyUnlockedGifts(f1, f2);
  assert.equal(giftsF2[0].id, 'frost');
  assert.equal(giftsF2[0].kind, 'skin');
  assert.ok(giftsF2.some((g) => g.id === 'frostbane'));

  // Floor 5 unlocks Dragonfire Ember theme, Dragonslayer title, and Hall of Fame eligibility
  const giftsF5 = getNewlyUnlockedGifts({ bestFloor: 4, bestAscension: 0 }, f5);
  assert.equal(giftsF5[0].id, 'ember');
  assert.ok(giftsF5.some((g) => g.id === 'dragonslayer'));
  assert.equal(canClaimHallOfFame(f5), true);

  // Ascension T1 unlocks Gilded Void theme + Apex Forgemaster even at Floor 5
  const giftsT1 = getNewlyUnlockedGifts(f5, t1);
  assert.ok(giftsT1.some((g) => g.id === 'void'));
  assert.ok(giftsT1.some((g) => g.id === 'apex_forger'));
});

test('Retroactive trophies, equipped Title resolution, and cosmetic sanitization work safely', () => {
  const existingProfile = {
    level: 13,
    stats: { bestFloor: 7, bestAscension: 0, bossKills: { slime: 4 } },
    cosmetics: { skin: 'void', soundPack: 'chimes', titleId: 'dragonslayer' }
  };

  assert.equal(resolveEquippedTitle(existingProfile), 'Dragonslayer');
  assert.equal(resolveChampionCrest(existingProfile), 'dragon');

  const kills = getEffectiveBossKills(existingProfile.stats);
  assert.equal(kills.slime, 4);
  assert.equal(kills.frost, 1);
  assert.equal(kills.dragon, 1);
  assert.equal(kills.ascended, 1);

  // Locked title falls back cleanly to level rank
  const freshProfile = {
    level: 5,
    stats: { bestFloor: 0, bestAscension: 0 },
    cosmetics: { skin: 'ember', soundPack: 'arcade', titleId: 'dragonslayer' }
  };
  assert.equal(resolveEquippedTitle(freshProfile), 'Forger');

  // Invalid cosmetics fall back to defaults
  assert.deepEqual(sanitizeCosmetics({ skin: 'hacked', soundPack: 'invalid', titleId: 'nope' }), {
    skin: 'default',
    soundPack: 'classic',
    titleId: 'auto'
  });

  assert.ok(HERO_TITLES.length >= 7);
});
