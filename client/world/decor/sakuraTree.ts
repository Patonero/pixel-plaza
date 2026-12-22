import { roundRectPath } from '../canvasUtils';
import type { DecorDraw } from './types';

/** Sakura tree: shadow and trunk in the cached layer, blossom canopy sways per frame. */
export const sakuraTree: DecorDraw<'sakura-tree'> = {
  kind: 'sakura-tree',
  label: 'Sakura tree',
  bounds: (p) => ({ x: -p.radius - 14, y: -14 - p.radius * 1.2, width: p.radius * 2 + 28, height: p.radius * 1.2 + 14 + 16 + p.radius * 0.45 }),
  draw(ctx, x, y, p) {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
    ctx.beginPath();
    ctx.ellipse(x, y + 16, p.radius * 0.9, p.radius * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#6b4226';
    roundRectPath(ctx, x - 7, y - 4, 14, 22, 4);
    ctx.fill();
  },
  animate(ctx, x, y, p, time) {
    const sway = Math.sin(time * 0.002 + x) * 2;
    ctx.fillStyle = '#f9a8d4';
    ctx.beginPath();
    ctx.arc(x + sway, y - 14, p.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fbcfe8';
    ctx.beginPath();
    ctx.arc(x - 10 + sway, y - 20, p.radius * 0.65, 0, Math.PI * 2);
    ctx.arc(x + 12 + sway, y - 10, p.radius * 0.55, 0, Math.PI * 2);
    ctx.fill();
  },
};
