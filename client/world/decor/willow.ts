import { roundRectPath } from '../canvasUtils';
import type { DecorDraw } from './types';

/** Ancient willow: shadow and trunk in the cached layer, swaying canopy per frame. Blocks movement. */
export const willow: DecorDraw<'willow'> = {
  kind: 'willow',
  label: 'Willow',
  bounds: () => ({ x: -66, y: -86, width: 132, height: 134 }),
  draw(ctx, x, y) {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.2)';
    ctx.beginPath();
    ctx.ellipse(x, y + 20, 62, 28, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#5c4033';
    roundRectPath(ctx, x - 14, y - 18, 28, 38, 8);
    ctx.fill();
  },
  animate(ctx, x, y, _p, time) {
    const sway = Math.sin(time * 0.0018) * 3;
    ctx.fillStyle = '#84cc16';
    ctx.beginPath();
    ctx.arc(x + sway, y - 30, 56, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#bef264';
    ctx.beginPath();
    ctx.arc(x - 20 + sway, y - 40, 34, 0, Math.PI * 2);
    ctx.arc(x + 22 + sway, y - 26, 30, 0, Math.PI * 2);
    ctx.fill();
  },
};
