/**
 * 2048 Boss Milestone Gifts, Cosmetics, Titles & Trophy Bestiary.
 * Unlocks are deterministically derived from persistent Quest stats (bestFloor / bestAscension)
 * so existing players immediately receive every reward for floors they already conquered.
 */

import { getRankTitle } from './quest.js';

export const HALL_OF_FAME_MIN_FLOOR = 5;

export const BOARD_SKINS = [
  {
    id: 'default',
    kind: 'skin',
    name: 'Forge & Slate',
    desc: 'Warm vellum & obsidian tabletop default.',
    unlockLabel: 'Unlocked',
    floorReq: 0,
    ascReq: 0,
    swatches: ['#F2EDE2', '#CEC4B0', '#B83D1B', '#DFB44B']
  },
  {
    id: 'frost',
    kind: 'skin',
    name: 'Glacier Slate',
    desc: 'Frosted sapphire board forged from Frost Imp.',
    unlockLabel: 'Floor 2',
    floorReq: 2,
    ascReq: 0,
    swatches: ['#DCE9F1', '#9EB8C9', '#146682', '#54BCE0']
  },
  {
    id: 'ember',
    kind: 'skin',
    name: 'Dragonfire Ember',
    desc: 'Molten volcanic slate claimed from 2048 Dragon.',
    unlockLabel: 'Floor 5',
    floorReq: 5,
    ascReq: 0,
    swatches: ['#201614', '#382520', '#D94B20', '#F2A922']
  },
  {
    id: 'void',
    kind: 'skin',
    name: 'Gilded Void',
    desc: 'Royal obsidian & hammered gold from the Abyss.',
    unlockLabel: 'F7 / T1',
    floorReq: 7,
    ascReq: 1,
    swatches: ['#15131E', '#2A253B', '#DFAA3B', '#8E6BF5']
  }
];

export const SOUND_PACKS = [
  {
    id: 'classic',
    kind: 'sound',
    name: 'Classic 8-Bit',
    desc: 'Crisp NES pulse & triangle chiptune.',
    unlockLabel: 'Unlocked',
    floorReq: 0,
    ascReq: 0
  },
  {
    id: 'gameboy',
    kind: 'sound',
    name: 'GameBoy Pulse',
    desc: 'Tight handheld 12.5% pulse-wave bleeps.',
    unlockLabel: 'Floor 1',
    floorReq: 1,
    ascReq: 0
  },
  {
    id: 'arcade',
    kind: 'sound',
    name: 'Arcade FM',
    desc: 'Punchy retro coin-op FM synth overtones.',
    unlockLabel: 'Floor 3',
    floorReq: 3,
    ascReq: 0
  },
  {
    id: 'chimes',
    kind: 'sound',
    name: 'Forge Chimes',
    desc: 'Warm resonant bell & wooden marimba tones.',
    unlockLabel: 'Floor 4',
    floorReq: 4,
    ascReq: 0
  }
];

export const HERO_TITLES = [
  {
    id: 'auto',
    kind: 'title',
    name: 'Level Rank',
    desc: 'Displays your Hero Level rank automatically.',
    unlockLabel: 'Unlocked',
    floorReq: 0,
    ascReq: 0,
    crest: 'slime'
  },
  {
    id: 'slimebreaker',
    kind: 'title',
    name: 'Slimebreaker',
    desc: 'Defeated Tile Slime on Floor 1.',
    unlockLabel: 'F1',
    floorReq: 1,
    ascReq: 0,
    crest: 'slime'
  },
  {
    id: 'frostbane',
    kind: 'title',
    name: 'Frostbane',
    desc: 'Shattered Frost Imp on Floor 2.',
    unlockLabel: 'F2',
    floorReq: 2,
    ascReq: 0,
    crest: 'frost'
  },
  {
    id: 'stonebreaker',
    kind: 'title',
    name: 'Stonebreaker',
    desc: 'Cracked Stone Golem on Floor 3.',
    unlockLabel: 'F3',
    floorReq: 3,
    ascReq: 0,
    crest: 'golem'
  },
  {
    id: 'iron_breaker',
    kind: 'title',
    name: 'Iron Breaker',
    desc: 'Outsmarted Iron Sentinel on Floor 4.',
    unlockLabel: 'F4',
    floorReq: 4,
    ascReq: 0,
    crest: 'sentinel'
  },
  {
    id: 'dragonslayer',
    kind: 'title',
    name: 'Dragonslayer',
    desc: 'Conquered the 2048 Dragon on Floor 5.',
    unlockLabel: 'F5',
    floorReq: 5,
    ascReq: 0,
    crest: 'dragon'
  },
  {
    id: 'void_walker',
    kind: 'title',
    name: 'Void Walker',
    desc: 'Survived Ascended Bosses on Floor 6+.',
    unlockLabel: 'F6',
    floorReq: 6,
    ascReq: 0,
    crest: 'ascended'
  },
  {
    id: 'apex_forger',
    kind: 'title',
    name: 'Apex Forgemaster',
    desc: 'Conquered Floor 10 or Ascension T1+.',
    unlockLabel: 'F10 / T1',
    floorReq: 10,
    ascReq: 1,
    crest: 'ascended'
  }
];

export const BOSS_TROPHIES = [
  {
    archetype: 'slime',
    floor: 1,
    name: 'Tile Slime',
    lore: 'A gelatinous forge pest that feeds on stray 2-tiles.',
    giftHint: 'Unlocks GameBoy Pulse sound & Slimebreaker title'
  },
  {
    archetype: 'frost',
    floor: 2,
    name: 'Frost Imp',
    lore: 'Born in chilled slate vaults; pins careless merges in ice.',
    giftHint: 'Unlocks Glacier Slate theme & Frostbane title'
  },
  {
    archetype: 'golem',
    floor: 3,
    name: 'Stone Golem',
    lore: 'An armored basalt titan guarding the middle forge.',
    giftHint: 'Unlocks Arcade FM sound & Stonebreaker title'
  },
  {
    archetype: 'sentinel',
    floor: 4,
    name: 'Iron Sentinel',
    lore: 'A clockwork knight that locks down reckless swipe lanes.',
    giftHint: 'Unlocks Forge Chimes sound & Iron Breaker title'
  },
  {
    archetype: 'dragon',
    floor: 5,
    name: '2048 Dragon',
    lore: 'Keeper of the Dragonfire Core and the Wall of Champions.',
    giftHint: 'Unlocks Dragonfire Ember theme, Dragonslayer & Hall of Fame'
  },
  {
    archetype: 'ascended',
    floor: 6,
    name: 'Void Titan',
    lore: 'A mythic sovereign beyond Floor 5 that bends the board itself.',
    giftHint: 'Unlocks Void Walker & Gilded Void theme (F7 / T1)'
  }
];

export const DEFAULT_COSMETICS = {
  skin: 'default',
  soundPack: 'classic',
  titleId: 'auto'
};

export function sanitizeCosmetics(raw) {
  const skin = BOARD_SKINS.some((s) => s.id === raw?.skin) ? raw.skin : 'default';
  const soundPack = SOUND_PACKS.some((s) => s.id === raw?.soundPack) ? raw.soundPack : 'classic';
  const titleId = HERO_TITLES.some((t) => t.id === raw?.titleId) ? raw.titleId : 'auto';
  return { skin, soundPack, titleId };
}

export function isGiftUnlocked(item, stats = {}) {
  if (!item) return false;
  const bestFloor = Math.max(0, Math.floor(Number(stats?.bestFloor) || 0));
  const bestAsc = Math.max(0, Math.floor(Number(stats?.bestAscension) || 0));
  if (item.floorReq <= 0 && item.ascReq <= 0) return true;
  const meetsFloor = item.floorReq > 0 && bestFloor >= item.floorReq;
  const meetsAsc = item.ascReq > 0 && bestAsc >= item.ascReq;
  return meetsFloor || meetsAsc;
}

export function getAllMilestoneGifts() {
  return [...BOARD_SKINS, ...SOUND_PACKS, ...HERO_TITLES];
}

/**
 * Returns gifts that became newly unlocked between prevStats and nextStats,
 * prioritizing Skins and Sound Packs first so the celebration strip feels impactful.
 */
export function getNewlyUnlockedGifts(prevStats = {}, nextStats = {}) {
  const priority = { skin: 0, sound: 1, title: 2 };
  const unlocked = [];
  for (const item of getAllMilestoneGifts()) {
    if (!isGiftUnlocked(item, prevStats) && isGiftUnlocked(item, nextStats)) {
      unlocked.push(item);
    }
  }
  unlocked.sort((a, b) => (priority[a.kind] ?? 9) - (priority[b.kind] ?? 9));
  return unlocked;
}

export function getBoardSkinDef(id) {
  return BOARD_SKINS.find((s) => s.id === id) || BOARD_SKINS[0];
}

export function getSoundPackDef(id) {
  return SOUND_PACKS.find((s) => s.id === id) || SOUND_PACKS[0];
}

export function getHeroTitleDef(id) {
  return HERO_TITLES.find((t) => t.id === id) || HERO_TITLES[0];
}

export function resolveEquippedTitle(profile) {
  const titleId = profile?.cosmetics?.titleId || 'auto';
  if (titleId !== 'auto') {
    const def = getHeroTitleDef(titleId);
    if (def && isGiftUnlocked(def, profile?.stats)) {
      return def.name;
    }
  }
  return getRankTitle(profile?.level || 1);
}

export function resolveChampionCrest(profile) {
  const titleId = profile?.cosmetics?.titleId || 'auto';
  if (titleId !== 'auto') {
    const def = getHeroTitleDef(titleId);
    if (def && isGiftUnlocked(def, profile?.stats)) {
      return def.crest || 'dragon';
    }
  }
  const bestFloor = profile?.stats?.bestFloor || 0;
  if (bestFloor >= 6) return 'ascended';
  if (bestFloor >= 5) return 'dragon';
  if (bestFloor >= 4) return 'sentinel';
  if (bestFloor >= 3) return 'golem';
  if (bestFloor >= 2) return 'frost';
  return 'slime';
}

export function getEffectiveBossKills(stats = {}) {
  const bestFloor = Math.max(0, Math.floor(Number(stats?.bestFloor) || 0));
  const rawKills = stats?.bossKills && typeof stats.bossKills === 'object' ? stats.bossKills : {};
  const result = {};
  for (const trophy of BOSS_TROPHIES) {
    const recorded = Math.max(0, Math.floor(Number(rawKills[trophy.archetype]) || 0));
    const inferred = bestFloor >= trophy.floor ? 1 : 0;
    result[trophy.archetype] = Math.max(recorded, inferred);
  }
  return result;
}

export function canClaimHallOfFame(stats = {}) {
  const bestFloor = Math.max(0, Math.floor(Number(stats?.bestFloor) || 0));
  return bestFloor >= HALL_OF_FAME_MIN_FLOOR;
}
