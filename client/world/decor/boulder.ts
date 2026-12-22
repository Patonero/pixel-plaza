import type { DecorDraw } from './types';

/** Grey boulder seen from above. Blocks movement. */
export const boulder: DecorDraw<'boulder'> = {
  kind: 'boulder',
  label: 'Boulder',
  bounds: (p) => ({ x: -p.radius, y: -p.radius, width: p.radius * 2, height: p.radius * 2 }),
  draw(ctx, x, y, p) {
    ctx.fillStyle = '#94a3b8';
    ctx.beginPath();
    ctx.arc(x, y, p.radius, 0, Math.PI * 2);
    ctx.fill();
  },
};
