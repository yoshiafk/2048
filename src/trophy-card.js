/**
 * Collectible PNG Trophy Card Generator (720x960 high-DPI Forge & Slate poster).
 * Renders the defeated Boss's SVG portrait, SLAIN forge stamp, Hero Title, and run stats
 * onto an offscreen canvas for 1-tap mobile Web Share or instant PNG download.
 */

import { renderMonsterSvg } from './monsters.js';

const ARCHETYPE_PALETTE = {
  slime: { bgTop: '#16241C', bgBot: '#0F1612', accent: '#4EB87A', frame: '#62E29B' },
  frost: { bgTop: '#132531', bgBot: '#0D171F', accent: '#54BCE0', frame: '#88E3FF' },
  golem: { bgTop: '#24201B', bgBot: '#151310', accent: '#DFAA3B', frame: '#F2C96B' },
  sentinel: { bgTop: '#23201E', bgBot: '#141211', accent: '#DFAA3B', frame: '#F4C554' },
  dragon: { bgTop: '#2A1410', bgBot: '#160C0A', accent: '#E05D34', frame: '#F2A922' },
  ascended: { bgTop: '#20152B', bgBot: '#120E19', accent: '#DFAA3B', frame: '#B58CFF' }
};

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function loadSvgImage(svgMarkup) {
  return new Promise((resolve) => {
    try {
      let normalized = String(svgMarkup || '').trim();
      // Only add xmlns if missing — duplicate xmlns causes XML parse errors in Safari/Chrome
      if (!/xmlns=/.test(normalized)) {
        normalized = normalized.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ');
      }
      // Ensure explicit high-res raster size for crisp iOS Safari drawImage scaling
      normalized = normalized
        .replace(/width="[^"]*"/, 'width="256"')
        .replace(/height="[^"]*"/, 'height="256"');

      const dataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(normalized)}`;
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = dataUrl;
    } catch {
      resolve(null);
    }
  });
}

/**
 * Generates a PNG Blob for a defeated Boss Trophy Card.
 */
export async function renderTrophyCardBlob({
  bossName = '2048 Dragon',
  archetype = 'dragon',
  floor = 5,
  ascensionTier = 0,
  heroName = 'Player',
  heroTitle = 'Dragonslayer',
  maxTile = 512,
  stat2Label = 'TURNS',
  stat2Value = '48',
  stat3Label = 'DAMAGE',
  stat3Value = '3,000',
  dateText = null
} = {}) {
  const W = 720;
  const H = 960;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');

  const pal = ARCHETYPE_PALETTE[archetype] || ARCHETYPE_PALETTE.dragon;

  // 1. Forged Slate Backdrop
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, pal.bgTop);
  bg.addColorStop(1, pal.bgBot);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle radial spotlight behind the Boss arena pedestal
  const glow = ctx.createRadialGradient(W / 2, 345, 24, W / 2, 345, 260);
  glow.addColorStop(0, `${pal.accent}3A`);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 80, W, 540);

  // 2. Outer Brass/Slate Frame & Corner Rivets
  drawRoundedRect(ctx, 28, 28, W - 56, H - 56, 28);
  ctx.strokeStyle = `${pal.frame}88`;
  ctx.lineWidth = 3;
  ctx.stroke();

  drawRoundedRect(ctx, 42, 42, W - 84, H - 84, 20);
  ctx.strokeStyle = 'rgba(242, 236, 225, 0.14)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  const rivets = [
    [62, 62],
    [W - 62, 62],
    [62, H - 62],
    [W - 62, H - 62]
  ];
  for (const [rx, ry] of rivets) {
    ctx.beginPath();
    ctx.arc(rx, ry, 5, 0, Math.PI * 2);
    ctx.fillStyle = pal.frame;
    ctx.fill();
  }

  // 3. Top Kicker Badge (FLOOR X · ASCENSION)
  ctx.textAlign = 'center';
  const kicker =
    ascensionTier > 0
      ? `2048 QUEST  |  FLOOR ${floor}  |  ASCENSION T${ascensionTier}`
      : `2048 QUEST  |  FLOOR ${floor} TROPHY`;
  ctx.font = '700 20px "Chivo Mono", monospace';
  ctx.fillStyle = pal.frame;
  ctx.fillText(kicker, W / 2, 108);

  // 4. Recessed Pedestal + Layered SVG Monster Portrait
  const pedX = W / 2 - 148;
  const pedY = 148;
  const pedSize = 296;
  drawRoundedRect(ctx, pedX, pedY, pedSize, pedSize, 26);
  ctx.fillStyle = 'rgba(12, 11, 10, 0.56)';
  ctx.fill();
  ctx.strokeStyle = `${pal.accent}99`;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  const monsterSvg = renderMonsterSvg(archetype, { enraged: floor >= 5, armored: false });
  const img = await loadSvgImage(monsterSvg);
  if (img) {
    ctx.drawImage(img, pedX + 26, pedY + 26, pedSize - 52, pedSize - 52);
  }

  // 5. Diagonal Crimson "SLAIN" Forge Stamp
  ctx.save();
  ctx.translate(W / 2 + 102, pedY + 236);
  ctx.rotate(-0.22);
  drawRoundedRect(ctx, -96, -30, 192, 60, 10);
  ctx.fillStyle = 'rgba(180, 44, 36, 0.92)';
  ctx.fill();
  ctx.strokeStyle = '#FAF7F0';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.font = '800 32px "Chivo Mono", monospace';
  ctx.fillStyle = '#FAF7F0';
  ctx.textBaseline = 'middle';
  ctx.fillText('SLAIN', 0, 2);
  ctx.restore();

  // 6. Boss Name & Hero Attribution
  ctx.textBaseline = 'alphabetic';
  ctx.font = '800 54px "Bricolage Grotesque", system-ui, sans-serif';
  ctx.fillStyle = '#FAF7F0';
  ctx.fillText(bossName, W / 2, 514);

  ctx.font = '600 24px "IBM Plex Sans", system-ui, sans-serif';
  ctx.fillStyle = '#C9BFB0';
  ctx.fillText(`Conquered by ${heroName}  (${heroTitle})`, W / 2, 558);

  // Divider line
  ctx.beginPath();
  ctx.moveTo(92, 594);
  ctx.lineTo(W - 92, 594);
  ctx.strokeStyle = 'rgba(242, 236, 225, 0.14)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // 7. Three Crisp Stat Tiles
  const stats = [
    { label: 'BEST TILE', value: String(maxTile) },
    { label: stat2Label, value: String(stat2Value) },
    { label: stat3Label, value: String(stat3Value) }
  ];
  const cardW = 178;
  const cardH = 128;
  const gap = 20;
  const startX = (W - (cardW * 3 + gap * 2)) / 2;
  const cardY = 636;

  stats.forEach((st, i) => {
    const cx = startX + i * (cardW + gap);
    drawRoundedRect(ctx, cx, cardY, cardW, cardH, 16);
    ctx.fillStyle = 'rgba(255, 252, 245, 0.06)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(242, 236, 225, 0.14)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.font = '700 38px "Chivo Mono", monospace';
    ctx.fillStyle = i === 0 ? pal.frame : '#FAF7F0';
    ctx.fillText(st.value, cx + cardW / 2, cardY + 66);

    ctx.font = '600 15px "IBM Plex Sans", system-ui, sans-serif';
    ctx.fillStyle = '#9E9486';
    ctx.fillText(st.label, cx + cardW / 2, cardY + 100);
  });

  // 8. Footer Watermark & Date
  const stampedDate =
    dateText ||
    new Date().toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  ctx.font = '600 18px "Chivo Mono", monospace';
  ctx.fillStyle = '#8F8578';
  ctx.fillText(`${stampedDate}  |  2048.yoshiafk.dev`, W / 2, 862);

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Could not export trophy PNG'));
    }, 'image/png');
  });
}

export async function shareOrDownloadTrophyCard(payload) {
  const blob = await renderTrophyCardBlob(payload);
  const slug = String(payload?.bossName || 'boss')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-');
  const filename = `2048-trophy-f${payload?.floor || 1}-${slug}.png`;

  // Prefer native mobile share sheet when file sharing is supported
  try {
    if (
      typeof navigator !== 'undefined' &&
      typeof File !== 'undefined' &&
      typeof navigator.canShare === 'function' &&
      typeof navigator.share === 'function'
    ) {
      const file = new File([blob], filename, { type: 'image/png' });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: `2048 Quest Trophy: ${payload?.bossName || 'Boss'} Slain`,
          text: `Slayed ${payload?.bossName || 'Boss'} on Floor ${payload?.floor || 1} in 2048 Quest!`,
          files: [file]
        });
        return 'shared';
      }
    }
  } catch (err) {
    if (err && err.name === 'AbortError') return 'cancelled';
  }

  // Direct PNG download fallback (Desktop & browsers without file share)
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return 'downloaded';
}
