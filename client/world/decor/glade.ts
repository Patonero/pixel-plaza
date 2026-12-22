import type { DecorDraw } from './types';

/** Soft tinted clearing on the forest floor. */
export const glade: DecorDraw<'glade'> = {
  kind: 'glade',
  label: 'Glade',
  bounds: (p) => ({ x: -p.rx, y: -p.ry, width: p.rx * 2, height: p.ry * 2 }),
  draw(ctx, x, y, p) {
    ctx.globalAlpha = p.alpha;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.ellipse(x, y, p.rx, p.ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  },
};
