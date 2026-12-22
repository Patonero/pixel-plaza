import type { DecorDraw } from './types';

/** Picket fence run from (x, y) to the right, or down when vertical. */
export const fence: DecorDraw<'fence'> = {
  kind: 'fence',
  label: 'Fence',
  animated: false,
  bounds: (p) => (p.vertical ? { x: -6, y: -14, width: 12, height: p.length + 14 } : { x: 0, y: -18, width: p.length, height: 24 }),
  draw(ctx, x, y, p) {
    ctx.fillStyle = p.color;
    if (p.vertical) {
      ctx.fillRect(x - 2, y, 4, p.length);
      for (let d = 0; d <= p.length; d += 16) ctx.fillRect(x - 4, y + d - 12, 8, 14);
    } else {
      ctx.fillRect(x, y - 10, p.length, 3);
      ctx.fillRect(x, y - 3, p.length, 3);
      for (let d = 0; d <= p.length; d += 16) ctx.fillRect(x + d - 2, y - 16, 5, 20);
    }
  },
};
