/**
 * Bespoke Forge & Slate SVG Crest & Icon Library (20x20 grid, currentColor).
 * Replaces raw OS emojis across Bosses, Relics, Shrine Upgrades, Hazards, and HUD
 * so every game symbol renders crisply and consistently across iOS, Android, and Desktop.
 */

const SVG_OPEN =
  '<svg class="forge-icon" viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';

const ICON_PATHS = {
  // Core Game & Progression Marks
  shard:
    '<polygon points="10 2 16 10 10 18 4 10" fill="currentColor" fill-opacity="0.18"/><polygon points="10 2 16 10 10 18 4 10"/><line x1="10" y1="2" x2="10" y2="18"/>',
  crown:
    '<path d="M3 15h14l1-8-4.5 3.5L10 5 6.5 10.5 2 7l1 8Z" fill="currentColor" fill-opacity="0.18"/><line x1="3" y1="17.5" x2="17" y2="17.5"/>',
  shield:
    '<path d="M10 2.5 16.5 5v4.8c0 3.7-2.6 6.4-6.5 7.7-3.9-1.3-6.5-4-6.5-7.7V5L10 2.5Z" fill="currentColor" fill-opacity="0.16"/><path d="M10 6v7.5"/><path d="M7 9.5h6"/>',
  sword:
    '<path d="M15.5 3.5 9 10"/><path d="M13 3.5h2.5V6"/><path d="M6.5 10.5 9.5 13.5"/><path d="M8 12l-3.5 3.5"/><path d="M4.5 15.5 6 17"/>',
  flame:
    '<path d="M10.4 2.5c.8 2.4-.5 4.2-1.9 5.5-1.1 1-2.5 2.4-2.5 4.6a4 4 0 0 0 8 0c0-2.6-1.5-4.3-2.4-5.7-.3 1.1-1 1.7-1.6 1.7 1.1-1.9 1.2-4.1.4-6.1Z" fill="currentColor" fill-opacity="0.2"/>',
  bolt:
    '<polygon points="11.5 2.5 4.5 11 9.5 11 8.5 17.5 15.5 9 10.5 9 11.5 2.5" fill="currentColor" fill-opacity="0.2"/>',
  frost:
    '<line x1="10" y1="2.5" x2="10" y2="17.5"/><line x1="3.5" y1="6.2" x2="16.5" y2="13.8"/><line x1="16.5" y1="6.2" x2="3.5" y2="13.8"/><path d="M8.2 4.3 10 6l1.8-1.7"/><path d="M8.2 15.7 10 14l1.8 1.7"/>',
  stone:
    '<polygon points="6 3.5 14 3.5 17.5 8.5 15 16.5 5 16.5 2.5 9" fill="currentColor" fill-opacity="0.2"/><path d="M6 3.5 8.5 9.5 5 16.5"/><path d="M8.5 9.5 17.5 8.5"/>',
  cloud:
    '<path d="M6 15.5h8.5a3 3 0 0 0 .4-5.97A4.5 4.5 0 0 0 6.2 8.2 3.3 3.3 0 0 0 6 15.5Z" fill="currentColor" fill-opacity="0.14"/>',
  double:
    '<path d="m4.5 11 5.5-5.5 5.5 5.5"/><path d="m4.5 15.5 5.5-5.5 5.5 5.5"/>',
  smelt:
    '<path d="M10 2.5c1 2.2-.3 3.8-1.5 5-1 1-2.5 2.2-2.5 4.3a4 4 0 0 0 8 0c0-2.4-1.4-4-2.2-5.3-.3 1-1 1.6-1.5 1.6.9-1.7 1-3.7-.3-5.6Z" fill="currentColor" fill-opacity="0.22"/><line x1="3.5" y1="17.5" x2="16.5" y2="17.5"/>',
  weakpoint:
    '<circle cx="10" cy="10" r="5.5"/><circle cx="10" cy="10" r="1.5" fill="currentColor" stroke="none"/><line x1="10" y1="2" x2="10" y2="5.5"/><line x1="10" y1="14.5" x2="10" y2="18"/><line x1="2" y1="10" x2="5.5" y2="10"/><line x1="14.5" y1="10" x2="18" y2="10"/>',
  armor:
    '<path d="M10 2.5 16.5 5v4.8c0 3.7-2.6 6.4-6.5 7.7-3.9-1.3-6.5-4-6.5-7.7V5L10 2.5Z" fill="currentColor" fill-opacity="0.25"/><path d="M6.5 8.5h7"/>',
  scorch:
    '<path d="M10.4 2.5c.8 2.4-.5 4.2-1.9 5.5-1.1 1-2.5 2.4-2.5 4.6a4 4 0 0 0 8 0c0-2.6-1.5-4.3-2.4-5.7-.3 1.1-1 1.7-1.6 1.7 1.1-1.9 1.2-4.1.4-6.1Z" fill="currentColor" fill-opacity="0.28"/>',
  scramble:
    '<path d="M4 7h10l-2.5-2.5"/><path d="M16 13H6l2.5 2.5"/>',
  lock:
    '<rect x="4.5" y="9" width="11" height="8" rx="1.8" fill="currentColor" fill-opacity="0.18"/><path d="M7 9V6.5a3 3 0 0 1 6 0V9"/>',
  ascension:
    '<path d="m5 14.5 5-4 5 4"/><path d="m5 9.5 5-4 5 4"/>',
  offering:
    '<path d="M5 4h10l-1.5 6a3.5 3.5 0 0 1-7 0L5 4Z" fill="currentColor" fill-opacity="0.2"/><line x1="10" y1="13.5" x2="10" y2="17"/><line x1="6.5" y1="17" x2="13.5" y2="17"/>',

  // Boss Crests
  boss_slime:
    '<path d="M3.5 13.5c0-4.2 2.8-8.5 6.5-8.5s6.5 4.3 6.5 8.5c0 2.1-1.6 3.5-6.5 3.5s-6.5-1.4-6.5-3.5Z" fill="currentColor" fill-opacity="0.2"/><circle cx="7.6" cy="11.5" r="1" fill="currentColor" stroke="none"/><circle cx="12.4" cy="11.5" r="1" fill="currentColor" stroke="none"/><path d="M8.2 14c.6.6 3 .6 3.6 0"/>',
  boss_frost:
    '<polygon points="10 2.5 16.5 6.5 14.5 15 10 17.5 5.5 15 3.5 6.5" fill="currentColor" fill-opacity="0.18"/><path d="M7.2 9.5 9 10.6"/><path d="M12.8 9.5 11 10.6"/><path d="M8 13.5h4"/><path d="M10 2.5v3"/>',
  boss_golem:
    '<polygon points="5 3.5 15 3.5 17 8.5 15 16.5 5 16.5 3 8.5" fill="currentColor" fill-opacity="0.2"/><rect x="6.5" y="7.8" width="2.4" height="1.6" fill="currentColor" stroke="none"/><rect x="11.1" y="7.8" width="2.4" height="1.6" fill="currentColor" stroke="none"/><path d="M6.5 13h7"/><path d="M10 3.5v2.5"/>',
  boss_sentinel:
    '<path d="M4.5 7.5 10 3l5.5 4.5V14L10 17.5 4.5 14V7.5Z" fill="currentColor" fill-opacity="0.18"/><line x1="6.5" y1="9.5" x2="13.5" y2="9.5"/><line x1="10" y1="6.5" x2="10" y2="14.5"/>',
  boss_dragon:
    '<path d="M3.5 5 7 8l3-5 3 5 3.5-3-1.2 7.5L10 17.5 4.7 12.5 3.5 5Z" fill="currentColor" fill-opacity="0.2"/><path d="M7.5 10.5 9.2 11.6"/><path d="M12.5 10.5 10.8 11.6"/><path d="M8.5 14.2 10 15.3l1.5-1.1"/>',
  boss_ascended:
    '<polygon points="10 2 12.8 7.2 18 10 12.8 12.8 10 18 7.2 12.8 2 10 7.2 7.2" fill="currentColor" fill-opacity="0.2"/><circle cx="10" cy="10" r="2.2"/>',

  // Shrine Upgrade Icons
  upg_power:
    '<path d="M15.5 3.5 8.5 10.5"/><path d="M12.5 3.5h3v3"/><path d="M4.5 3.5 11.5 10.5"/><path d="M4.5 6.5v-3h3"/><path d="M7 12l-2.5 4.5"/><path d="M13 12l2.5 4.5"/>',
  upg_fortune:
    '<rect x="4" y="4" width="12" height="12" rx="2.5" fill="currentColor" fill-opacity="0.16"/><circle cx="7.5" cy="7.5" r="1" fill="currentColor" stroke="none"/><circle cx="12.5" cy="7.5" r="1" fill="currentColor" stroke="none"/><circle cx="7.5" cy="12.5" r="1" fill="currentColor" stroke="none"/><circle cx="12.5" cy="12.5" r="1" fill="currentColor" stroke="none"/>',
  upg_kit:
    '<rect x="3.5" y="6.5" width="13" height="10" rx="2" fill="currentColor" fill-opacity="0.16"/><path d="M7.5 6.5V5a2.5 2.5 0 0 1 5 0v1.5"/><line x1="3.5" y1="11" x2="16.5" y2="11"/><line x1="10" y1="9.5" x2="10" y2="12.5"/>',
  upg_ward:
    '<path d="M10 2.5 16.5 5v4.8c0 3.7-2.6 6.4-6.5 7.7-3.9-1.3-6.5-4-6.5-7.7V5L10 2.5Z" fill="currentColor" fill-opacity="0.16"/><polyline points="7.2 10.2 9.2 12.2 13.2 8"/>',

  // 10 Relic Emblems
  relic_chain_spark:
    '<polygon points="11.5 2.5 4.5 11 9.5 11 8.5 17.5 15.5 9 10.5 9 11.5 2.5" fill="currentColor" fill-opacity="0.2"/>',
  relic_corner_king:
    '<path d="M4 9V4h5"/><path d="M16 11v5h-5"/><rect x="7" y="7" width="6" height="6" rx="1.2" fill="currentColor" fill-opacity="0.22"/>',
  relic_lucky_four:
    '<rect x="3.5" y="3.5" width="13" height="13" rx="2.5" fill="currentColor" fill-opacity="0.16"/><path d="M11.4 13.5v-7l-4 4.8h5.2"/>',
  relic_frostmelt:
    '<path d="M10.4 2.8c.8 2.3-.5 4-1.8 5.2-1.1 1-2.4 2.3-2.4 4.4a3.8 3.8 0 0 0 7.6 0c0-2.4-1.4-4.1-2.2-5.4-.3 1-1 1.6-1.5 1.6 1-1.8 1.1-3.9.3-5.8Z" fill="currentColor" fill-opacity="0.2"/>',
  relic_quarry_breaker:
    '<path d="M4 8.5c2.5-3 6.5-4.5 11.5-4"/><path d="M10.5 5.5 5 16.5"/><path d="M12.5 12.5 16.5 16.5"/>',
  relic_forge_anvil:
    '<path d="M3 7h14v2.5c0 2-1.8 3.2-4 3.2H7.5L5 11H3V7Z" fill="currentColor" fill-opacity="0.2"/><path d="M7 12.7 5.5 16.5h9L13 12.7"/>',
  relic_aegis_ward:
    '<path d="M10 2.5 16.5 5v4.8c0 3.7-2.6 6.4-6.5 7.7-3.9-1.3-6.5-4-6.5-7.7V5L10 2.5Z" fill="currentColor" fill-opacity="0.18"/><circle cx="10" cy="9.8" r="2.2"/>',
  relic_shard_magnet:
    '<polygon points="10 2.5 15.5 10 10 17.5 4.5 10" fill="currentColor" fill-opacity="0.22"/><path d="M7.5 10h5"/>',
  relic_time_loop:
    '<path d="M5.5 4h9l-4.5 6 4.5 6h-9l4.5-6-4.5-6Z" fill="currentColor" fill-opacity="0.16"/>',
  relic_phoenix_tile:
    '<path d="M10 16.5V6.5"/><path d="M10 9.5C7 8.5 4.5 6 3.5 3.5c3.5.5 5.5 2 6.5 4 1-2 3-3.5 6.5-4-1 2.5-3.5 5-6.5 6Z" fill="currentColor" fill-opacity="0.2"/><path d="M6.5 14c1.2-.8 2.4-1.2 3.5-1.2s2.3.4 3.5 1.2"/>'
};

export function renderIcon(name, { size = 18, className = '' } = {}) {
  const path = ICON_PATHS[name] || ICON_PATHS.shard;
  const cls = className ? `forge-icon ${className}` : 'forge-icon';
  return `<svg class="${cls}" viewBox="0 0 20 20" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
}

export function getBossIconName(floor) {
  if (floor === 1) return 'boss_slime';
  if (floor === 2) return 'boss_frost';
  if (floor === 3) return 'boss_golem';
  if (floor === 4) return 'boss_sentinel';
  if (floor === 5) return 'boss_dragon';
  return 'boss_ascended';
}

export function getRelicIconName(relicId) {
  return `relic_${relicId}`;
}

export function getUpgradeIconName(upgradeKey) {
  return `upg_${upgradeKey}`;
}

export { SVG_OPEN };
