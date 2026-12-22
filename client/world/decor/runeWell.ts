import type { DecorDraw } from './types';

const DASH = [10, 8];
const NO_DASH: number[] = [];

/** Rune well: stone rim, violet depths, dashed outer ring; with `spin`, a violet arc turns per frame. Blocks movement. */
export const runeWell: DecorDraw<'rune-well'> = {
  kind: 'rune-well',
  label: 'Rune well',
  bounds: (p) => ({ x: -p.radius - 27, y: -p.radius - 27, width: p.radius * 2 + 54, height: p.radius * 2 + 54 }),
  draw(ctx, x, y, p) {
    const r = p.radius;
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    ctx.arc(x, y, r + 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 3;
    ctx.stroke();
    const well = ctx.createRadialGradient(x, y, r * 0.1, x, y, r);
    well.addColorStop(0, '#4c1d95');
    well.addColorStop(1, '#020617');
    ctx.fillStyle = well;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(167, 139, 250, 0.5)';
    ctx.lineWidth = 1.6;
    ctx.setLineDash(DASH);
    ctx.beginPath();
    ctx.arc(x, y, r + 26, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash(NO_DASH);
  },
  animate(ctx, x, y, p, time) {
    if (!p.spin) return;
    ctx.globalAlpha = 0.35 * (0.72 + 0.28 * Math.sin(time * 0.0048 + (x + y) * 0.013));
    ctx.strokeStyle = '#c4b5fd';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, y, p.radius * 0.7, time * 0.0012, time * 0.0012 + Math.PI * 1.2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  },
};
