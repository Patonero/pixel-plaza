import type { DecorDraw } from './types';

/** Round pond. Blocks movement. */
export const pond: DecorDraw<'pond'> = {
  kind: 'pond',
  label: 'Pond',
  bounds: () => ({ x: -56, y: -56, width: 112, height: 112 }),
  draw(ctx, x, y) {
    const g = ctx.createRadialGradient(x - 10, y - 10, 10, x, y, 58);
    g.addColorStop(0, '#7dd3fc');
    g.addColorStop(1, '#0284c7');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, 56, 0, Math.PI * 2);
    ctx.fill();
  },
};
