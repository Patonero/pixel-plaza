import { roundRectPath } from '../canvasUtils';
import type { DecorDraw } from './types';

/** Pier fishing spot: dock apron, twin posts and a cleat at (x, y); ripples in the water 48 px below. */
export const mooring: DecorDraw<'mooring'> = {
  kind: 'mooring',
  label: 'Mooring',
  bounds: () => ({ x: -30, y: -10, width: 60, height: 72 }),
  draw(ctx, x, y) {
    ctx.fillStyle = '#9a6539';
    roundRectPath(ctx, x - 28, y - 10, 56, 26, 6);
    ctx.fill();
    ctx.strokeStyle = '#713f12';
    ctx.lineWidth = 2;
    ctx.stroke();
    for (let side = -1; side <= 1; side += 2) {
      const px = x + side * 20;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
      ctx.beginPath();
      ctx.arc(px, y + 5, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#78350f';
      ctx.beginPath();
      ctx.arc(px, y + 2, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#b45309';
      ctx.beginPath();
      ctx.arc(px, y + 1, 4.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#334155';
    roundRectPath(ctx, x - 10, y - 3, 20, 6, 3);
    ctx.fill();
    ctx.fillStyle = '#64748b';
    roundRectPath(ctx, x - 5, y - 6, 10, 12, 3);
    ctx.fill();
    ctx.strokeStyle = '#eab308';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(x + 10, y - 3, 4.5, 0, Math.PI * 2);
    ctx.stroke();
  },
  animate(ctx, x, y, _p, time) {
    // Phase from position: neighbouring spots ripple out of step
    const ry = y + 48;
    ctx.strokeStyle = '#e0f2fe';
    ctx.lineWidth = 1.6;
    for (let ring = 0; ring < 2; ring++) {
      const cycle = (time * 0.00048 + x * 0.0011 + ring * 0.5) % 1;
      ctx.globalAlpha = (1 - cycle) * 0.6;
      ctx.beginPath();
      ctx.ellipse(x, ry, 8 + cycle * 22, 4 + cycle * 10, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 0.45 * (0.45 + 0.55 * Math.sin(time * 0.004 + x * 0.0054));
    ctx.fillStyle = '#bae6fd';
    ctx.beginPath();
    ctx.ellipse(x, ry, 5, 2.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  },
};
