import type { DecorDraw } from './types';

/** Lantern tree trunk seen from above; six lanterns orbit it per frame. Blocks movement. */
export const lanternTree: DecorDraw<'lantern-tree'> = {
  kind: 'lantern-tree',
  label: 'Lantern tree',
  bounds: () => ({ x: -60, y: -60, width: 120, height: 120 }),
  draw(ctx, x, y) {
    ctx.fillStyle = '#713f12';
    ctx.beginPath();
    ctx.arc(x, y, 38, 0, Math.PI * 2);
    ctx.fill();
  },
  animate(ctx, x, y, _p, time) {
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2 + time * 0.0004;
      const lx = x + Math.cos(angle) * 44;
      const ly = y + Math.sin(angle) * 44;
      ctx.globalAlpha = 0.35 * (0.72 + 0.28 * Math.sin(time * 0.005 + i));
      ctx.fillStyle = '#fb923c';
      ctx.beginPath();
      ctx.arc(lx, ly, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#fef08a';
      ctx.beginPath();
      ctx.arc(lx, ly, 6, 0, Math.PI * 2);
      ctx.fill();
    }
  },
};
