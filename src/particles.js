/**
 * Lightweight high-DPI canvas particle bursts for high-value merges and Hammer shatters.
 */

const TILE_BURST_COLORS = {
  2: '#FAF7F2',
  4: '#F1E4CB',
  8: '#F0AE72',
  16: '#E88051',
  32: '#DE5A43',
  64: '#C93D30',
  128: '#E8C059',
  256: '#E0AA34',
  512: '#D69420',
  1024: '#C67B14',
  2048: '#F5C451'
};

export class ParticleSystem {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.particles = [];
    this.rafId = null;
    this.resize();
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = rect.width;
    this.height = rect.height;
    this.canvas.width = Math.max(1, Math.round(rect.width * dpr));
    this.canvas.height = Math.max(1, Math.round(rect.height * dpr));
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  burst(x, y, value, { count = 14, smash = false } = {}) {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return;
    }

    const baseColor = TILE_BURST_COLORS[value] || '#F5C451';
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
      const speed = (smash ? 2.6 : 1.9) + Math.random() * (smash ? 4.2 : 2.6);
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - (smash ? 1.2 : 0.4),
        size: smash ? 4 + Math.random() * 5 : 3 + Math.random() * 3.5,
        rotation: Math.random() * Math.PI,
        vRot: (Math.random() - 0.5) * 0.25,
        alpha: 1,
        decay: smash ? 0.028 + Math.random() * 0.015 : 0.032 + Math.random() * 0.018,
        gravity: smash ? 0.16 : 0.04,
        color: i % 3 === 0 ? '#FFF7E0' : baseColor,
        square: smash
      });
    }

    if (!this.rafId) {
      this.loop();
    }
  }

  loop() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.width, this.height);

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vy += p.gravity;
      p.vx *= 0.96;
      p.rotation += p.vRot;
      p.alpha -= p.decay;

      if (p.alpha <= 0) {
        this.particles.splice(i, 1);
        continue;
      }

      ctx.save();
      ctx.globalAlpha = Math.max(0, p.alpha);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.fillStyle = p.color;

      if (p.square) {
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, p.size / 2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    if (this.particles.length > 0) {
      this.rafId = requestAnimationFrame(() => this.loop());
    } else {
      this.rafId = null;
    }
  }
}
