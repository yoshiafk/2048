/**
 * Offline-First Player Progression & Neon Postgres Cloud Save Manager.
 * Zero sign-up required: auto-creates an anonymous playerId + Sync Code (XXXX-XXXX).
 */

import { getLevelFromXp, getRankTitle, getUpgradeCost, SHRINE_UPGRADES } from './quest.js';
import { DEFAULT_COSMETICS, sanitizeCosmetics } from './rewards.js';

const STORAGE_KEYS = {
  profile: 'y2048_profile_v1',
  activeQuestRun: 'y2048_quest_run_v1'
};

function generatePlayerId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

function createDefaultProfile(nickname = 'Player') {
  return {
    playerId: generatePlayerId(),
    syncCode: null,
    nickname,
    xp: 0,
    level: 1,
    shards: 0,
    upgrades: { power: 0, fortune: 0, kit: 0, ward: 0 },
    unlockedRelics: [],
    stats: {
      classicBest: 0,
      dailyStreak: 0,
      battleWins: 0,
      bestFloor: 0,
      runsPlayed: 0,
      bestAscension: 0,
      maxTile: 0,
      bossKills: {}
    },
    cosmetics: { ...DEFAULT_COSMETICS },
    saveVersion: 1
  };
}

function normalizeQuestRun(run) {
  if (!run || !run.boardState || !run.boss) return null;
  run.boardState.charges = {
    undo: 0,
    swap: 0,
    hammer: 0,
    double: 0,
    smelt: 0,
    ...(run.boardState.charges || {})
  };
  run.boardState.usedPowerUps = {
    undo: 0,
    swap: 0,
    hammer: 0,
    double: 0,
    smelt: 0,
    ...(run.boardState.usedPowerUps || {})
  };
  run.ascensionTier = run.ascensionTier || 0;
  run.offerings = Array.isArray(run.offerings) ? run.offerings : [];
  run.boss.phase = run.boss.phase || 1;
  run.boss.armor = run.boss.armor || 0;
  run.boss.maxArmor = run.boss.maxArmor || 0;
  if (!run.weakpoint) run.weakpoint = { row: 2, col: 2 };
  if (run.telegraph === undefined) run.telegraph = null;
  if (run.lockedDirection === undefined) run.lockedDirection = null;
  return run;
}

export class ProfileStore {
  constructor() {
    this.profile = this.loadLocalProfile();
    this.activeQuestRun = this.loadLocalQuestRun();
    this.cloudStatus = 'local'; // 'local' | 'syncing' | 'synced' | 'offline'
    this.syncTimer = null;
    this.listeners = new Set();
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  notify() {
    for (const fn of this.listeners) {
      try {
        fn(this.profile, this.cloudStatus);
      } catch {}
    }
  }

  loadLocalProfile() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.profile);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.playerId) {
          return {
            ...createDefaultProfile(parsed.nickname || 'Player'),
            ...parsed,
            upgrades: {
              power: 0,
              fortune: 0,
              kit: 0,
              ward: 0,
              ...(parsed.upgrades || {})
            },
            stats: {
              classicBest: 0,
              dailyStreak: 0,
              battleWins: 0,
              bestFloor: 0,
              runsPlayed: 0,
              bestAscension: 0,
              maxTile: 0,
              bossKills: {},
              ...(parsed.stats || {})
            },
            cosmetics: sanitizeCosmetics(parsed.cosmetics)
          };
        }
      }
    } catch {}
    const fresh = createDefaultProfile(localStorage.getItem('y2048_nickname_v1') || 'Player');
    this.saveLocalProfile(fresh);
    return fresh;
  }

  saveLocalProfile(profile = this.profile) {
    try {
      localStorage.setItem(STORAGE_KEYS.profile, JSON.stringify(profile));
      if (profile.nickname) {
        localStorage.setItem('y2048_nickname_v1', profile.nickname);
      }
      if (profile.cosmetics?.skin) {
        localStorage.setItem('y2048_skin_v1', profile.cosmetics.skin);
      }
    } catch {}
  }

  loadLocalQuestRun() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.activeQuestRun);
      return raw ? normalizeQuestRun(JSON.parse(raw)) : null;
    } catch {
      return null;
    }
  }

  saveLocalQuestRun(run) {
    this.activeQuestRun = run ? normalizeQuestRun(run) : null;
    try {
      if (this.activeQuestRun) {
        localStorage.setItem(STORAGE_KEYS.activeQuestRun, JSON.stringify(this.activeQuestRun));
      } else {
        localStorage.removeItem(STORAGE_KEYS.activeQuestRun);
      }
    } catch {}
  }

  getRank() {
    return getRankTitle(this.profile.level);
  }

  setNickname(name) {
    const clean = String(name || '').trim().slice(0, 16) || 'Player';
    if (clean === this.profile.nickname) return;
    this.profile.nickname = clean;
    this.bumpAndScheduleSync();
  }

  setCosmetic(key, value) {
    const next = sanitizeCosmetics({
      ...(this.profile.cosmetics || DEFAULT_COSMETICS),
      [key]: value
    });
    if (this.profile.cosmetics && this.profile.cosmetics[key] === next[key]) return next;
    this.profile.cosmetics = next;
    this.bumpAndScheduleSync(true);
    return next;
  }

  recordBossKill(archetype) {
    if (!archetype) return;
    if (!this.profile.stats.bossKills || typeof this.profile.stats.bossKills !== 'object') {
      this.profile.stats.bossKills = {};
    }
    this.profile.stats.bossKills[archetype] =
      (Math.max(0, Math.floor(Number(this.profile.stats.bossKills[archetype]) || 0))) + 1;
    this.bumpAndScheduleSync();
  }

  /**
   * Grants Hero XP across Classic, Daily, Battle, or Quest.
   * Returns { leveledUp, newLevel, xpGained }.
   */
  grantXp(amount) {
    const gain = Math.max(0, Math.floor(amount));
    if (gain <= 0) return { leveledUp: false, newLevel: this.profile.level, xpGained: 0 };

    const oldLevel = this.profile.level;
    this.profile.xp += gain;
    this.profile.level = getLevelFromXp(this.profile.xp);
    this.bumpAndScheduleSync();

    return {
      leveledUp: this.profile.level > oldLevel,
      newLevel: this.profile.level,
      xpGained: gain
    };
  }

  grantShards(amount) {
    const gain = Math.max(0, Math.floor(amount));
    if (gain <= 0) return 0;
    this.profile.shards += gain;
    this.bumpAndScheduleSync();
    return gain;
  }

  spendShards(amount) {
    const cost = Math.max(0, Math.floor(amount));
    if (cost <= 0) return { ok: true, cost: 0 };
    if (this.profile.shards < cost) {
      return { ok: false, reason: 'insufficient_shards', cost };
    }
    this.profile.shards -= cost;
    this.bumpAndScheduleSync(true);
    return { ok: true, cost };
  }

  buyUpgrade(key) {
    const def = SHRINE_UPGRADES.find((u) => u.key === key);
    if (!def) return { ok: false, reason: 'invalid' };
    const current = this.profile.upgrades[key] || 0;
    if (current >= def.maxLevel) return { ok: false, reason: 'maxed' };

    const cost = getUpgradeCost(key, current);
    if (this.profile.shards < cost) return { ok: false, reason: 'insufficient_shards', cost };

    this.profile.shards -= cost;
    this.profile.upgrades[key] = current + 1;
    this.bumpAndScheduleSync(true);
    return { ok: true, key, level: current + 1, cost };
  }

  recordStat(key, value, { mode = 'max' } = {}) {
    const prev = this.profile.stats[key] || 0;
    const next = mode === 'add' ? prev + value : Math.max(prev, value);
    if (next === prev) return;
    this.profile.stats[key] = next;
    this.bumpAndScheduleSync();
  }

  unlockRelics(relicIds) {
    let changed = false;
    for (const id of relicIds) {
      if (!this.profile.unlockedRelics.includes(id)) {
        this.profile.unlockedRelics.push(id);
        changed = true;
      }
    }
    if (changed) this.bumpAndScheduleSync();
  }

  setActiveQuestRun(run, { immediate = false } = {}) {
    this.saveLocalQuestRun(run);
    this.bumpAndScheduleSync(immediate);
  }

  bumpAndScheduleSync(immediate = false) {
    this.profile.saveVersion = (this.profile.saveVersion || 1) + 1;
    this.saveLocalProfile();
    this.notify();

    clearTimeout(this.syncTimer);
    if (immediate) {
      this.syncToCloud();
    } else {
      this.syncTimer = setTimeout(() => this.syncToCloud(), 950);
    }
  }

  async bootstrapCloud() {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      this.cloudStatus = 'offline';
      this.notify();
      return;
    }

    this.cloudStatus = 'syncing';
    this.notify();

    try {
      const res = await fetch('/api/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'bootstrap',
          playerId: this.profile.playerId,
          nickname: this.profile.nickname,
          localProfile: this.profile
        })
      });

      if (!res.ok) throw new Error('Bootstrap failed');
      const data = await res.json();
      if (data?.profile) {
        const cloud = data.profile;
        // Preserve whichever side has higher saveVersion while adopting assigned syncCode
        if (cloud.saveVersion >= this.profile.saveVersion) {
          this.profile = cloud;
          if (data.activeRun && !this.activeQuestRun) {
            this.saveLocalQuestRun(data.activeRun);
          }
        } else {
          this.profile.syncCode = cloud.syncCode;
          this.syncToCloud();
        }
        this.saveLocalProfile();
      }
      this.cloudStatus = 'synced';
      this.notify();
    } catch {
      this.cloudStatus = navigator.onLine ? 'local' : 'offline';
      this.notify();
    }
  }

  async syncToCloud() {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      this.cloudStatus = 'offline';
      this.notify();
      return false;
    }

    this.cloudStatus = 'syncing';
    this.notify();

    try {
      const res = await fetch('/api/profile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'sync',
          playerId: this.profile.playerId,
          profile: this.profile,
          activeRun: this.activeQuestRun
        })
      });

      if (!res.ok) throw new Error('Sync failed');
      const data = await res.json();
      if (data?.profile?.syncCode) {
        this.profile.syncCode = data.profile.syncCode;
        this.saveLocalProfile();
      }
      this.cloudStatus = 'synced';
      this.notify();
      return true;
    } catch {
      this.cloudStatus = navigator.onLine ? 'local' : 'offline';
      this.notify();
      return false;
    }
  }

  async linkSyncCode(rawCode) {
    const res = await fetch('/api/profile', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'link',
        syncCode: rawCode
      })
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'Could not load Sync Code');
    }

    this.profile = data.profile;
    this.saveLocalProfile();
    this.saveLocalQuestRun(data.activeRun || null);
    this.cloudStatus = 'synced';
    this.notify();
    return { profile: this.profile, activeRun: this.activeQuestRun };
  }
}

export const profileStore = new ProfileStore();
