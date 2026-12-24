/**
 * Bespoke Layered RPG Monster Portraits (64x64 viewBox) for 2048 Quest.
 * Each Boss has a distinct Phase 1 silhouette and an Enraged Phase 2 visual transformation
 * (flaring eyes, cracked shell, molten core, or storm aura) plus optional Armor Shield plates.
 * Styled to match the Forge & Slate tactile enameled tabletop aesthetic with zero OS emojis.
 */

function wrapSvg(body, { enraged = false, armored = false } = {}) {
  const armorOverlay = armored
    ? `<g class="monster-armor-plates" opacity="0.92">
         <path d="M5 24 L11 19 L11 45 L5 40 Z" fill="#2A4A5A" stroke="#7AD8F5" stroke-width="1.5" stroke-linejoin="round"/>
         <path d="M59 24 L53 19 L53 45 L59 40 Z" fill="#2A4A5A" stroke="#7AD8F5" stroke-width="1.5" stroke-linejoin="round"/>
       </g>`
    : '';
  const aura = enraged
    ? `<circle cx="32" cy="34" r="26" fill="none" stroke="#E05D34" stroke-width="1.5" stroke-dasharray="4 4" opacity="0.55"/>`
    : '';
  return `<svg class="monster-svg${enraged ? ' is-enraged' : ''}" viewBox="0 0 64 64" width="60" height="60" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${aura}${body}${armorOverlay}</svg>`;
}

function slimeSvg(enraged) {
  const bodyFill = enraged ? '#247A4C' : '#2E8B57';
  const hiFill = enraged ? '#62E29B' : '#58CC89';
  const eyeColor = enraged ? '#FFE066' : '#141311';
  const brow = enraged
    ? `<path d="M19 31 L27 35 M45 31 L37 35" stroke="#141311" stroke-width="2.6" stroke-linecap="round"/>`
    : '';
  const drops = enraged
    ? `<circle cx="12" cy="24" r="3" fill="#58CC89" stroke="#141311" stroke-width="1.4"/>
       <circle cx="53" cy="22" r="3.5" fill="#58CC89" stroke="#141311" stroke-width="1.4"/>`
    : `<circle cx="51" cy="26" r="2.5" fill="#58CC89" opacity="0.8"/>`;
  return wrapSvg(`
    <ellipse cx="32" cy="54" rx="22" ry="4.5" fill="#000" opacity="0.28"/>
    ${drops}
    <path d="M11 45 C11 26 19 14 32 14 C45 14 53 26 53 45 C53 52 44 54 32 54 C20 54 11 52 11 45 Z" fill="${bodyFill}" stroke="#141311" stroke-width="2.2" stroke-linejoin="round"/>
    <path d="M18 28 C21 20 27 18 33 18" stroke="${hiFill}" stroke-width="3" stroke-linecap="round" opacity="0.75"/>
    <rect x="26" y="40" width="12" height="10" rx="2" fill="#E8DFCE" stroke="#141311" stroke-width="1.4" opacity="0.75"/>
    <text x="32" y="48" text-anchor="middle" font-family="monospace" font-size="8" font-weight="700" fill="#1D1A17">2</text>
    <circle cx="23" cy="36" r="3.2" fill="${eyeColor}"/>
    <circle cx="41" cy="36" r="3.2" fill="${eyeColor}"/>
    <circle cx="24" cy="35" r="1" fill="#FFF"/>
    <circle cx="42" cy="35" r="1" fill="#FFF"/>
    ${brow}
  `, { enraged });
}

function frostSvg(enraged) {
  const mainFill = enraged ? '#1D6E91' : '#247EA3';
  const lightFill = enraged ? '#88E3FF' : '#65C9EC';
  const eyeFill = enraged ? '#FF5E47' : '#FFF4C2';
  return wrapSvg(`
    <ellipse cx="32" cy="56" rx="18" ry="3.5" fill="#000" opacity="0.28"/>
    <polygon points="14,19 8,8 22,15" fill="${lightFill}" stroke="#141311" stroke-width="1.8" stroke-linejoin="round"/>
    <polygon points="50,19 56,8 42,15" fill="${lightFill}" stroke="#141311" stroke-width="1.8" stroke-linejoin="round"/>
    <polygon points="32,8 48,20 44,47 32,54 20,47 16,20" fill="${mainFill}" stroke="#141311" stroke-width="2.2" stroke-linejoin="round"/>
    <polygon points="32,11 44,21 32,27 20,21" fill="${lightFill}" opacity="0.45"/>
    <polygon points="21,31 28,34 23,37" fill="${eyeFill}" stroke="#141311" stroke-width="1.2"/>
    <polygon points="43,31 36,34 41,37" fill="${eyeFill}" stroke="#141311" stroke-width="1.2"/>
    <path d="M24 44 L28 41 L32 44 L36 41 L40 44" stroke="#E0F7FF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
    ${enraged ? '<polygon points="10,36 14,32 14,40" fill="#88E3FF"/><polygon points="54,36 50,32 50,40" fill="#88E3FF"/>' : ''}
  `, { enraged });
}

function golemSvg(enraged, armored) {
  const stoneFill = enraged ? '#4E4740' : '#5E574F';
  const trimFill = '#3B3630';
  const eyeGlow = enraged ? '#FF5A36' : '#DFAA3B';
  return wrapSvg(`
    <ellipse cx="32" cy="56" rx="22" ry="4" fill="#000" opacity="0.32"/>
    <polygon points="12,24 20,13 44,13 52,24 49,50 15,50" fill="${stoneFill}" stroke="#141311" stroke-width="2.4" stroke-linejoin="round"/>
    <polygon points="15,25 22,16 32,16 32,50 17,50" fill="#736B61" opacity="0.35"/>
    <path d="M26 14 L29 22 L24 27 M41 16 L38 23" stroke="#1F1C19" stroke-width="1.8" stroke-linecap="round"/>
    <rect x="19" y="27" width="9" height="5" rx="1.2" fill="${eyeGlow}" stroke="#141311" stroke-width="1.4"/>
    <rect x="36" y="27" width="9" height="5" rx="1.2" fill="${eyeGlow}" stroke="#141311" stroke-width="1.4"/>
    <rect x="21" y="39" width="22" height="5.5" rx="1.5" fill="${trimFill}" stroke="#141311" stroke-width="1.5"/>
    <line x1="27" y1="39" x2="27" y2="44.5" stroke="#141311" stroke-width="1.4"/>
    <line x1="37" y1="39" x2="37" y2="44.5" stroke="#141311" stroke-width="1.4"/>
  `, { enraged, armored });
}

function sentinelSvg(enraged, armored) {
  const helmFill = '#46413B';
  const crestFill = enraged ? '#E05D34' : '#DFAA3B';
  const visorGlow = enraged ? '#FF4D36' : '#F4C554';
  return wrapSvg(`
    <ellipse cx="32" cy="56" rx="19" ry="3.8" fill="#000" opacity="0.3"/>
    <path d="M28 8 L32 3 L36 8 L35 16 L29 16 Z" fill="${crestFill}" stroke="#141311" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M16 24 L32 13 L48 24 L46 47 L32 55 L18 47 Z" fill="${helmFill}" stroke="#141311" stroke-width="2.2" stroke-linejoin="round"/>
    <path d="M32 15 L46 25 L44 46 L32 53 Z" fill="#2E2A26" opacity="0.5"/>
    <rect x="21" y="29" width="22" height="4.5" rx="1.5" fill="#141311"/>
    <rect x="23" y="30.2" width="18" height="2.2" rx="1" fill="${visorGlow}"/>
    <line x1="32" y1="22" x2="32" y2="49" stroke="#DFAA3B" stroke-width="2" stroke-linecap="round"/>
    <line x1="25" y1="42" x2="39" y2="42" stroke="#141311" stroke-width="1.8" stroke-linecap="round"/>
  `, { enraged, armored });
}

function dragonSvg(enraged, armored) {
  const scaleFill = enraged ? '#A6261E' : '#B83D1B';
  const wingFill = enraged ? '#6D1813' : '#7C2412';
  const coreFill = enraged ? '#FFF07C' : '#DFAA3B';
  return wrapSvg(`
    <ellipse cx="32" cy="56" rx="21" ry="4" fill="#000" opacity="0.32"/>
    <path d="M16 32 L4 18 L8 38 L17 41 Z" fill="${wingFill}" stroke="#141311" stroke-width="1.8" stroke-linejoin="round"/>
    <path d="M48 32 L60 18 L56 38 L47 41 Z" fill="${wingFill}" stroke="#141311" stroke-width="1.8" stroke-linejoin="round"/>
    <path d="M19 19 L13 8 L25 15 Z" fill="#DFAA3B" stroke="#141311" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M45 19 L51 8 L39 15 Z" fill="#DFAA3B" stroke="#141311" stroke-width="1.6" stroke-linejoin="round"/>
    <path d="M17 24 L25 14 L32 18 L39 14 L47 24 L44 45 L32 54 L20 45 Z" fill="${scaleFill}" stroke="#141311" stroke-width="2.2" stroke-linejoin="round"/>
    <polygon points="22,28 29,31 23,34" fill="${coreFill}" stroke="#141311" stroke-width="1.2"/>
    <polygon points="42,28 35,31 41,34" fill="${coreFill}" stroke="#141311" stroke-width="1.2"/>
    <polygon points="32,37 37,43 32,49 27,43" fill="${coreFill}" stroke="#141311" stroke-width="1.4"/>
    ${enraged ? '<path d="M27 51 L32 57 L37 51" fill="#FF7B3B" stroke="#141311" stroke-width="1.3"/>' : ''}
  `, { enraged, armored });
}

function ascendedSvg(enraged, armored) {
  const bodyFill = enraged ? '#4E2448' : '#332C3C';
  const accent = enraged ? '#FF6B4A' : '#DFAA3B';
  return wrapSvg(`
    <ellipse cx="32" cy="56" rx="19" ry="3.8" fill="#000" opacity="0.32"/>
    <polygon points="32,6 42,18 56,22 46,34 50,50 32,56 14,50 18,34 8,22 22,18" fill="${bodyFill}" stroke="#141311" stroke-width="2.2" stroke-linejoin="round"/>
    <polygon points="32,14 40,26 32,38 24,26" fill="${accent}" opacity="0.28"/>
    <circle cx="32" cy="30" r="8" fill="#141311" stroke="${accent}" stroke-width="2"/>
    <circle cx="32" cy="30" r="3.4" fill="${accent}"/>
    <path d="M22 44 L32 48 L42 44" stroke="${accent}" stroke-width="2" stroke-linecap="round"/>
  `, { enraged, armored });
}

export function renderMonsterSvg(archetype, { enraged = false, armored = false } = {}) {
  switch (archetype) {
    case 'slime': return slimeSvg(enraged);
    case 'frost': return frostSvg(enraged);
    case 'golem': return golemSvg(enraged, armored);
    case 'sentinel': return sentinelSvg(enraged, armored);
    case 'dragon': return dragonSvg(enraged, armored);
    default: return ascendedSvg(enraged, armored);
  }
}

export function renderMonsterPortrait(boss) {
  if (!boss) return slimeSvg(false);
  const enraged = (boss.phase || 1) >= 2;
  const armored = (boss.armor || 0) > 0;
  const arch = boss.archetype || (
    boss.floor === 1 ? 'slime' :
    boss.floor === 2 ? 'frost' :
    boss.floor === 3 ? 'golem' :
    boss.floor === 4 ? 'sentinel' :
    boss.floor === 5 ? 'dragon' : 'ascended'
  );
  return renderMonsterSvg(arch, { enraged, armored });
}

export function getBossActionLabel(boss, telegraph = null) {
  if (!boss || !boss.ability || boss.cooldown <= 0) return 'Idle';
  const type = telegraph?.type || (
    boss.ability === 'alternate'
      ? (boss.castCount + 1) % 2 === 1 ? 'freeze' : 'stone'
      : boss.ability
  );
  const names = {
    slime: boss.phase >= 2 ? '2x Split' : 'Split',
    freeze: boss.phase >= 2 ? '2x Freeze' : 'Freeze',
    stone: 'Stone',
    scorch: boss.phase >= 2 ? 'Dragonfire' : 'Scorch',
    scramble: 'Scramble',
    prism: 'Prism',
    astral: 'Starfall'
  };
  const baseName = names[type] || 'Strike';
  if (telegraph || boss.movesUntilCast <= 1) {
    return `${baseName.toUpperCase()}!`;
  }
  return `${baseName} ${boss.movesUntilCast}mv`;
}
