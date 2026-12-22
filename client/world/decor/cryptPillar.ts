import { drawOctagonPath } from '../canvasUtils';
import type { DecorDraw } from './types';

/** Carved octagonal crypt pillar with a cyan crystal; a cyan halo pulses per frame. Blocks movement. */
export const cryptPillar: DecorDraw<'crypt-pillar'> = {
  kind: 'crypt-pillar',
  label: 'Crypt pillar',
  bounds: (p) => ({ x: -p.radius - 22, y: -p.radius - 22, width: p.radius * 2 + 44, height: p.radius * 2 + 44 }),
  draw(ctx, x, y, p) {
    const r = p.radius;
    ctx.fillStyle = 'rgba(2, 6, 23, 0.54)';
    ctx.beginPath();
    ctx.ellipse(x, y + 7, r + 4, r * 0.74, 0, 0, Math.PI * 2);
    ctx.fill();
    drawOctagonPath(ctx, x, y, r);
    ctx.fillStyle = '#334155';
    ctx.fill();
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.fillStyle = '#15803d';
    ctx.beginPath();
    ctx.arc(x - r * 0.42, y + r * 0.34, 5.5, 0, Math.PI * 2);
    ctx.fill();
    drawOctagonPath(ctx, x, y, r * 0.58);
    ctx.fillStyle = '#0f172a';
    ctx.fill();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.55)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(x, y, r * 0.26, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e0f2fe';
    ctx.beginPath();
    ctx.arc(x - 1, y - 1, r * 0.12, 0, Math.PI * 2);
    ctx.fill();
  },
  animate(ctx, x, y, p, time) {
    // Phase from position: neighbouring pillars pulse out of step
    ctx.globalAlpha = 0.14 * (0.72 + 0.28 * Math.sin(time * 0.0048 + (x + y) * 0.013));
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(x, y, p.radius + 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  },
};
