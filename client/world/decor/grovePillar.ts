import type { DecorDraw } from './types';

/** Carved mossy stone lantern pillar; blocks movement. The amber glow pulses per frame. */
export const grovePillar: DecorDraw<'grove-pillar'> = {
  kind: 'grove-pillar',
  label: 'Grove pillar',
  bounds: (p) => ({ x: -p.radius - 30, y: -p.radius - 30, width: p.radius * 2 + 60, height: p.radius * 2 + 60 }),
  draw(ctx, x, y, p) {
    const r = p.radius;
    ctx.fillStyle = 'rgba(6, 26, 20, 0.42)';
    ctx.beginPath();
    ctx.ellipse(x, y + 6, r + 3, r * 0.72, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.fillStyle = '#15803d';
    ctx.beginPath();
    ctx.arc(x - r * 0.45, y + r * 0.35, 6.5, 0, Math.PI * 2);
    ctx.arc(x + r * 0.42, y - r * 0.38, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(x, y, r * 0.56, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.arc(x, y, r * 0.36, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.arc(x - 1.5, y - 1.5, r * 0.18, 0, Math.PI * 2);
    ctx.fill();
  },
  animate(ctx, x, y, p, time) {
    // Phase from position, so neighbouring pillars do not pulse in step
    const pulse = 0.78 + 0.22 * Math.sin(time * 0.0048 + (x + y) * 0.013);
    ctx.fillStyle = '#fbbf24';
    ctx.globalAlpha = 0.14 * pulse;
    ctx.beginPath();
    ctx.arc(x, y, p.radius + 30, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fef08a';
    ctx.globalAlpha = 0.24 * pulse;
    ctx.beginPath();
    ctx.arc(x, y, p.radius + 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  },
};
